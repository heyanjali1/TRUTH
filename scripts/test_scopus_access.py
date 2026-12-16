"""Phase 1: Elsevier Scopus API Entitlement & Field Discovery Script.

Tests individual documented Elsevier Scopus API endpoints using the local
SCOPUS_API_KEY from .env.local (without SCOPUS_INSTTOKEN), captures rate-limit
headers and accessible response views/fields, and generates:
  - data/scopus_api_access_report.json
  - data/scopus_api_access_report.md

NEVER prints or writes the API key.
"""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

import requests
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parents[1]
load_dotenv(ROOT_DIR / ".env.local")
load_dotenv(ROOT_DIR / ".env")

JSON_REPORT_PATH = ROOT_DIR / "data" / "scopus_api_access_report.json"
MD_REPORT_PATH = ROOT_DIR / "data" / "scopus_api_access_report.md"


def extract_keys_recursive(obj: Any, prefix: str = "", max_depth: int = 3) -> List[str]:
    if max_depth <= 0:
        return []
    keys: List[str] = []
    if isinstance(obj, dict):
        for k, v in obj.items():
            full = f"{prefix}.{k}" if prefix else str(k)
            keys.append(full)
            if isinstance(v, (dict, list)):
                keys.extend(extract_keys_recursive(v, full, max_depth - 1))
    elif isinstance(obj, list) and obj:
        keys.extend(extract_keys_recursive(obj[0], f"{prefix}[]", max_depth - 1))
    return sorted(set(keys))


def interpret_status(code: int) -> str:
    if code == 200:
        return "Request successful (200 OK)"
    if code == 400:
        return "Invalid request or query (400 Bad Request)"
    if code == 401:
        return "Authentication problem (401 Unauthorized)"
    if code == 403:
        return "Access or entitlement restriction (403 Forbidden)"
    if code == 429:
        return "Quota exceeded or request throttling (429 Too Many Requests)"
    if 500 <= code < 600:
        return f"Server-side error ({code})"
    return f"HTTP {code}"


def probe_endpoint(
    session: requests.Session,
    name: str,
    url: str,
    params: Optional[Dict[str, Any]] = None,
    view: Optional[str] = None,
) -> Dict[str, Any]:
    req_params = dict(params or {})
    if view:
        req_params["view"] = view

    try:
        resp = session.get(url, params=req_params, timeout=25)
    except Exception as exc:
        return {
            "api": name,
            "endpoint": url,
            "view": view or "default",
            "status_code": None,
            "interpretation": f"Network/request exception: {exc}",
            "accessible": False,
            "headers": {},
            "available_fields": [],
            "error_detail": str(exc),
        }

    headers_subset = {
        "X-RateLimit-Limit": resp.headers.get("X-RateLimit-Limit"),
        "X-RateLimit-Remaining": resp.headers.get("X-RateLimit-Remaining"),
        "X-RateLimit-Reset": resp.headers.get("X-RateLimit-Reset"),
        "X-ELS-Status": resp.headers.get("X-ELS-Status"),
        "X-ELS-ReqId": resp.headers.get("X-ELS-ReqId"),
    }

    body: Any = None
    try:
        body = resp.json()
    except Exception:
        body = resp.text[:400]

    fields: List[str] = []
    error_detail: Any = None
    sample_excerpt: Any = None

    if resp.status_code == 200 and isinstance(body, dict):
        fields = extract_keys_recursive(body, max_depth=4)
        sample_excerpt = body
    elif isinstance(body, dict):
        error_detail = body.get("service-error") or body.get("error-response") or body
    else:
        error_detail = str(body)[:300]

    return {
        "api": name,
        "endpoint": url,
        "view": view or "default",
        "status_code": resp.status_code,
        "interpretation": interpret_status(resp.status_code),
        "accessible": resp.status_code == 200,
        "headers": headers_subset,
        "available_fields": fields,
        "error_detail": error_detail,
        "_raw_sample": sample_excerpt if resp.status_code == 200 else None,
    }


