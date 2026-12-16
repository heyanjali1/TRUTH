"""Import processed OpenAlex snapshot into Supabase PostgreSQL.

Reads `data/processed/prototype_snapshot.json` and `validation_report.json`
and upserts records cleanly into the Supabase schema via REST API using
SUPABASE_SERVICE_ROLE_KEY.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any, Dict, List

import requests
from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parents[2]
load_dotenv(ROOT_DIR / ".env.local")
load_dotenv(ROOT_DIR / ".env")

SNAPSHOT_PATH = ROOT_DIR / "data" / "processed" / "prototype_snapshot.json"
VALIDATION_PATH = ROOT_DIR / "data" / "processed" / "validation_report.json"


def chunked(items: List[Dict[str, Any]], size: int = 200) -> List[List[Dict[str, Any]]]:
    return [items[i : i + size] for i in range(0, len(items), size)]


class SupabaseRestImporter:
    def __init__(self, url: str, service_key: str) -> None:
        self.base = url.rstrip("/") + "/rest/v1"
        self.headers = {
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=representation",
        }

    def upsert(self, table: str, rows: List[Dict[str, Any]], on_conflict: str) -> List[Dict[str, Any]]:
        if not rows:
            return []
        inserted: List[Dict[str, Any]] = []
        for batch in chunked(rows, 150):
            resp = requests.post(
                f"{self.base}/{table}?on_conflict={on_conflict}",
                headers=self.headers,
                json=batch,
                timeout=45,
            )
            if not resp.ok:
                raise RuntimeError(f"Supabase upsert failed on {table}: {resp.status_code} {resp.text}")
            inserted.extend(resp.json())
        return inserted


def main() -> None:
    supabase_url = os.getenv("NEXT_PUBLIC_SUPABASE_URL", "").strip()
    service_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not supabase_url or not service_key:
        raise SystemExit(
            "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local.\n"
            "Configure Supabase credentials first, apply supabase/migrations/001_initial_schema.sql, "
            "then re-run this importer."
        )

    if not SNAPSHOT_PATH.exists():
        raise SystemExit(f"Snapshot not found at {SNAPSHOT_PATH}. Run collect_india_researchers.py first.")

    snapshot = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    validation = (
        json.loads(VALIDATION_PATH.read_text(encoding="utf-8"))
        if VALIDATION_PATH.exists()
        else {}
    )

    client = SupabaseRestImporter(supabase_url, service_key)
    meta = snapshot["meta"]
    institutions = snapshot["institutions"]
    fields = snapshot["fields"]
    researchers = snapshot["researchers"]

    print("[1/7] Upserting data sources & methodology version...")
    client.upsert(
        "data_sources",
        [
            {
                "code": "openalex",
                "name": "OpenAlex",
                "license_note": "CC0 public domain metadata; commercial use permitted.",
                "is_active": True,
                "is_commercial_authorized": True,
                "last_synced_at": meta["last_updated"],
            },
            {
                "code": "scopus",
                "name": "Elsevier Scopus",
                "license_note": "Pending commercial API license agreement.",
                "is_active": False,
                "is_commercial_authorized": False,
            },
        ],
        on_conflict="code",
    )

    client.upsert(
        "ranking_methodology_versions",
        [
            {
                "version": meta["methodology_version"],
                "title": "Preliminary Field-Normalized Composite Prototype (v0.1)",
                "description": (
                    "Transparent prototype index combining within-field h-index percentile (40%), "
                    "log total citations percentile (35%), 5-year citation momentum (15%), "
                    "and capped citations per publication (10%)."
                ),
                "weights": {
                    "h_index_field_percentile": 0.40,
                    "log_citations_field_percentile": 0.35,
                    "recent_5yr_citations_percentile": 0.15,
                    "citations_per_publication_percentile": 0.10,
                },
                "is_preliminary": True,
            }
        ],
        on_conflict="version",
    )

    print(f"[2/7] Upserting {len(institutions)} institutions & aliases...")
    inst_rows = [
        {
            "id": inst["id"],
            "slug": inst["slug"],
            "openalex_id": inst["openalex_id"],
            "ror_id": inst.get("ror_id"),
            "name": inst["name"],
            "institution_type": inst["type"],
            "city": inst["city"],
            "state": inst["state"],
            "country_code": inst["country_code"],
            "latitude": inst.get("latitude"),
            "longitude": inst.get("longitude"),
            "works_count": inst["works_count"],
            "cited_by_count": inst["cited_by_count"],
            "h_index": inst["h_index"],
            "i10_index": inst["i10_index"],
            "two_yr_mean_citedness": inst["two_yr_mean_citedness"],
            "homepage_url": inst.get("homepage_url"),
            "indexed_researchers_count": inst["indexed_researchers_count"],
            "cohort_citations_sum": inst["cohort_citations_sum"],
            "top_fields": inst["top_fields"],
            "data_source_code": "openalex",
            "last_updated": inst["last_updated"],
        }
        for inst in institutions
    ]
    client.upsert("institutions", inst_rows, on_conflict="id")

    alias_rows = []
    for inst in institutions:
        for alias in inst.get("aliases", []):
            if alias:
                alias_rows.append({"institution_id": inst["id"], "alias": alias})
    if alias_rows:
        client.upsert("institution_aliases", alias_rows, on_conflict="institution_id,alias")

    print(f"[3/7] Upserting {len(fields)} fields & subfields...")
    field_rows = [
        {
            "slug": f["slug"],
            "name": f["name"],
            "domain": f["domain"],
            "researcher_count": f["researcher_count"],
            "total_citations": f["total_citations"],
            "total_works": f["total_works"],
            "avg_h_index": f["avg_h_index"],
        }
        for f in fields
    ]
    client.upsert("fields", field_rows, on_conflict="slug")

    subfield_rows = []
    for f in fields:
        for sf in f.get("subfields", []):
            subfield_rows.append(
                {
                    "slug": f"{f['slug']}--{sf['slug']}",
                    "field_slug": f["slug"],
                    "name": sf["name"],
                    "researcher_count": sf["count"],
                }
            )
    if subfield_rows:
        client.upsert("subfields", subfield_rows, on_conflict="slug")

    field_name_to_slug = {f["name"]: f["slug"] for f in fields}

    print(f"[4/7] Upserting {len(researchers)} researchers & identifiers...")
    res_rows = [
        {
            "id": r["id"],
            "slug": r["slug"],
            "full_name": r["full_name"],
            "alternative_names": r["alternative_names"],
            "primary_institution_id": r["institution_id"],
            "primary_field_slug": field_name_to_slug.get(r["primary_field"]),
            "primary_subfield_name": r["primary_subfield"],
            "primary_domain": r["primary_domain"],
            "state": r["state"],
            "city": r["city"],
            "topics": r["topics"],
            "is_verified": False,
            "is_featured": r["overall_rank"] <= 12,
            "data_source_code": "openalex",
            "last_updated": r["last_updated"],
        }
        for r in researchers
    ]
    client.upsert("researchers", res_rows, on_conflict="id")

    ident_rows = []
    for r in researchers:
        ident_rows.append(
            {
                "researcher_id": r["id"],
                "identifier_type": "openalex",
                "identifier_value": r["openalex_id"],
                "verified": True,
            }
        )
        if r.get("orcid"):
            ident_rows.append(
                {
                    "researcher_id": r["id"],
                    "identifier_type": "orcid",
                    "identifier_value": r["orcid"],
                    "verified": True,
                }
            )
    client.upsert("researcher_identifiers", ident_rows, on_conflict="researcher_id,identifier_type")

    print("[5/7] Upserting researcher metrics & preloaded works...")
    metric_rows = [
        {
            "researcher_id": r["id"],
            "works_count": r["works_count"],
            "cited_by_count": r["cited_by_count"],
            "h_index": r["h_index"],
            "i10_index": r["i10_index"],
            "two_yr_mean_citedness": r["two_yr_mean_citedness"],
            "citations_per_publication": r["citations_per_publication"],
            "recent_5yr_works": r["recent_5yr_works"],
            "recent_5yr_citations": r["recent_5yr_citations"],
            "counts_by_year": r["counts_by_year"],
            "snapshot_date": r["last_updated"],
        }
        for r in researchers
    ]
    client.upsert("researcher_metrics", metric_rows, on_conflict="researcher_id")

    pub_map: Dict[str, Dict[str, Any]] = {}
    pub_auth_rows = []
    for r in researchers:
        for idx, w in enumerate(r.get("top_works", []), start=1):
            wid = w["openalex_id"]
            if not wid:
                continue
            pub_map[wid] = {
                "id": wid,
                "title": w["title"],
                "publication_year": w.get("publication_year"),
                "cited_by_count": w.get("cited_by_count", 0),
                "doi": w.get("doi"),
                "venue": w.get("venue"),
                "open_access": w.get("open_access", False),
                "data_source_code": "openalex",
            }
            pub_auth_rows.append(
                {
                    "publication_id": wid,
                    "researcher_id": r["id"],
                    "author_position": idx,
                }
            )
    if pub_map:
        client.upsert("publications", list(pub_map.values()), on_conflict="id")
        client.upsert("publication_authors", pub_auth_rows, on_conflict="publication_id,researcher_id")

    print("[6/7] Upserting preliminary ranking run & results...")
    ranking_resp = client.upsert(
        "rankings",
        [
            {
                "code": "career-preliminary-2026",
                "title": "India Research Excellence Index — Preliminary Prototype Ranking",
                "category": "career",
                "evaluation_year": 2026,
                "methodology_version": meta["methodology_version"],
                "is_preliminary": True,
            }
        ],
        on_conflict="code",
    )
    ranking_id = ranking_resp[0]["id"]
    ranking_rows = [
        {
            "ranking_id": ranking_id,
            "researcher_id": r["id"],
            "overall_rank": r["overall_rank"],
            "field_rank": r["field_rank"],
            "field_total": r["field_total"],
            "field_percentile": r["field_percentile"],
            "annual_momentum_rank": r["annual_momentum_rank"],
            "preliminary_score": r["preliminary_score"],
        }
        for r in researchers
    ]
    client.upsert("ranking_results", ranking_rows, on_conflict="ranking_id,researcher_id")

    print("[7/7] Logging import job & validation summary...")
    job_resp = requests.post(
        f"{client.base}/data_import_jobs",
        headers=client.headers,
        json={
            "source_code": "openalex",
            "status": "completed",
            "researchers_imported": len(researchers),
            "institutions_imported": len(institutions),
            "completed_at": meta["last_updated"],
            "notes": "Initial OpenAlex India prototype ingestion.",
        },
        timeout=30,
    )
    if job_resp.ok and validation:
        job_id = job_resp.json()[0]["id"]
        requests.post(
            f"{client.base}/data_quality_checks",
            headers=client.headers,
            json={
                "import_job_id": job_id,
                "check_name": "Initial OpenAlex Ingestion Audit",
                "severity": "info",
                "details": validation.get("summary", {}),
            },
            timeout=30,
        )

    print("SUCCESS: Supabase PostgreSQL populated with real OpenAlex data!")


if __name__ == "__main__":
    main()
