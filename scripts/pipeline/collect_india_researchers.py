"""India Research Excellence Index - Prototype Data Pipeline.

Collects real Indian institution and researcher records from OpenAlex (CC0),
checks Scopus licensing availability, cleans & standardizes affiliations/states,
computes transparent preliminary field-aware rankings, runs validation checks,
and outputs a clean snapshot JSON ready for both Next.js and Supabase import.
"""

from __future__ import annotations

import json
import math
import os
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from providers.openalex_provider import OpenAlexProvider
from providers.scopus_provider import ScopusProvider


ROOT_DIR = Path(__file__).resolve().parents[2]
PROCESSED_DIR = ROOT_DIR / "data" / "processed"
SNAPSHOT_PATH = PROCESSED_DIR / "prototype_snapshot.json"
VALIDATION_PATH = PROCESSED_DIR / "validation_report.json"

# Canonical aliases for major Indian institutions so search works seamlessly
# whether users type "IIT Bombay" or "Indian Institute of Technology Bombay".
INSTITUTION_ALIASES: Dict[str, List[str]] = {
    "Indian Institute of Science": ["IISc", "IISc Bangalore", "IISc Bengaluru"],
    "Indian Institute of Technology Bombay": ["IIT Bombay", "IITB"],
    "Indian Institute of Technology Delhi": ["IIT Delhi", "IITD"],
    "Indian Institute of Technology Madras": ["IIT Madras", "IITM"],
    "Indian Institute of Technology Kanpur": ["IIT Kanpur", "IITK"],
    "Indian Institute of Technology Kharagpur": ["IIT Kharagpur", "IITKGP"],
    "Indian Institute of Technology Roorkee": ["IIT Roorkee", "IITR"],
    "Indian Institute of Technology Guwahati": ["IIT Guwahati", "IITG"],
    "Indian Institute of Technology Hyderabad": ["IIT Hyderabad", "IITH"],
    "Indian Institute of Technology (BHU) Varanasi": ["IIT BHU", "IIT Varanasi"],
    "All India Institute of Medical Sciences": ["AIIMS", "AIIMS New Delhi", "AIIMS Delhi"],
    "Tata Institute of Fundamental Research": ["TIFR", "TIFR Mumbai"],
    "University of Delhi": ["DU", "Delhi University"],
    "Jawaharlal Nehru University": ["JNU"],
    "Banaras Hindu University": ["BHU"],
    "University of Hyderabad": ["UoH", "HCU"],
    "Vellore Institute of Technology": ["VIT", "VIT Vellore"],
    "Jadavpur University": ["JU"],
    "Anna University": ["AU Chennai"],
    "Manipal Academy of Higher Education": ["MAHE", "Manipal University"],
    "Birla Institute of Technology and Science, Pilani": ["BITS Pilani", "BITS"],
    "Postgraduate Institute of Medical Education and Research": ["PGIMER", "PGIMER Chandigarh"],
    "Christian Medical College, Vellore": ["CMC Vellore"],
    "National Institute of Technology Tiruchirappalli": ["NIT Trichy", "NITT"],
    "National Institute of Technology Rourkela": ["NIT Rourkela", "NITRKL"],
    "Indian Statistical Institute": ["ISI Kolkata", "ISI"],
}

STATE_NORMALIZATION: Dict[str, str] = {
    "National Capital Territory of Delhi": "Delhi",
    "NCT of Delhi": "Delhi",
    "Delhi": "Delhi",
    "Maharashtra": "Maharashtra",
    "Karnataka": "Karnataka",
    "Tamil Nadu": "Tamil Nadu",
    "West Bengal": "West Bengal",
    "Uttar Pradesh": "Uttar Pradesh",
    "Telangana": "Telangana",
    "Andhra Pradesh": "Andhra Pradesh",
    "Gujarat": "Gujarat",
    "Rajasthan": "Rajasthan",
    "Kerala": "Kerala",
    "Punjab": "Punjab",
    "Chandigarh": "Chandigarh",
    "Haryana": "Haryana",
    "Madhya Pradesh": "Madhya Pradesh",
    "Odisha": "Odisha",
    "Assam": "Assam",
    "Bihar": "Bihar",
    "Uttarakhand": "Uttarakhand",
    "Jharkhand": "Jharkhand",
    "Himachal Pradesh": "Himachal Pradesh",
    "Jammu and Kashmir": "Jammu & Kashmir",
    "Puducherry": "Puducherry",
    "Goa": "Goa",
}


def slugify(text: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "-", text.strip().lower()).strip("-")
    return cleaned or "unknown"


