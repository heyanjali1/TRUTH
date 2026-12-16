"""OpenAlex bibliometric data provider (CC0 open metadata).

Uses the official OpenAlex REST API polite pool (`mailto` parameter) to fetch
real Indian research institutions, affiliated researchers, hierarchical research
fields/subfields, yearly publication/citation trends, and top works.
"""

import os
import time
from typing import Any, Dict, List, Optional
import requests
from .base import BibliometricProvider


class OpenAlexProvider(BibliometricProvider):
    provider_code = "openalex"
    provider_name = "OpenAlex"
    license_note = "OpenAlex metadata is CC0 public domain and permits commercial use."

    BASE_URL = "https://api.openalex.org"

    def __init__(self, mailto: Optional[str] = None, delay_seconds: float = 0.12) -> None:
        self.mailto = mailto or os.getenv("OPENALEX_MAILTO", "research-index-prototype@example.org")
        self.delay_seconds = delay_seconds
        self.session = requests.Session()
        self.session.headers.update(
            {
                "User-Agent": f"IndiaResearchExcellenceIndex/0.1 (mailto:{self.mailto})",
                "Accept": "application/json",
            }
        )

    def _get(self, path: str, params: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        merged = dict(params or {})
        merged["mailto"] = self.mailto
        url = f"{self.BASE_URL}{path}"
        for attempt in range(3):
            resp = self.session.get(url, params=merged, timeout=30)
            if resp.status_code == 429:
                time.sleep(1.5 * (attempt + 1))
                continue
            resp.raise_for_status()
            time.sleep(self.delay_seconds)
            return resp.json()
        resp.raise_for_status()
        return {}

    def check_availability(self) -> Dict[str, Any]:
        try:
            data = self._get("/institutions", {"filter": "country_code:IN", "per-page": 1})
            total = data.get("meta", {}).get("count", 0)
            return {
                "provider": self.provider_code,
                "available": True,
                "authorized_for_commercial": True,
                "indian_institutions_indexed": total,
                "reason": "OpenAlex API reachable (CC0 open metadata).",
            }
        except Exception as exc:
            return {
                "provider": self.provider_code,
                "available": False,
                "authorized_for_commercial": True,
                "reason": f"OpenAlex check failed: {exc}",
            }

    def fetch_indian_institutions(self, limit: int = 45) -> List[Dict[str, Any]]:
        results: List[Dict[str, Any]] = []
        per_page = min(limit, 100)
        page = 1
        while len(results) < limit:
            data = self._get(
                "/institutions",
                {
                    "filter": "country_code:IN,works_count:>500",
                    "sort": "cited_by_count:desc",
                    "per-page": per_page,
                    "page": page,
                },
            )
            batch = data.get("results", [])
            if not batch:
                break
            results.extend(batch)
            if len(batch) < per_page:
                break
            page += 1
        return results[:limit]

    def fetch_institution_researchers(
        self, institution_external_id: str, limit: int = 40
    ) -> List[Dict[str, Any]]:
        short_id = institution_external_id.replace("https://openalex.org/", "")
        results: List[Dict[str, Any]] = []
        per_page = min(limit, 100)
        page = 1
        while len(results) < limit:
            data = self._get(
                "/authors",
                {
                    "filter": f"last_known_institutions.id:{short_id},works_count:>15",
                    "sort": "cited_by_count:desc",
                    "per-page": per_page,
                    "page": page,
                },
            )
            batch = data.get("results", [])
            if not batch:
                break
            results.extend(batch)
            if len(batch) < per_page:
                break
            page += 1
        return results[:limit]

    def fetch_researcher_works(
        self, researcher_external_id: str, limit: int = 5
    ) -> List[Dict[str, Any]]:
        short_id = researcher_external_id.replace("https://openalex.org/", "")
        data = self._get(
            "/works",
            {
                "filter": f"author.id:{short_id}",
                "sort": "cited_by_count:desc",
                "per-page": limit,
            },
        )
        return data.get("results", [])