def main() -> None:
    api_key = os.getenv("SCOPUS_API_KEY", "").strip()
    if not api_key:
        raise SystemExit("SCOPUS_API_KEY is missing in .env.local or environment.")

    session = requests.Session()
    session.headers.update(
        {
            "X-ELS-APIKey": api_key,
            "Accept": "application/json",
            "User-Agent": "IndiaResearchExcellenceIndex-Audit/0.1",
        }
    )

    tested_at = datetime.now(timezone.utc).isoformat()
    results: List[Dict[str, Any]] = []

    # 1. Author Search (STANDARD & COMPLETE)
    r_auth_std = probe_endpoint(
        session,
        "Author Search",
        "https://api.elsevier.com/content/search/author",
        params={"query": "ORCID(0000-0003-1626-3529)", "count": 2},
        view="STANDARD",
    )
    results.append(r_auth_std)

    r_auth_cmp = probe_endpoint(
        session,
        "Author Search",
        "https://api.elsevier.com/content/search/author",
        params={"query": "AUTHLASTNAME(Desiraju) AND AFFIL(Indian Institute of Science)", "count": 2},
        view="COMPLETE",
    )
    results.append(r_auth_cmp)

    # Extract a real Scopus Author ID if Author Search succeeded
    discovered_author_id = "7004212771"
    for candidate_res in (r_auth_std, r_auth_cmp):
        raw = candidate_res.get("_raw_sample") or {}
        entries = (raw.get("search-results") or {}).get("entry") or []
        if entries and isinstance(entries[0], dict):
            dc_id = str(entries[0].get("dc:identifier") or "")
            if dc_id.startswith("AUTHOR_ID:"):
                discovered_author_id = dc_id.replace("AUTHOR_ID:", "").strip()
                break

    # 2. Author Retrieval (LIGHT, STANDARD, ENHANCED, METRICS)
    for view in ("LIGHT", "STANDARD", "ENHANCED", "METRICS"):
        results.append(
            probe_endpoint(
                session,
                "Author Retrieval",
                f"https://api.elsevier.com/content/author/author_id/{discovered_author_id}",
                view=view,
            )
        )

    # 3. Scopus Search (STANDARD & COMPLETE)
    r_scopus_std = probe_endpoint(
        session,
        "Scopus Search",
        "https://api.elsevier.com/content/search/scopus",
        params={"query": f"AU-ID({discovered_author_id})", "count": 2},
        view="STANDARD",
    )
    results.append(r_scopus_std)

    results.append(
        probe_endpoint(
            session,
            "Scopus Search",
            "https://api.elsevier.com/content/search/scopus",
            params={"query": f"AU-ID({discovered_author_id})", "count": 2},
            view="COMPLETE",
        )
    )

    discovered_scopus_id = "84894083989"
    discovered_eid = None
    raw_sc = r_scopus_std.get("_raw_sample") or {}
    sc_entries = (raw_sc.get("search-results") or {}).get("entry") or []
    if sc_entries and isinstance(sc_entries[0], dict):
        dc_sid = str(sc_entries[0].get("dc:identifier") or "")
        if dc_sid.startswith("SCOPUS_ID:"):
            discovered_scopus_id = dc_sid.replace("SCOPUS_ID:", "").strip()
        discovered_eid = sc_entries[0].get("eid")

    # 4. Affiliation Search (STANDARD & COMPLETE)
    r_aff_std = probe_endpoint(
        session,
        "Affiliation Search",
        "https://api.elsevier.com/content/search/affiliation",
        params={"query": "AFFIL(Indian Institute of Science)", "count": 2},
        view="STANDARD",
    )
    results.append(r_aff_std)

    discovered_af_id = "60015004"
    raw_af = r_aff_std.get("_raw_sample") or {}
    af_entries = (raw_af.get("search-results") or {}).get("entry") or []
    if af_entries and isinstance(af_entries[0], dict):
        dc_af = str(af_entries[0].get("dc:identifier") or "")
        if dc_af.startswith("AFFILIATION_ID:"):
            discovered_af_id = dc_af.replace("AFFILIATION_ID:", "").strip()

    # 5. Affiliation Retrieval (LIGHT, STANDARD, ENHANCED)
    for view in ("LIGHT", "STANDARD", "ENHANCED"):
        results.append(
            probe_endpoint(
                session,
                "Affiliation Retrieval",
                f"https://api.elsevier.com/content/affiliation/affiliation_id/{discovered_af_id}",
                view=view,
            )
        )

    # 6. Abstract Retrieval (META, META_ABS, FULL)
    target_abs_url = (
        f"https://api.elsevier.com/content/abstract/eid/{discovered_eid}"
        if discovered_eid
        else f"https://api.elsevier.com/content/abstract/scopus_id/{discovered_scopus_id}"
    )
    for view in ("META", "META_ABS", "FULL"):
        results.append(
            probe_endpoint(
                session,
                "Abstract Retrieval",
                target_abs_url,
                view=view,
            )
        )

    # 7. Citation Overview
    results.append(
        probe_endpoint(
            session,
            "Citation Overview",
            "https://api.elsevier.com/content/abstract/citations",
            params={"scopus_id": discovered_scopus_id},
            view="STANDARD",
        )
    )

    # 8. Supplementary Capability Probes on Scopus Search & Serial Title
    results.append(
        probe_endpoint(
            session,
            "Scopus Search (ORCID Query)",
            "https://api.elsevier.com/content/search/scopus",
            params={"query": "ORCID(0000-0003-1626-3529)", "count": 5, "sort": "-citedby-count"},
            view="STANDARD",
        )
    )
    results.append(
        probe_endpoint(
            session,
            "Scopus Search (FIRSTAUTH+AFFIL)",
            "https://api.elsevier.com/content/search/scopus",
            params={"query": "FIRSTAUTH(Desiraju) AND AFFIL(Indian Institute of Science)", "count": 5, "sort": "-citedby-count"},
            view="STANDARD",
        )
    )
    results.append(
        probe_endpoint(
            session,
            "Scopus Search (SUBJAREA Filter)",
            "https://api.elsevier.com/content/search/scopus",
            params={"query": f"AU-ID({discovered_author_id}) AND SUBJAREA(CHEM)", "count": 1},
            view="STANDARD",
        )
    )
    results.append(
        probe_endpoint(
            session,
            "Serial Title (ISSN Subject Areas)",
            "https://api.elsevier.com/content/serial/title/issn/20573960",
        )
    )

    # Strip raw sample from final report except small sanitized summary
    sanitized_results = []
    sample_responses = {}
    for item in results:
        raw_sample = item.pop("_raw_sample", None)
        sanitized_results.append(item)
        if raw_sample is not None:
            sample_key = f"{item['api']} ({item['view']})"
            sample_responses[sample_key] = raw_sample

    report = {
        "tested_at": tested_at,
        "auth_mode": "X-ELS-APIKey header only (no SCOPUS_INSTTOKEN)",
        "discovered_sample_ids": {
            "author_id": discovered_author_id,
            "scopus_id": discovered_scopus_id,
            "eid": discovered_eid,
            "affiliation_id": discovered_af_id,
        },
        "endpoint_tests": sanitized_results,
        "sample_accessible_payloads": sample_responses,
    }

    JSON_REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    JSON_REPORT_PATH.write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    # Build Markdown Report
    lines = [
        "# Elsevier Scopus API Access & Entitlement Report",
        "",
        f"- **Tested At:** `{tested_at}`",
        "- **Authentication:** `X-ELS-APIKey` from `.env.local` (no `SCOPUS_INSTTOKEN`)",
        f"- **Sample IDs Used:** Author `{discovered_author_id}`, Scopus ID `{discovered_scopus_id}`, Affiliation `{discovered_af_id}`",
        "",
        "## Endpoint & View Matrix",
        "",
        "| API | View | Status | Result | Rate Limit (Rem / Limit) | X-ELS-Status |",
        "| :--- | :--- | :---: | :--- | :---: | :--- |",
    ]

    for r in sanitized_results:
        h = r["headers"]
        rem = h.get("X-RateLimit-Remaining") or "—"
        lim = h.get("X-RateLimit-Limit") or "—"
        els = h.get("X-ELS-Status") or "—"
        lines.append(
            f"| {r['api']} | `{r['view']}` | `{r['status_code']}` | {r['interpretation']} | {rem} / {lim} | {els} |"
        )

    lines.extend(["", "## Accessible Fields by Working Endpoint", ""])
    any_ok = False
    for r in sanitized_results:
        if r["accessible"]:
            any_ok = True
            lines.append(f"### {r['api']} (`{r['view']}`)")
            lines.append("")
            for f in r["available_fields"][:60]:
                lines.append(f"- `{f}`")
            if len(r["available_fields"]) > 60:
                lines.append(f"- ...and {len(r['available_fields']) - 60} more nested keys")
            lines.append("")

    if not any_ok:
        lines.append("No endpoints returned HTTP 200 OK with the provided credentials.")
        lines.append("")

    lines.extend(["## Errors & Restrictions Observed", ""])
    for r in sanitized_results:
        if not r["accessible"]:
            lines.append(
                f"- **{r['api']} (`{r['view']}`)** → `{r['status_code']}` ({r['interpretation']}): `{json.dumps(r['error_detail'])}`"
            )

    MD_REPORT_PATH.write_text("\n".join(lines), encoding="utf-8")
    print(f"Saved JSON report: {JSON_REPORT_PATH}")
    print(f"Saved Markdown report: {MD_REPORT_PATH}")


if __name__ == "__main__":
    main()
