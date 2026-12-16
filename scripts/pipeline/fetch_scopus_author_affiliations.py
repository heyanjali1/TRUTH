"""Fetch live Scopus Author Retrieval (ENHANCED) affiliation profiles for all researchers
in data/scopus_demo_snapshot.json and cache them in data/scopus_author_profiles_cache.json.

Uses stdlib urllib so it does not depend on third-party urllib3/requests compatibility.
"""

from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List


ROOT = Path(__file__).resolve().parents[2]
SNAPSHOT_PATH = ROOT / "data" / "scopus_demo_snapshot.json"
CACHE_PATH = ROOT / "data" / "scopus_author_profiles_cache.json"


def load_env_key() -> str:
    env_file = ROOT / ".env.local"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            if k.strip() == "SCOPUS_API_KEY":
                return v.strip()
    return os.getenv("SCOPUS_API_KEY", "").strip()


def fetch_batch(auids: List[str], api_key: str) -> List[Dict[str, Any]]:
    ids_str = ",".join(auids)
    url = f"https://api.elsevier.com/content/author/author_id/{ids_str}?view=ENHANCED"
    req = urllib.request.Request(
        url,
        headers={
            "X-ELS-APIKey": api_key,
            "Accept": "application/json",
            "User-Agent": "IndiaResearchExcellenceIndex-AffiliationSync/0.1",
        },
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        if "author-retrieval-response-list" in data:
            items = data["author-retrieval-response-list"].get("author-retrieval-response") or []
        else:
            items = data.get("author-retrieval-response") or []
        if isinstance(items, dict):
            items = [items]
        return items


def extract_profile_record(requested_auid: str, raw: Dict[str, Any]) -> Dict[str, Any]:
    core = raw.get("coredata") or {}
    ap = raw.get("author-profile") or {}
    dc_id = str(core.get("dc:identifier") or "")
    resolved_id = dc_id.replace("AUTHOR_ID:", "").strip() if dc_id else requested_auid

    return {
        "requested_auid": requested_auid,
        "resolved_auid": resolved_id,
        "status": raw.get("@status"),
        "orcid": core.get("orcid"),
        "document_count": core.get("document-count"),
        "cited_by_count": core.get("cited-by-count"),
        "h_index": raw.get("h-index"),
        "affiliation_current_ref": raw.get("affiliation-current"),
        "affiliation_history_ref": raw.get("affiliation-history"),
        "profile_affiliation_current": ap.get("affiliation-current"),
        "profile_affiliation_history": ap.get("affiliation-history"),
        "preferred_name": ap.get("preferred-name"),
        "publication_range": ap.get("publication-range"),
        "fetched_at": datetime.now(timezone.utc).isoformat(),
    }


def main() -> None:
    api_key = load_env_key()
    if not api_key:
        raise SystemExit("SCOPUS_API_KEY missing in .env.local or env")

    snap = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    auids = [str(r["scopus_author_id"]) for r in snap["researchers"] if r.get("scopus_author_id")]

    if CACHE_PATH.exists():
        cache = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
    else:
        cache = {"profiles": {}, "errors": {}}

    profiles: Dict[str, Any] = cache.setdefault("profiles", {})
    errors: Dict[str, Any] = cache.setdefault("errors", {})

    pending = [a for a in auids if a not in profiles]
    print(f"Total auids: {len(auids)}, already cached: {len(profiles)}, pending: {len(pending)}")

    batch_size = 25
    for i in range(0, len(pending), batch_size):
        batch = pending[i : i + batch_size]
        try:
            items = fetch_batch(batch, api_key)
            # Match back by requested/resolved id or positional fallback if same length
            matched_ids = set()
            for item in items:
                core = item.get("coredata") or {}
                dc_id = str(core.get("dc:identifier") or "").replace("AUTHOR_ID:", "").strip()
                # Check alias/link if redirected
                if dc_id in batch:
                    profiles[dc_id] = extract_profile_record(dc_id, item)
                    matched_ids.add(dc_id)
            if len(matched_ids) < len(batch):
                # Re-query unmatched individually so aliases/redirects are matched cleanly
                for auid in batch:
                    if auid in matched_ids:
                        continue
                    try:
                        single = fetch_batch([auid], api_key)
                        if single:
                            profiles[auid] = extract_profile_record(auid, single[0])
                        else:
                            errors[auid] = "Empty response"
                    except Exception as exc:
                        errors[auid] = str(exc)
                    time.sleep(0.15)
        except Exception as exc:
            print(f"Batch {i // batch_size + 1} failed ({exc}), falling back to single requests...")
            for auid in batch:
                try:
                    single = fetch_batch([auid], api_key)
                    if single:
                        profiles[auid] = extract_profile_record(auid, single[0])
                    else:
                        errors[auid] = "Empty response"
                except Exception as inner_exc:
                    errors[auid] = str(inner_exc)
                time.sleep(0.15)

        if (i // batch_size + 1) % 10 == 0 or i + batch_size >= len(pending):
            CACHE_PATH.write_text(json.dumps(cache, indent=2, ensure_ascii=False), encoding="utf-8")
            print(f"Progress: {min(i + batch_size, len(pending))}/{len(pending)} | cached={len(profiles)} errors={len(errors)}")
        time.sleep(0.2)

    CACHE_PATH.write_text(json.dumps(cache, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Done. Cached profiles: {len(profiles)}, errors: {len(errors)}")


if __name__ == "__main__":
    main()
