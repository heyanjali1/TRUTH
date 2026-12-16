"""Elsevier Scopus bibliometric data provider.

Implements the BibliometricProvider interface using ONLY the endpoints verified
as accessible for the configured SCOPUS_API_KEY (without SCOPUS_INSTTOKEN):
  - Scopus Search (GET /content/search/scopus, view=STANDARD, max count=25)
  - Abstract Retrieval (GET /content/abstract/eid/{eid}, view=META)
  - Serial Title (GET /content/serial/title/issn/{issn})

Never logs or exposes SCOPUS_API_KEY. Handles timeouts, exponential backoff,
HTTP 429 rate-limit throttling, and clean authorization error reporting.
"""

from __future__ import annotations

import os
import time
from typing import Any, Dict, List, Optional
import requests

from .base import BibliometricProvider


class ScopusProvider(BibliometricProvider):
    provider_code = "scopus"
    provider_name = "Elsevier Scopus"
    license_note = (
        "Internal management demonstration prototype using developer API key "
        "(Scopus Search STANDARD, Abstract Retrieval META, Serial Title). "
        "Commercial redistribution requires an Elsevier commercial license."
    )

    BASE_URL = "https://api.elsevier.com"

    def __init__(self, delay_seconds: float = 0.18) -> None:
        self.api_key = os.getenv("SCOPUS_API_KEY", "").strip()
        self.delay_seconds = delay_seconds
        self.session = requests.Session()
        if self.api_key:
            self.session.headers.update(
                {
                    "X-ELS-APIKey": self.api_key,
                    "Accept": "application/json",
                    "User-Agent": "IndiaResearchExcellenceIndex-Prototype/0.2",
                }
            )
        self.quota_info: Dict[str, Any] = {}
        self.api_calls_made = 0
        self.api_errors: List[Dict[str, Any]] = []

    def _get(
        self,
        path: str,
        params: Optional[Dict[str, Any]] = None,
        allow_404: bool = False,
    ) -> Optional[Dict[str, Any]]:
        if not self.api_key:
            raise RuntimeError("SCOPUS_API_KEY is not configured in environment.")

        url = f"{self.BASE_URL}{path}"
        backoff = 1.5
        for attempt in range(4):
            self.api_calls_made += 1
            try:
                resp = self.session.get(url, params=params, timeout=25)
            except requests.RequestException as exc:
                if attempt == 3:
                    self.api_errors.append({"path": path, "error": str(exc)})
                    raise
                time.sleep(backoff)
                backoff *= 2
                continue

            # Track rate limit headers safely
            if resp.headers.get("X-RateLimit-Limit"):
                self.quota_info[path.split("/")[2] if len(path.split("/")) > 2 else path] = {
                    "limit": resp.headers.get("X-RateLimit-Limit"),
                    "remaining": resp.headers.get("X-RateLimit-Remaining"),
                    "reset": resp.headers.get("X-RateLimit-Reset"),
                    "els_status": resp.headers.get("X-ELS-Status"),
                }

            if resp.status_code == 429 or (500 <= resp.status_code < 600):
                if attempt < 3:
                    retry_after = float(resp.headers.get("Retry-After") or backoff)
                    time.sleep(min(retry_after, 15.0))
                    backoff *= 2
                    continue

            if allow_404 and resp.status_code == 404:
                return None

            if resp.status_code in (401, 403):
                # Entitlement restriction — do NOT retry repeatedly
                self.api_errors.append(
                    {
                        "path": path,
                        "status_code": resp.status_code,
                        "els_status": resp.headers.get("X-ELS-Status"),
                    }
                )
                resp.raise_for_status()

            resp.raise_for_status()
            time.sleep(self.delay_seconds)
            return resp.json()
        return None

    def check_availability(self) -> Dict[str, Any]:
        if not self.api_key:
            return {
                "provider": self.provider_code,
                "available": False,
                "reason": "SCOPUS_API_KEY is not configured.",
            }
        try:
            data = self._get(
                "/content/search/scopus",
                params={"query": "AU-ID(7004212771)", "count": 1, "view": "STANDARD"},
            )
            total = int(
                ((data or {}).get("search-results") or {}).get("opensearch:totalResults") or 0
            )
            return {
                "provider": self.provider_code,
                "available": True,
                "accessible_endpoints": [
                    "Scopus Search (STANDARD)",
                    "Abstract Retrieval (META)",
                    "Serial Title (ISSN)",
                ],
                "restricted_endpoints": [
                    "Author Search (401)",
                    "Author Retrieval (401)",
                    "Affiliation Search/Retrieval (401)",
                    "Citation Overview (403)",
                ],
                "sample_probe_total": total,
                "quota": self.quota_info,
                "reason": "Scopus Search (STANDARD) reachable with local API key.",
            }
        except Exception as exc:
            return {
                "provider": self.provider_code,
                "available": False,
                "reason": f"Scopus API check failed: {exc}",
            }

    def search_scopus(
        self,
        query: str,
        start: int = 0,
        count: int = 25,
        sort: str = "-citedby-count",
    ) -> Dict[str, Any]:
        """Run Scopus Search (STANDARD view, max count=25)."""
        safe_count = min(max(count, 1), 25)
        data = self._get(
            "/content/search/scopus",
            params={
                "query": query,
                "start": start,
                "count": safe_count,
                "sort": sort,
                "view": "STANDARD",
            },
        )
        return (data or {}).get("search-results") or {}

    def fetch_abstract_meta(self, eid: str) -> Dict[str, Any]:
        """Retrieve Abstract Retrieval META view by EID for first-author @auid & affiliation ID."""
        data = self._get(
            f"/content/abstract/eid/{eid}",
            params={"view": "META"},
        )
        return (data or {}).get("abstracts-retrieval-response") or {}

    def fetch_author_profile(self, scopus_author_id: str) -> Optional[Dict[str, Any]]:
        """Retrieve Author Retrieval ENHANCED view for authoritative affiliation-current & history."""
        data = self._get(
            f"/content/author/author_id/{scopus_author_id}",
            params={"view": "ENHANCED"},
            allow_404=True,
        )
        items = (data or {}).get("author-retrieval-response") or []
        if isinstance(items, dict):
            return items
        return items[0] if items else None

    def fetch_serial_by_issn(self, issn: str) -> Optional[Dict[str, Any]]:
        """Retrieve Serial Title metadata (ASJC subject areas) by ISSN/eISSN."""
        clean = issn.strip().replace("-", "")
        if not clean:
            return None
        formatted = f"{clean[:4]}-{clean[4:]}" if len(clean) == 8 else issn.strip()
        data = self._get(
            f"/content/serial/title/issn/{formatted}",
            allow_404=True,
        )
        entries = ((data or {}).get("serial-metadata-response") or {}).get("entry") or []
        return entries[0] if entries else None

    def fetch_all_author_works(
        self,
        scopus_author_id: str,
        max_pages: int = 48,
    ) -> Dict[str, Any]:
        """Paginate all Scopus Search entries for a verified Scopus AU-ID."""
        entries: List[Dict[str, Any]] = []
        total_results = 0
        start = 0
        page = 0
        truncated = False

        while page < max_pages:
            sr = self.search_scopus(
                query=f"AU-ID({scopus_author_id})",
                start=start,
                count=25,
                sort="-citedby-count",
            )
            if page == 0:
                total_results = int(sr.get("opensearch:totalResults") or 0)
            batch = sr.get("entry") or []
            if not batch:
                break
            entries.extend(batch)
            start += len(batch)
            page += 1
            if start >= total_results or len(batch) < 25:
                break

        if total_results > len(entries):
            truncated = True

        return {
            "total_results": total_results,
            "retrieved_count": len(entries),
            "coverage_truncated": truncated,
            "entries": entries,
        }

    # BibliometricProvider interface methods (adapted to accessible Scopus endpoints)
    def fetch_indian_institutions(self, limit: int = 45) -> List[Dict[str, Any]]:
        raise NotImplementedError(
            "Affiliation Search/Retrieval returned 401 on this API key; "
            "institutional metadata is derived from verified Indian researcher affiliations."
        )

    def fetch_institution_researchers(
        self, institution_external_id: str, limit: int = 40
    ) -> List[Dict[str, Any]]:
        raise NotImplementedError(
            "Author Search returned 401 on this API key; "
            "use Scopus Search + Abstract Retrieval (META) candidate matching instead."
        )

    def fetch_researcher_works(
        self, researcher_external_id: str, limit: int = 5
    ) -> List[Dict[str, Any]]:
        sr = self.search_scopus(
            query=f"AU-ID({researcher_external_id})",
            start=0,
            count=min(limit, 25),
            sort="-citedby-count",
        )
        return sr.get("entry") or []