def short_openalex_id(full_url: Optional[str]) -> str:
    if not full_url:
        return ""
    return full_url.rstrip("/").split("/")[-1]


def normalize_state(region: Optional[str]) -> str:
    if not region:
        return "Unspecified"
    return STATE_NORMALIZATION.get(region.strip(), region.strip())


def percentile_ranks(values: List[float]) -> List[float]:
    """Return 0..100 percentile scores (higher = better) with tie averaging."""
    n = len(values)
    if n == 0:
        return []
    if n == 1:
        return [100.0]
    indexed = sorted(enumerate(values), key=lambda x: x[1])
    ranks = [0.0] * n
    i = 0
    while i < n:
        j = i
        while j + 1 < n and indexed[j + 1][1] == indexed[i][1]:
            j += 1
        avg_pos = (i + j) / 2.0
        pct = (avg_pos / (n - 1)) * 100.0
        for k in range(i, j + 1):
            ranks[indexed[k][0]] = round(pct, 2)
        i = j + 1
    return ranks


def run_pipeline(
    target_institutions: int = 45,
    researchers_per_institution: int = 35,
    preload_works_for_top: int = 60,
) -> None:
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    run_timestamp = datetime.now(timezone.utc).isoformat()

    scopus = ScopusProvider()
    scopus_status = scopus.check_availability()
    print("[1/6] Scopus availability:", scopus_status)

    openalex = OpenAlexProvider()
    oa_status = openalex.check_availability()
    print("[2/6] OpenAlex availability:", oa_status)
    if not oa_status.get("available"):
        raise RuntimeError(f"OpenAlex API unreachable: {oa_status.get('reason')}")

    print(f"[3/6] Fetching top {target_institutions} Indian institutions from OpenAlex...")
    raw_institutions = openalex.fetch_indian_institutions(limit=target_institutions)

    institutions_by_oa_id: Dict[str, Dict[str, Any]] = {}
    institutions_list: List[Dict[str, Any]] = []

    for raw_inst in raw_institutions:
        oa_short = short_openalex_id(raw_inst.get("id"))
        if not oa_short:
            continue
        name = (raw_inst.get("display_name") or "").strip()
        geo = raw_inst.get("geo") or {}
        state = normalize_state(geo.get("region"))
        city = (geo.get("city") or "").strip() or "Unspecified"
        summary = raw_inst.get("summary_stats") or {}

        aliases = list(
            dict.fromkeys(
                INSTITUTION_ALIASES.get(name, [])
                + (raw_inst.get("display_name_alternatives") or [])[:4]
            )
        )
        inst_record = {
            "id": f"inst-{oa_short.lower()}",
            "slug": f"{slugify(name)}-{oa_short.lower()}",
            "openalex_id": oa_short,
            "ror_id": (raw_inst.get("ror") or "").replace("https://ror.org/", "") or None,
            "name": name,
            "aliases": aliases,
            "type": (raw_inst.get("type") or "education").title(),
            "city": city,
            "state": state,
            "country_code": geo.get("country_code") or "IN",
            "latitude": geo.get("latitude"),
            "longitude": geo.get("longitude"),
            "works_count": int(raw_inst.get("works_count") or 0),
            "cited_by_count": int(raw_inst.get("cited_by_count") or 0),
            "h_index": int(summary.get("h_index") or 0),
            "i10_index": int(summary.get("i10_index") or 0),
            "two_yr_mean_citedness": round(float(summary.get("2yr_mean_citedness") or 0.0), 2),
            "homepage_url": raw_inst.get("homepage_url"),
            "data_source": "OpenAlex",
            "last_updated": run_timestamp,
        }
        institutions_by_oa_id[oa_short] = inst_record
        institutions_list.append(inst_record)

    print(f"      Collected {len(institutions_list)} Indian institutions.")

    print("[4/6] Fetching researchers per institution & deduplicating...")
    researchers_by_oa_id: Dict[str, Dict[str, Any]] = {}
    orcid_to_oa_ids: Dict[str, List[str]] = defaultdict(list)
    name_inst_collisions: List[Dict[str, str]] = []
    seen_name_inst: Dict[Tuple[str, str], str] = {}
    raw_author_fetches = 0
    skipped_non_india_primary = 0
    current_year = datetime.now(timezone.utc).year

    for idx, inst in enumerate(institutions_list, start=1):
        oa_inst_id = inst["openalex_id"]
        print(f"      ({idx}/{len(institutions_list)}) {inst['name']} ({inst['state']})...")
        try:
            raw_authors = openalex.fetch_institution_researchers(
                oa_inst_id, limit=researchers_per_institution
            )
        except Exception as exc:
            print(f"        WARN: failed fetching authors for {inst['name']}: {exc}")
            continue

        for raw_auth in raw_authors:
            raw_author_fetches += 1
            auth_oa_id = short_openalex_id(raw_auth.get("id"))
            if not auth_oa_id:
                continue
            if auth_oa_id in researchers_by_oa_id:
                continue

            last_insts = raw_auth.get("last_known_institutions") or []
            primary_inst_raw = None
            for li in last_insts:
                if (li.get("country_code") or "").upper() == "IN":
                    primary_inst_raw = li
                    break

            if not primary_inst_raw:
                skipped_non_india_primary += 1
                continue

            primary_inst_oa = short_openalex_id(primary_inst_raw.get("id"))
            matched_inst = institutions_by_oa_id.get(primary_inst_oa) or inst

            full_name = (raw_auth.get("display_name") or "").strip()
            if not full_name:
                continue

            # Track potential same-name duplicates at same institution WITHOUT auto-merging
            name_key = (full_name.lower(), matched_inst["id"])
            if name_key in seen_name_inst and seen_name_inst[name_key] != auth_oa_id:
                name_inst_collisions.append(
                    {
                        "name": full_name,
                        "institution": matched_inst["name"],
                        "openalex_id_1": seen_name_inst[name_key],
                        "openalex_id_2": auth_oa_id,
                    }
                )
            else:
                seen_name_inst[name_key] = auth_oa_id

            orcid_raw = raw_auth.get("orcid")
            orcid = orcid_raw.replace("https://orcid.org/", "").strip() if orcid_raw else None
            if orcid:
                orcid_to_oa_ids[orcid].append(auth_oa_id)

            works_count = int(raw_auth.get("works_count") or 0)
            cited_by_count = int(raw_auth.get("cited_by_count") or 0)
            summary = raw_auth.get("summary_stats") or {}
            h_index = int(summary.get("h_index") or 0)
            i10_index = int(summary.get("i10_index") or 0)
            two_yr_citedness = round(float(summary.get("2yr_mean_citedness") or 0.0), 2)
            cpp = round(cited_by_count / works_count, 2) if works_count > 0 else 0.0

            # Topics -> OpenAlex taxonomy (Domain > Field > Subfield > Topic)
            topics_raw = raw_auth.get("topics") or []
            primary_domain = "Multilevel / General"
            primary_field = "Multidisciplinary"
            primary_subfield = "General Science"
            top_topics: List[Dict[str, Any]] = []

            if topics_raw:
                t0 = topics_raw[0]
                primary_domain = (t0.get("domain") or {}).get("display_name") or primary_domain
                primary_field = (t0.get("field") or {}).get("display_name") or primary_field
                primary_subfield = (t0.get("subfield") or {}).get("display_name") or primary_subfield
                for t in topics_raw[:5]:
                    top_topics.append(
                        {
                            "name": t.get("display_name"),
                            "count": int(t.get("count") or 0),
                            "field": (t.get("field") or {}).get("display_name"),
                            "subfield": (t.get("subfield") or {}).get("display_name"),
                        }
                    )

            # Yearly trends (last 10 years)
            counts_by_year_raw = sorted(
                raw_auth.get("counts_by_year") or [],
                key=lambda y: int(y.get("year") or 0),
            )
            counts_by_year = [
                {
                    "year": int(y.get("year") or 0),
                    "works_count": int(y.get("works_count") or 0),
                    "cited_by_count": int(y.get("cited_by_count") or 0),
                }
                for y in counts_by_year_raw
                if int(y.get("year") or 0) >= current_year - 10
            ]
            recent_5yr_works = sum(
                y["works_count"] for y in counts_by_year if y["year"] >= current_year - 5
            )
            recent_5yr_citations = sum(
                y["cited_by_count"] for y in counts_by_year if y["year"] >= current_year - 5
            )

            # Affiliations history
            affiliations_history: List[Dict[str, Any]] = []
            for aff in (raw_auth.get("affiliations") or [])[:8]:
                aff_inst = aff.get("institution") or {}
                aff_years = sorted(aff.get("years") or [])
                if aff_inst.get("display_name"):
                    affiliations_history.append(
                        {
                            "institution_name": aff_inst.get("display_name"),
                            "country_code": aff_inst.get("country_code"),
                            "years": aff_years,
                        }
                    )

            researchers_by_oa_id[auth_oa_id] = {
                "id": f"res-{auth_oa_id.lower()}",
                "slug": f"{slugify(full_name)}-{auth_oa_id.lower()}",
                "openalex_id": auth_oa_id,
                "orcid": orcid,
                "scopus_author_id": None,  # Not populated from OpenAlex
                "full_name": full_name,
                "alternative_names": (raw_auth.get("display_name_alternatives") or [])[:4],
                "institution_id": matched_inst["id"],
                "institution_name": matched_inst["name"],
                "institution_slug": matched_inst["slug"],
                "institution_type": matched_inst["type"],
                "city": matched_inst["city"],
                "state": matched_inst["state"],
                "primary_domain": primary_domain,
                "primary_field": primary_field,
                "primary_subfield": primary_subfield,
                "topics": top_topics,
                "works_count": works_count,
                "cited_by_count": cited_by_count,
                "h_index": h_index,
                "i10_index": i10_index,
                "two_yr_mean_citedness": two_yr_citedness,
                "citations_per_publication": cpp,
                "recent_5yr_works": recent_5yr_works,
                "recent_5yr_citations": recent_5yr_citations,
                "counts_by_year": counts_by_year,
                "affiliations_history": affiliations_history,
                "top_works": [],
                "data_source": "OpenAlex",
                "last_updated": run_timestamp,
            }

    researchers = list(researchers_by_oa_id.values())
    print(f"      Deduplicated real Indian researchers collected: {len(researchers)}")

    print("[5/6] Running preliminary field-aware ranking engine...")
    by_field: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for r in researchers:
        by_field[r["primary_field"]].append(r)

    for field_name, group in by_field.items():
        h_pct = percentile_ranks([float(r["h_index"]) for r in group])
        c_pct = percentile_ranks([math.log1p(float(r["cited_by_count"])) for r in group])
        rec_pct = percentile_ranks([math.log1p(float(r["recent_5yr_citations"])) for r in group])
        cpp_pct = percentile_ranks([min(float(r["citations_per_publication"]), 250.0) for r in group])

        for i, r in enumerate(group):
            composite = (
                0.40 * h_pct[i]
                + 0.35 * c_pct[i]
                + 0.15 * rec_pct[i]
                + 0.10 * cpp_pct[i]
            )
            r["preliminary_score"] = round(composite, 2)

        group_sorted = sorted(
            group,
            key=lambda x: (x["preliminary_score"], x["cited_by_count"], x["h_index"]),
            reverse=True,
        )
        n_group = len(group_sorted)
        for rank_idx, r in enumerate(group_sorted, start=1):
            r["field_rank"] = rank_idx
            r["field_total"] = n_group
            r["field_percentile"] = round(((n_group - rank_idx + 1) / n_group) * 100.0, 1)

    # Overall prototype ranks (preliminary)
    researchers.sort(
        key=lambda x: (x["preliminary_score"], x["h_index"], x["cited_by_count"]),
        reverse=True,
    )
    for overall_idx, r in enumerate(researchers, start=1):
        r["overall_rank"] = overall_idx

    # Annual momentum rank (5-year citation velocity + 2yr mean citedness)
    annual_sorted = sorted(
        researchers,
        key=lambda x: (x["recent_5yr_citations"], x["two_yr_mean_citedness"]),
        reverse=True,
    )
    for ann_idx, r in enumerate(annual_sorted, start=1):
        r["annual_momentum_rank"] = ann_idx

    # Re-sort default array by overall_rank
    researchers.sort(key=lambda x: x["overall_rank"])

    # Preload top 5 representative works for top researchers so profiles feel rich immediately
    print(f"[6/6] Preloading representative works for top {preload_works_for_top} researchers...")
    for idx, r in enumerate(researchers[:preload_works_for_top], start=1):
        try:
            works = openalex.fetch_researcher_works(r["openalex_id"], limit=5)
            r["top_works"] = [
                {
                    "openalex_id": short_openalex_id(w.get("id")),
                    "title": w.get("title") or "Untitled Work",
                    "publication_year": w.get("publication_year"),
                    "cited_by_count": int(w.get("cited_by_count") or 0),
                    "doi": w.get("doi"),
                    "venue": (
                        ((w.get("primary_location") or {}).get("source") or {}).get("display_name")
                        or "Indexed Publication"
                    ),
                    "open_access": bool((w.get("open_access") or {}).get("is_oa")),
                }
                for w in works
            ]
        except Exception as exc:
            print(f"        WARN: works fetch failed for {r['full_name']}: {exc}")

    # Compute accurate institution aggregates from collected cohort
    inst_researcher_counts = Counter(r["institution_id"] for r in researchers)
    inst_citation_sums: Dict[str, int] = defaultdict(int)
    inst_fields: Dict[str, Counter] = defaultdict(Counter)
    for r in researchers:
        inst_citation_sums[r["institution_id"]] += r["cited_by_count"]
        inst_fields[r["institution_id"]][r["primary_field"]] += 1

    active_institutions = []
    for inst in institutions_list:
        count = inst_researcher_counts.get(inst["id"], 0)
        if count == 0:
            continue
        inst["indexed_researchers_count"] = count
        inst["cohort_citations_sum"] = inst_citation_sums[inst["id"]]
        inst["top_fields"] = [f for f, _ in inst_fields[inst["id"]].most_common(4)]
        active_institutions.append(inst)

    active_institutions.sort(key=lambda x: x["indexed_researchers_count"], reverse=True)

    # Field & subfield summaries
    field_map: Dict[str, Dict[str, Any]] = {}
    for r in researchers:
        fname = r["primary_field"]
        if fname not in field_map:
            field_map[fname] = {
                "slug": slugify(fname),
                "name": fname,
                "domain": r["primary_domain"],
                "researcher_count": 0,
                "total_citations": 0,
                "total_works": 0,
                "h_index_sum": 0,
                "subfields": Counter(),
            }
        entry = field_map[fname]
        entry["researcher_count"] += 1
        entry["total_citations"] += r["cited_by_count"]
        entry["total_works"] += r["works_count"]
        entry["h_index_sum"] += r["h_index"]
        entry["subfields"][r["primary_subfield"]] += 1

    fields_summary = []
    for entry in field_map.values():
        cnt = entry["researcher_count"]
        fields_summary.append(
            {
                "slug": entry["slug"],
                "name": entry["name"],
                "domain": entry["domain"],
                "researcher_count": cnt,
                "total_citations": entry["total_citations"],
                "total_works": entry["total_works"],
                "avg_h_index": round(entry["h_index_sum"] / cnt, 1) if cnt else 0.0,
                "subfields": [
                    {"name": sf, "slug": slugify(sf), "count": sf_cnt}
                    for sf, sf_cnt in entry["subfields"].most_common()
                ],
            }
        )
    fields_summary.sort(key=lambda x: x["researcher_count"], reverse=True)

    orcid_count = sum(1 for r in researchers if r["orcid"])
    state_known_count = sum(1 for r in researchers if r["state"] != "Unspecified")
    orcid_collisions = {k: v for k, v in orcid_to_oa_ids.items() if len(v) > 1}

    validation_report = {
        "generated_at": run_timestamp,
        "methodology_version": "v0.1-prototype-openalex",
        "providers": {
            "scopus": scopus_status,
            "openalex": oa_status,
        },
        "summary": {
            "raw_author_fetches": raw_author_fetches,
            "skipped_non_india_primary": skipped_non_india_primary,
            "unique_researchers_stored": len(researchers),
            "active_institutions_stored": len(active_institutions),
            "research_fields_count": len(fields_summary),
            "orcid_coverage_count": orcid_count,
            "orcid_coverage_pct": round((orcid_count / len(researchers)) * 100, 1) if researchers else 0.0,
            "state_coverage_pct": round((state_known_count / len(researchers)) * 100, 1) if researchers else 0.0,
            "preloaded_works_profiles": preload_works_for_top,
        },
        "quality_flags": {
            "potential_same_name_institution_collisions": name_inst_collisions[:25],
            "orcid_multi_id_collisions": orcid_collisions,
            "note": "Uncertain researcher identities are flagged for admin review rather than auto-merged.",
        },
    }

    snapshot = {
        "meta": {
            "platform_name": "India Research Excellence Index",
            "data_source": "OpenAlex",
            "source_license": "CC0 Public Domain Metadata",
            "scopus_status": "Pending Commercial Licensing (Modular Adapter Ready)",
            "methodology_version": "v0.1-prototype-openalex",
            "is_preliminary_prototype": True,
            "last_updated": run_timestamp,
            "counts": {
                "researchers": len(researchers),
                "institutions": len(active_institutions),
                "fields": len(fields_summary),
                "states": len({r["state"] for r in researchers if r["state"] != "Unspecified"}),
            },
        },
        "institutions": active_institutions,
        "fields": fields_summary,
        "researchers": researchers,
    }

    with open(SNAPSHOT_PATH, "w", encoding="utf-8") as f:
        json.dump(snapshot, f, ensure_ascii=False, indent=2)

    with open(VALIDATION_PATH, "w", encoding="utf-8") as f:
        json.dump(validation_report, f, ensure_ascii=False, indent=2)

    print(f"DONE! Saved snapshot to {SNAPSHOT_PATH}")
    print(f"Saved validation report to {VALIDATION_PATH}")


if __name__ == "__main__":
    run_pipeline()
