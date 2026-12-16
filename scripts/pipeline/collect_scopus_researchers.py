"""Phase 3-10: Scopus Data Collection, Cleaning, Metric Calculation, and Snapshot Generator.

Uses ONLY accessible Elsevier endpoints verified in Phase 1:
  1. Scopus Search (STANDARD, count=25)
  2. Abstract Retrieval (META) -> extracts first-author @auid and affiliation @id
  3. Serial Title (ISSN) -> extracts Scopus ASJC subject areas

Reads candidate names/ORCIDs/institutions ONLY as matching inputs from
data/processed/prototype_snapshot.json. NEVER copies OpenAlex metrics.

Outputs:
  - data/scopus_prototype_snapshot.json
  - data/scopus_data_quality_report.md
  - data/scopus_checkpoint.json (for resume capability)
  - data/scopus_journal_cache.json (for ISSN -> ASJC subject area caching)
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd
from dotenv import load_dotenv

from providers.scopus_provider import ScopusProvider

ROOT_DIR = Path(__file__).resolve().parents[2]
load_dotenv(ROOT_DIR / ".env.local")
load_dotenv(ROOT_DIR / ".env")

OPENALEX_CANDIDATES_PATH = ROOT_DIR / "data" / "processed" / "prototype_snapshot.json"
FIELD_MAPPING_PATH = ROOT_DIR / "data" / "scopus_field_mapping.json"
CHECKPOINT_PATH = ROOT_DIR / "data" / "scopus_checkpoint.json"
JOURNAL_CACHE_PATH = ROOT_DIR / "data" / "scopus_journal_cache.json"
SCOPUS_SNAPSHOT_PATH = ROOT_DIR / "data" / "scopus_prototype_snapshot.json"
QUALITY_REPORT_PATH = ROOT_DIR / "data" / "scopus_data_quality_report.md"


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.strip().lower()).strip("-") or "unknown"


def normalize_ascii(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text or "")
    return "".join(c for c in nfkd if not unicodedata.combining(c)).lower().strip()


def extract_surname_and_initial(full_name: str) -> Tuple[str, str]:
    cleaned = re.sub(r"[^a-zA-Z\s\.-]", " ", normalize_ascii(full_name))
    parts = [p.strip(".") for p in cleaned.split() if p.strip(".")]
    if not parts:
        return "", ""
    if len(parts) == 1:
        return parts[0], ""
    return parts[-1], parts[0][0]


def first_name_compatible(cand_name: str, scopus_name: str) -> bool:
    """Reject false-positive matches where given names conflict (e.g. Amitava != Subhash)."""
    c_clean = re.sub(r"[^a-zA-Z\s]", " ", normalize_ascii(cand_name)).split()
    s_clean = re.sub(r"[^a-zA-Z\s]", " ", normalize_ascii(scopus_name)).split()
    if len(c_clean) < 2 or len(s_clean) < 2:
        return True
    c_first = c_clean[0]
    s_first = s_clean[0]
    # Initial must match first letter
    if c_first[0] != s_first[0]:
        return False
    # If both have multi-letter given names, require exact or prefix match
    if len(c_first) >= 3 and len(s_first) >= 3:
        return c_first == s_first or c_first.startswith(s_first) or s_first.startswith(c_first)
    return True


def institution_search_phrase(inst_name: str, aliases: List[str]) -> str:
    """Choose a clean affiliation phrase for Scopus AFFIL() queries."""
    # Prefer official canonical name without overly restrictive punctuation
    clean = re.sub(r"[,()]+", " ", inst_name).strip()
    clean = re.sub(r"\s+", " ", clean)
    return clean


def affiliation_matches(affil_names: List[str], target_name: str, aliases: List[str]) -> bool:
    targets = [normalize_ascii(target_name)] + [normalize_ascii(a) for a in aliases]
    for aff in affil_names:
        norm_aff = normalize_ascii(aff)
        for t in targets:
            if not t:
                continue
            if t in norm_aff or norm_aff in t:
                return True
            # Handle IIT / IISc / AIIMS acronyms
            t_tokens = set(t.split()) - {"of", "and", "for", "the", "in", "indian", "institute", "technology", "university"}
            a_tokens = set(norm_aff.split()) - {"of", "and", "for", "the", "in", "indian", "institute", "technology", "university"}
            if t_tokens and a_tokens and len(t_tokens & a_tokens) >= 1:
                if any(len(tok) >= 4 for tok in (t_tokens & a_tokens)):
                    return True
    return False


def compute_h_index(citations: List[int]) -> int:
    sorted_c = sorted((max(0, int(c)) for c in citations), reverse=True)
    h = 0
    for idx, c in enumerate(sorted_c, start=1):
        if c >= idx:
            h = idx
        else:
            break
    return h


def percentile_ranks(values: List[float]) -> List[float]:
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


def select_diverse_candidates(
    oa_snapshot: Dict[str, Any],
    limit: int,
) -> List[Dict[str, Any]]:
    """Select verified Indian-affiliated candidates across institutions & fields.

    Uses ONLY identity/affiliation metadata (name, ORCID, institution, state)
    and deliberately skips the 111 profiles lacking Indian affiliation history.
    """
    inst_map = {i["id"]: i for i in oa_snapshot["institutions"]}
    eligible: List[Dict[str, Any]] = []
    for r in oa_snapshot["researchers"]:
        hist = r.get("affiliations_history") or []
        has_in_hist = any((a.get("country_code") or "").upper() == "IN" for a in hist)
        if not has_in_hist:
            continue
        if not r.get("orcid"):
            # Prioritize ORCID-linked candidates first for higher-precision Scopus matching
            continue
        inst = inst_map.get(r["institution_id"], {})
        eligible.append(
            {
                "candidate_ref_id": r["id"],
                "full_name": r["full_name"],
                "orcid": r["orcid"],
                "institution_id": r["institution_id"],
                "institution_name": r["institution_name"],
                "institution_aliases": inst.get("aliases") or [],
                "institution_type": r.get("institution_type") or "Education",
                "city": r["city"],
                "state": r["state"],
                "hint_field": r["primary_field"],
            }
        )

    # Round-robin across institutions and hint fields for balanced coverage
    by_inst: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for c in eligible:
        by_inst[c["institution_id"]].append(c)

    selected: List[Dict[str, Any]] = []
    seen_ids = set()
    seen_names_per_inst = set()
    inst_keys = list(by_inst.keys())
    idx_per_inst = {k: 0 for k in inst_keys}

    while len(selected) < limit:
        added_any = False
        for k in inst_keys:
            if len(selected) >= limit:
                break
            pool = by_inst[k]
            while idx_per_inst[k] < len(pool):
                cand = pool[idx_per_inst[k]]
                idx_per_inst[k] += 1
                name_key = (cand["full_name"].lower(), cand["institution_id"])
                if cand["candidate_ref_id"] in seen_ids or name_key in seen_names_per_inst:
                    continue
                seen_ids.add(cand["candidate_ref_id"])
                seen_names_per_inst.add(name_key)
                selected.append(cand)
                added_any = True
                break
        if not added_any:
            break
    return selected


def match_candidate_to_scopus_auid(
    provider: ScopusProvider,
    cand: Dict[str, Any],
) -> Dict[str, Any]:
    """Conservatively match a candidate to a Scopus Author ID (AU-ID).

    Uses Scopus Search (STANDARD) + Abstract Retrieval (META) on first-author papers.
    Never automatically merges conflicting AU-IDs.
    """
    surname, first_init = extract_surname_and_initial(cand["full_name"])
    if not surname or len(surname) < 2:
        return {"status": "unmatched", "reason": "Insufficient surname for Scopus query"}

    candidate_eids: List[str] = []
    search_entries: List[Dict[str, Any]] = []

    # 1. Search by ORCID + FIRSTAUTH first (exact first-author match for that ORCID)
    if cand.get("orcid"):
        try:
            sr_fa_orcid = provider.search_scopus(
                query=f"ORCID({cand['orcid']}) AND FIRSTAUTH({surname})",
                start=0,
                count=10,
                sort="-citedby-count",
            )
            search_entries.extend(sr_fa_orcid.get("entry") or [])
            if not search_entries:
                sr = provider.search_scopus(
                    query=f"ORCID({cand['orcid']})",
                    start=0,
                    count=25,
                    sort="-citedby-count",
                )
                search_entries.extend(sr.get("entry") or [])
        except Exception as exc:
            return {"status": "error", "reason": f"ORCID search error: {exc}"}

    def is_matching_first_author_entry(entry: Dict[str, Any]) -> bool:
        creator = normalize_ascii(entry.get("dc:creator") or "")
        if surname not in creator:
            return False
        affs = entry.get("affiliation") or []
        has_india = any(
            normalize_ascii(a.get("affiliation-country") or "") == "india" for a in affs
        )
        if not has_india:
            return False
        aff_names = [a.get("affilname") or "" for a in affs]
        return affiliation_matches(
            aff_names, cand["institution_name"], cand.get("institution_aliases") or []
        )

    for entry in search_entries:
        eid = entry.get("eid")
        if eid and is_matching_first_author_entry(entry):
            candidate_eids.append(eid)
        if len(candidate_eids) >= 2:
            break

    # 2. Fallback: FIRSTAUTH + AFFIL query if ORCID search didn't return a first-author paper in top 25
    if not candidate_eids:
        inst_phrase = institution_search_phrase(
            cand["institution_name"], cand.get("institution_aliases") or []
        )
        try:
            sr2 = provider.search_scopus(
                query=f'FIRSTAUTH({surname}) AND AFFIL("{inst_phrase}")',
                start=0,
                count=15,
                sort="-citedby-count",
            )
            for entry in (sr2.get("entry") or []):
                eid = entry.get("eid")
                creator = normalize_ascii(entry.get("dc:creator") or "")
                if eid and surname in creator:
                    if not first_init or f" {first_init}" in creator or creator.startswith(f"{surname} {first_init}"):
                        if is_matching_first_author_entry(entry):
                            candidate_eids.append(eid)
                if len(candidate_eids) >= 2:
                    break
        except Exception as exc:
            return {"status": "error", "reason": f"FIRSTAUTH search error: {exc}"}

    if not candidate_eids:
        return {
            "status": "unmatched",
            "reason": "No verified Indian first-author document found to extract Scopus AU-ID.",
        }

    # 3. Extract @auid via Abstract Retrieval (META)
    discovered_auids: List[str] = []
    discovered_aff_ids: List[str] = []
    discovered_names: List[str] = []
    discovered_aff_names: List[str] = []

    for eid in candidate_eids[:2]:
        try:
            meta_resp = provider.fetch_abstract_meta(eid)
        except Exception as exc:
            return {"status": "error", "reason": f"Abstract META error for {eid}: {exc}"}

        core = meta_resp.get("coredata") or {}
        authors = (core.get("dc:creator") or {}).get("author") or []
        if isinstance(authors, dict):
            authors = [authors]
        if not authors:
            continue
        a0 = authors[0]
        auid = str(a0.get("@auid") or "").strip()
        auth_surname = normalize_ascii(a0.get("ce:surname") or "")
        given = str(a0.get("ce:given-name") or "").strip()
        surn = str(a0.get("ce:surname") or "").strip()
        pref = a0.get("preferred-name") or {}
        full_scopus_name = (
            f"{pref.get('ce:given-name') or given} {pref.get('ce:surname') or surn}".strip()
            or cand["full_name"]
        )

        if auid and surname in auth_surname and first_name_compatible(cand["full_name"], full_scopus_name):
            discovered_auids.append(auid)
            discovered_names.append(full_scopus_name)
            a_affs = a0.get("affiliation") or []
            if isinstance(a_affs, dict):
                a_affs = [a_affs]
            for af in a_affs:
                if af.get("@id"):
                    discovered_aff_ids.append(str(af["@id"]))

        top_affs = meta_resp.get("affiliation") or []
        if isinstance(top_affs, dict):
            top_affs = [top_affs]
        for af in top_affs:
            if normalize_ascii(af.get("affiliation-country") or "") == "india" and af.get("affilname"):
                discovered_aff_names.append(af["affilname"])

    unique_auids = list(dict.fromkeys(discovered_auids))
    if not unique_auids:
        return {"status": "unmatched", "reason": "Abstract META author surname mismatch or missing @auid."}

    if len(unique_auids) > 1:
        return {
            "status": "manual_review",
            "reason": f"Ambiguous match: multiple Scopus AU-IDs returned ({', '.join(unique_auids)}).",
            "candidate_auids": unique_auids,
        }

    return {
        "status": "verified",
        "scopus_author_id": unique_auids[0],
        "scopus_full_name": discovered_names[0],
        "scopus_affiliation_ids": list(dict.fromkeys(discovered_aff_ids)),
        "scopus_india_affiliations": list(dict.fromkeys(discovered_aff_names)),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Collect Scopus prototype dataset.")
    parser.add_argument("--limit", type=int, default=65, help="Target candidate researchers to process")
    parser.add_argument("--max-pages", type=int, default=40, help="Max Scopus Search pages per author (25/page)")
    args = parser.parse_args()

    if not OPENALEX_CANDIDATES_PATH.exists():
        raise SystemExit(f"Candidate list not found: {OPENALEX_CANDIDATES_PATH}")
    if not FIELD_MAPPING_PATH.exists():
        raise SystemExit(f"Field mapping not found: {FIELD_MAPPING_PATH}")

    oa_snapshot = json.loads(OPENALEX_CANDIDATES_PATH.read_text(encoding="utf-8"))
    field_mapping = json.loads(FIELD_MAPPING_PATH.read_text(encoding="utf-8"))
    asjc_map = field_mapping["asjc_abbreviations"]

    provider = ScopusProvider()
    avail = provider.check_availability()
    print("[1/5] Scopus availability:", avail.get("reason"))
    if not avail.get("available"):
        raise SystemExit(f"Scopus unavailable: {avail.get('reason')}")

    # Load journal ISSN cache & checkpoint
    journal_cache: Dict[str, Any] = (
        json.loads(JOURNAL_CACHE_PATH.read_text(encoding="utf-8"))
        if JOURNAL_CACHE_PATH.exists()
        else {}
    )
    checkpoint: Dict[str, Any] = (
        json.loads(CHECKPOINT_PATH.read_text(encoding="utf-8"))
        if CHECKPOINT_PATH.exists()
        else {"processed_candidates": {}, "auid_seen": {}}
    )

    candidates = select_diverse_candidates(oa_snapshot, limit=args.limit)
    print(f"[2/5] Selected {len(candidates)} verified-Indian candidate researchers across institutions.")

    processed = checkpoint["processed_candidates"]
    for idx, cand in enumerate(candidates, start=1):
        ref_id = cand["candidate_ref_id"]
        if ref_id in processed:
            print(f"      ({idx}/{len(candidates)}) [CACHED] {cand['full_name']}")
            continue

        print(f"      ({idx}/{len(candidates)}) Matching {cand['full_name']} ({cand['institution_name']})...")
        match_res = match_candidate_to_scopus_auid(provider, cand)
        if match_res["status"] != "verified":
            processed[ref_id] = {
                "candidate": cand,
                "match": match_res,
                "works_bundle": None,
            }
            CHECKPOINT_PATH.write_text(json.dumps(checkpoint, indent=2, ensure_ascii=False), encoding="utf-8")
            print(f"        -> {match_res['status']}: {match_res.get('reason')}")
            continue

        auid = match_res["scopus_author_id"]
        print(f"        -> Matched AU-ID {auid}. Retrieving Scopus bibliography...")
        try:
            works_bundle = provider.fetch_all_author_works(auid, max_pages=args.max_pages)
        except Exception as exc:
            processed[ref_id] = {
                "candidate": cand,
                "match": {"status": "error", "reason": f"Bibliography fetch failed: {exc}", "scopus_author_id": auid},
                "works_bundle": None,
            }
            CHECKPOINT_PATH.write_text(json.dumps(checkpoint, indent=2, ensure_ascii=False), encoding="utf-8")
            continue

        # Enrich unique journal ISSNs via Serial Title API (cached, bounded to top 35 entries per author)
        for entry in works_bundle["entries"][:35]:
            raw_issn = (entry.get("prism:issn") or entry.get("prism:eIssn") or "").strip()
            if not raw_issn:
                continue
            issn_key = raw_issn.replace("-", "")
            if issn_key not in journal_cache:
                try:
                    serial = provider.fetch_serial_by_issn(issn_key)
                    if serial:
                        journal_cache[issn_key] = {
                            "title": serial.get("dc:title"),
                            "subject_areas": [
                                {
                                    "code": sa.get("@code"),
                                    "abbrev": sa.get("@abbrev"),
                                    "name": sa.get("$"),
                                }
                                for sa in (serial.get("subject-area") or [])
                                if isinstance(sa, dict)
                            ],
                        }
                    else:
                        journal_cache[issn_key] = {"title": entry.get("prism:publicationName"), "subject_areas": []}
                except Exception:
                    journal_cache[issn_key] = {"title": entry.get("prism:publicationName"), "subject_areas": []}

        processed[ref_id] = {
            "candidate": cand,
            "match": match_res,
            "works_bundle": works_bundle,
        }
        CHECKPOINT_PATH.write_text(json.dumps(checkpoint, indent=2, ensure_ascii=False), encoding="utf-8")
        JOURNAL_CACHE_PATH.write_text(json.dumps(journal_cache, indent=2, ensure_ascii=False), encoding="utf-8")
        print(
            f"        -> Retrieved {works_bundle['retrieved_count']} / {works_bundle['total_results']} works."
        )

    # ------------------------------------------------------------------
    # PHASE 4, 5, 6, 7: Clean, Standardize, Calculate Metrics & Rank
    # ------------------------------------------------------------------
    print("[3/5] Processing Scopus metrics & ASJC subject mapping with Pandas...")
    collection_iso = datetime.now(timezone.utc).isoformat()
    collection_date = collection_iso[:10]

    auid_groups: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    unmatched_records: List[Dict[str, Any]] = []
    manual_review_records: List[Dict[str, Any]] = []
    error_records: List[Dict[str, Any]] = []

    for ref_id, item in processed.items():
        status = item["match"]["status"]
        if status == "verified" and item.get("works_bundle"):
            cand_name = item["candidate"]["full_name"]
            scopus_name = item["match"].get("scopus_full_name") or cand_name
            total_res = int(item["works_bundle"].get("total_results") or 0)
            if not first_name_compatible(cand_name, scopus_name):
                item["match"]["status"] = "manual_review"
                item["match"]["reason"] = (
                    f"Given-name mismatch flagged for review: '{cand_name}' vs Scopus '{scopus_name}'."
                )
                manual_review_records.append(item)
                continue
            if total_res < 15:
                item["match"]["status"] = "manual_review"
                item["match"]["reason"] = (
                    f"Low publication count ({total_res} works) suggests split/secondary Scopus AU-ID ({item['match'].get('scopus_author_id')})."
                )
                manual_review_records.append(item)
                continue
            auid_groups[item["match"]["scopus_author_id"]].append(item)
        elif status == "manual_review":
            manual_review_records.append(item)
        elif status == "error":
            error_records.append(item)
        else:
            unmatched_records.append(item)

    # Deduplicate by Scopus AU-ID
    researchers_list: List[Dict[str, Any]] = []
    all_publications_seen: set[str] = set()
    duplicate_pub_count = 0
    unmapped_asjc_seen: Counter = Counter()

    for auid, group_items in auid_groups.items():
        # If multiple candidates resolved to the same AU-ID, keep first and flag duplicate
        item = group_items[0]
        cand = item["candidate"]
        match_info = item["match"]
        wb = item["works_bundle"]

        # Deduplicate works within author by eid/scopus_id
        pub_rows: List[Dict[str, Any]] = []
        seen_eids: set[str] = set()
        for e in wb["entries"]:
            eid = str(e.get("eid") or e.get("dc:identifier") or "").strip()
            if not eid:
                continue
            if eid in seen_eids:
                duplicate_pub_count += 1
                continue
            seen_eids.add(eid)
            all_publications_seen.add(eid)

            cover_date = str(e.get("prism:coverDate") or "")
            pub_year: Optional[int] = None
            if len(cover_date) >= 4 and cover_date[:4].isdigit():
                pub_year = int(cover_date[:4])

            raw_issn = (e.get("prism:issn") or e.get("prism:eIssn") or "").strip().replace("-", "")
            j_info = journal_cache.get(raw_issn, {})
            subj_list = j_info.get("subject_areas") or []

            pub_rows.append(
                {
                    "scopus_eid": eid,
                    "scopus_id": str(e.get("dc:identifier") or "").replace("SCOPUS_ID:", ""),
                    "doi": f"https://doi.org/{e['prism:doi']}" if e.get("prism:doi") else None,
                    "title": e.get("dc:title") or "Untitled Document",
                    "publication_year": pub_year,
                    "source_title": e.get("prism:publicationName") or "Indexed Source",
                    "document_type": e.get("subtypeDescription") or e.get("subtype") or "Article",
                    "cited_by_count": int(e.get("citedby-count") or 0),
                    "open_access": bool(e.get("openaccessFlag")),
                    "subject_areas": subj_list,
                }
            )

        df = pd.DataFrame(pub_rows)
        if df.empty:
            continue

        total_pubs = int(wb["total_results"])
        retrieved_pubs = len(df)
        truncated = bool(wb["coverage_truncated"])
        total_citations = int(df["cited_by_count"].sum())
        calc_h_index = compute_h_index(df["cited_by_count"].tolist())
        calc_i10 = int((df["citedby_count"] >= 10).sum()) if "citedby_count" in df else int((df["cited_by_count"] >= 10).sum())
        cpp = round(total_citations / retrieved_pubs, 2) if (retrieved_pubs > 0 and not truncated) else None

        # Strict 5 complete calendar years: 2021-2025
        df_valid_yr = df.dropna(subset=["publication_year"]).copy()
        recent_mask = (df_valid_yr["publication_year"] >= 2021) & (df_valid_yr["publication_year"] <= 2025)
        recent_works_5y = int(recent_mask.sum())
        recent_pubyear_cites = int(df_valid_yr.loc[recent_mask, "cited_by_count"].sum())

        # Yearly publications series (last 10 years: 2016..2026); cited_by_count is null (Citation Overview 403)
        year_counts = df_valid_yr.groupby("publication_year").size().to_dict()
        counts_by_year = [
            {
                "year": int(yr),
                "works_count": int(year_counts.get(yr, 0)),
                "cited_by_count": None,
            }
            for yr in range(2016, 2027)
            if int(year_counts.get(yr, 0)) > 0
        ]

        # Subject Area Voting from Serial Title ASJC
        abbrev_votes: Counter = Counter()
        subfield_votes: Counter = Counter()
        raw_asjc_names: Counter = Counter()

        for row in pub_rows:
            for sa in row["subject_areas"]:
                ab = sa.get("abbrev")
                nm = sa.get("name")
                if ab:
                    abbrev_votes[ab] += 1
                if nm:
                    subfield_votes[nm] += 1
                    raw_asjc_names[f"{ab}: {nm}"] += 1

        # Prefer specific discipline over MULT unless only MULT exists
        specific_votes = Counter({k: v for k, v in abbrev_votes.items() if k != "MULT"})
        winning_abbrev = (
            specific_votes.most_common(1)[0][0]
            if specific_votes
            else (abbrev_votes.most_common(1)[0][0] if abbrev_votes else None)
        )

        primary_field = "Unclassified (No Serial ASJC)"
        primary_domain = "Multidisciplinary"
        if winning_abbrev and winning_abbrev in asjc_map:
            mapped = asjc_map[winning_abbrev]
            primary_field = mapped["target_field"]
            primary_domain = mapped["target_domain"]
        elif winning_abbrev == "VETE":
            primary_field = "Veterinary"
            primary_domain = "Life Sciences"
            unmapped_asjc_seen["VETE"] += 1
        elif winning_abbrev == "MULT":
            primary_field = "Multidisciplinary"
            primary_domain = "Multidisciplinary"
            unmapped_asjc_seen["MULT"] += 1
        elif winning_abbrev:
            primary_field = winning_abbrev
            unmapped_asjc_seen[winning_abbrev] += 1

        # Pick top subfield belonging to winning_abbrev if possible
        matching_subfields = [
            (sa["name"], cnt)
            for row in pub_rows
            for sa in row["subject_areas"]
            if sa.get("abbrev") == winning_abbrev and sa.get("name")
            for cnt in [subfield_votes[sa["name"]]]
        ]
        primary_subfield = (
            sorted(matching_subfields, key=lambda x: x[1], reverse=True)[0][0]
            if matching_subfields
            else (subfield_votes.most_common(1)[0][0] if subfield_votes else primary_field)
        )

        top_topics = [
            {
                "name": nm,
                "count": cnt,
                "field": primary_field,
                "subfield": nm,
            }
            for nm, cnt in subfield_votes.most_common(5)
        ]

        # Top 6 cited Scopus works
        top_df = df.sort_values(by="cited_by_count", ascending=False).head(6)
        top_works = [
            {
                "openalex_id": str(w["scopus_eid"]) if pd.notna(w.get("scopus_eid")) else "",
                "scopus_eid": str(w["scopus_eid"]) if pd.notna(w.get("scopus_eid")) else "",
                "title": str(w["title"]) if pd.notna(w.get("title")) else "Untitled Publication",
                "publication_year": int(w["publication_year"]) if pd.notna(w.get("publication_year")) else None,
                "cited_by_count": int(w["cited_by_count"]) if pd.notna(w.get("cited_by_count")) else 0,
                "doi": str(w["doi"]) if pd.notna(w.get("doi")) else None,
                "venue": str(w["source_title"]) if pd.notna(w.get("source_title")) else "Indexed Publication",
                "document_type": str(w["document_type"]) if pd.notna(w.get("document_type")) else "Article",
                "open_access": bool(w["open_access"]) if pd.notna(w.get("open_access")) else False,
            }
            for w in top_df.to_dict(orient="records")
        ]

        # Extract Scopus affiliations seen on author's recent papers
        aff_seen: Dict[str, Dict[str, Any]] = {}
        for e in wb["entries"][:25]:
            yr_str = str(e.get("prism:coverDate") or "")[:4]
            yr_int = int(yr_str) if yr_str.isdigit() else None
            for af in (e.get("affiliation") or []):
                aname = af.get("affilname")
                if not aname:
                    continue
                if aname not in aff_seen:
                    aff_seen[aname] = {
                        "institution_name": aname,
                        "country_code": af.get("affiliation-country"),
                        "years": [],
                    }
                if yr_int and yr_int not in aff_seen[aname]["years"]:
                    aff_seen[aname]["years"].append(yr_int)

        affiliations_history = sorted(
            [
                {
                    "institution_name": v["institution_name"],
                    "country_code": v["country_code"],
                    "years": sorted(v["years"]),
                }
                for v in aff_seen.values()
                if normalize_ascii(v["country_code"] or "") == "india"
            ],
            key=lambda x: len(x["years"]),
            reverse=True,
        )[:6]

        display_name = match_info.get("scopus_full_name") or cand["full_name"]
        researchers_list.append(
            {
                "id": f"scopus-{auid}",
                "slug": f"{slugify(display_name)}-{auid}",
                "openalex_id": None,
                "orcid": cand.get("orcid"),
                "scopus_author_id": auid,
                "scopus_affiliation_ids": match_info.get("scopus_affiliation_ids") or [],
                "full_name": display_name,
                "alternative_names": [cand["full_name"]] if cand["full_name"] != display_name else [],
                "institution_id": cand["institution_id"],
                "institution_name": cand["institution_name"],
                "institution_slug": f"{slugify(cand['institution_name'])}-{cand['institution_id'].replace('inst-', '')}",
                "institution_type": cand["institution_type"],
                "city": cand["city"],
                "state": cand["state"],
                "country": "India",
                "primary_domain": primary_domain,
                "primary_field": primary_field,
                "primary_subfield": primary_subfield,
                "scopus_subject_areas": [
                    {"name": nm, "count": cnt} for nm, cnt in raw_asjc_names.most_common(6)
                ],
                "topics": top_topics,
                "works_count": total_pubs,
                "retrieved_works_count": retrieved_pubs,
                "coverage_truncated": truncated,
                "cited_by_count": total_citations,
                "h_index": calc_h_index,
                "h_index_source": "Calculated from Scopus Search publication records",
                "i10_index": calc_i10,
                "two_yr_mean_citedness": None,  # Not available in Scopus
                "citations_per_publication": cpp,
                "recent_5yr_works": recent_works_5y,
                "recent_5yr_window": "2021-2025 (5 complete calendar years)",
                "recent_5yr_citations": None,  # Citation Overview API restricted (403)
                "recent_pubyear_citations": recent_pubyear_cites,
                "counts_by_year": counts_by_year,
                "affiliations_history": affiliations_history,
                "top_works": top_works,
                "data_source": "Scopus",
                "data_status": "prototype",
                "collection_date": collection_date,
                "last_updated": collection_iso,
                "verification_status": "verified",
                "is_verified": True,
            }
        )

    # ------------------------------------------------------------------
    # PHASE 7: Preliminary Scopus Ranking (v0.2-prototype-scopus)
    # ------------------------------------------------------------------
    print("[4/5] Computing Preliminary Scopus-Based Rankings (min cohort n >= 3)...")
    by_field: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for r in researchers_list:
        by_field[r["primary_field"]].append(r)

    rankable_researchers: List[Dict[str, Any]] = []
    for fname, grp in by_field.items():
        n_group = len(grp)
        if n_group < 3:
            for r in grp:
                r["preliminary_score"] = None
                r["field_rank"] = None
                r["field_total"] = n_group
                r["field_percentile"] = None
                r["field_rank_reliable"] = False
            continue

        h_pct = percentile_ranks([float(r["h_index"]) for r in grp])
        c_pct = percentile_ranks([math.log1p(float(r["cited_by_count"])) for r in grp])
        rec_pct = percentile_ranks([float(r["recent_5yr_works"]) for r in grp])
        cpp_pct = percentile_ranks(
            [min(float(r["citations_per_publication"] or 0.0), 250.0) for r in grp]
        )

        for i, r in enumerate(grp):
            score = (
                0.45 * h_pct[i]
                + 0.35 * c_pct[i]
                + 0.10 * rec_pct[i]
                + 0.10 * cpp_pct[i]
            )
            r["preliminary_score"] = round(score, 2)
            r["field_rank_reliable"] = True
            rankable_researchers.append(r)

        grp_sorted = sorted(
            grp,
            key=lambda x: (x["preliminary_score"], x["h_index"], x["cited_by_count"]),
            reverse=True,
        )
        for fk, r in enumerate(grp_sorted, start=1):
            r["field_rank"] = fk
            r["field_total"] = n_group
            r["field_percentile"] = round(((n_group - fk + 1) / n_group) * 100.0, 1)

    rankable_researchers.sort(
        key=lambda x: (x["preliminary_score"], x["h_index"], x["cited_by_count"]),
        reverse=True,
    )
    for rk, r in enumerate(rankable_researchers, start=1):
        r["overall_rank"] = rk

    for r in researchers_list:
        if r.get("preliminary_score") is None:
            r["overall_rank"] = None

    # 5-year publication momentum rank (2021-2025 output)
    mom_sorted = sorted(
        researchers_list,
        key=lambda x: (x["recent_5yr_works"], x["recent_pubyear_citations"]),
        reverse=True,
    )
    for mr, r in enumerate(mom_sorted, start=1):
        r["annual_momentum_rank"] = mr

    researchers_list.sort(
        key=lambda x: (
            0 if x["overall_rank"] is not None else 1,
            x["overall_rank"] if x["overall_rank"] is not None else 999999,
            -x["h_index"],
        )
    )

    # Institutions aggregation (strictly cohort-derived; no OpenAlex institutional stats)
    inst_groups: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for r in researchers_list:
        inst_groups[r["institution_id"]].append(r)

    institutions_out: List[Dict[str, Any]] = []
    for inst_id, members in inst_groups.items():
        m0 = members[0]
        fld_cnt = Counter(m["primary_field"] for m in members)
        cohort_cites = sum(m["cited_by_count"] for m in members)
        cohort_works = sum(m["works_count"] for m in members)
        scopus_af_ids = sorted(
            {aid for m in members for aid in (m.get("scopus_affiliation_ids") or [])}
        )
        institutions_out.append(
            {
                "id": inst_id,
                "slug": m0["institution_slug"],
                "openalex_id": None,
                "scopus_affiliation_id": scopus_af_ids[0] if scopus_af_ids else None,
                "ror_id": None,
                "name": m0["institution_name"],
                "aliases": [],
                "type": m0["institution_type"],
                "city": m0["city"],
                "state": m0["state"],
                "country_code": "IN",
                "latitude": None,
                "longitude": None,
                "works_count": None,  # Unavailable (Affiliation Retrieval 401)
                "cited_by_count": None,  # Unavailable (Affiliation Retrieval 401)
                "h_index": None,  # Unavailable (Affiliation Retrieval 401)
                "i10_index": None,
                "two_yr_mean_citedness": None,
                "homepage_url": None,
                "indexed_researchers_count": len(members),
                "cohort_citations_sum": cohort_cites,
                "cohort_works_sum": cohort_works,
                "top_fields": [f for f, _ in fld_cnt.most_common(4)],
                "data_source": "Scopus",
                "data_status": "prototype",
                "collection_date": collection_date,
                "last_updated": collection_iso,
            }
        )
    institutions_out.sort(
        key=lambda x: (x["indexed_researchers_count"], x["cohort_citations_sum"]),
        reverse=True,
    )

    # Fields aggregation
    fields_out: List[Dict[str, Any]] = []
    for fname, members in by_field.items():
        cnt = len(members)
        sf_cnt = Counter(m["primary_subfield"] for m in members)
        fields_out.append(
            {
                "slug": slugify(fname),
                "name": fname,
                "domain": members[0]["primary_domain"],
                "researcher_count": cnt,
                "total_citations": sum(m["cited_by_count"] for m in members),
                "total_works": sum(m["works_count"] for m in members),
                "avg_h_index": round(sum(m["h_index"] for m in members) / cnt, 1),
                "subfields": [
                    {"name": sf, "slug": slugify(sf), "count": sc}
                    for sf, sc in sf_cnt.most_common()
                ],
            }
        )
    fields_out.sort(key=lambda x: x["researcher_count"], reverse=True)

    states_count = len({r["state"] for r in researchers_list if r["state"] != "Unspecified"})

    snapshot_out = {
        "meta": {
            "platform_name": "India Research Excellence Index",
            "data_source": "Scopus",
            "data_status": "prototype",
            "source_license": "Elsevier Developer API Key (Internal Management Demonstration Only)",
            "scopus_status": "Active (Scopus Search STANDARD + Abstract META + Serial Title)",
            "methodology_version": "v0.2-prototype-scopus",
            "is_preliminary_prototype": True,
            "collection_date": collection_date,
            "last_updated": collection_iso,
            "counts": {
                "researchers": len(researchers_list),
                "institutions": len(institutions_out),
                "fields": len(fields_out),
                "states": states_count,
            },
            "capabilities": {
                "citation_overview_available": False,
                "affiliation_retrieval_available": False,
                "author_retrieval_metrics_available": False,
                "h_index_calculated_from_works": True,
                "recent_window": "2021-2025",
            },
        },
        "institutions": institutions_out,
        "fields": fields_out,
        "researchers": researchers_list,
    }

    SCOPUS_SNAPSHOT_PATH.write_text(
        json.dumps(snapshot_out, indent=2, ensure_ascii=False, allow_nan=False), encoding="utf-8"
    )

    # ------------------------------------------------------------------
    # PHASE 10: Data Quality & Coverage Report (Actual Counts Only)
    # ------------------------------------------------------------------
    print("[5/5] Writing Scopus data quality & coverage report...")
    matched_count = len(researchers_list)
    orcid_count = sum(1 for r in researchers_list if r.get("orcid"))
    aff_count = sum(1 for r in researchers_list if r.get("institution_name"))
    h_count = sum(1 for r in researchers_list if r.get("h_index") is not None)
    cite_count = sum(1 for r in researchers_list if r.get("cited_by_count") is not None)
    truncated_count = sum(1 for r in researchers_list if r.get("coverage_truncated"))
    small_cohort_count = sum(1 for r in researchers_list if not r.get("field_rank_reliable"))

    report_lines = [
        "# Scopus Data Quality & Coverage Report",
        "",
        f"- **Collection Date:** `{collection_date}` (`{collection_iso}`)",
        f"- **Methodology Version:** `v0.2-prototype-scopus`",
        f"- **API Calls Executed This Run:** `{provider.api_calls_made}`",
        f"- **Remaining Quota Snapshot:** `{json.dumps(provider.quota_info)}`",
        "",
        "## Coverage & Quality Metrics (Actual Pipeline Counts)",
        "",
        "| Indicator | Result |",
        "| :--- | ---: |",
        f"| Candidate researchers evaluated | {len(candidates)} |",
        f"| Researchers matched & deduplicated in Scopus | {matched_count} |",
        f"| Researchers not matched | {len(unmatched_records)} |",
        f"| Researchers requiring manual verification | {len(manual_review_records)} |",
        f"| Researchers with Scopus Author IDs (`@auid`) | {matched_count} |",
        f"| Researchers with ORCID | {orcid_count} |",
        f"| Researchers with affiliation data | {aff_count} |",
        f"| Researchers with calculated Scopus h-index | {h_count} |",
        f"| Researchers with Scopus citation totals | {cite_count} |",
        f"| Unique Scopus publications retrieved | {len(all_publications_seen)} |",
        f"| Duplicate publications skipped | {duplicate_pub_count} |",
        f"| Research fields mapped | {len(fields_out)} |",
        f"| Researchers with truncated bibliography (> {args.max_pages * 25} docs) | {truncated_count} |",
        f"| Researchers in small cohorts (n < 3, unranked) | {small_cohort_count} |",
        f"| API errors recorded | {len(provider.api_errors) + len(error_records)} |",
        "",
        "## Endpoint Availability & Limitations",
        "",
        "- **Accessible (`200 OK`)**: `Scopus Search (STANDARD, 25/page)`, `Abstract Retrieval (META)`, `Serial Title (ISSN)`.",
        "- **Unavailable (`401` / `403`)**: `Author Search`, `Author Retrieval (METRICS/ENHANCED/STANDARD/LIGHT)`, `Affiliation Search/Retrieval`, `Citation Overview`.",
        "- **Missing Metrics**: Annual citation time series (`counts_by_year[].cited_by_count`), 5-year citation velocity (`recent_5yr_citations`), OpenAlex `two_yr_mean_citedness`, and institutional career-wide Scopus totals are `null` and displayed as unavailable in the UI.",
        "- **h-index Provenance**: Calculated locally from complete Scopus publication `citedby-count` values (not retrieved from `Author Retrieval METRICS`).",
        f"- **Unmapped ASJC Abbreviations Observed**: `{dict(unmapped_asjc_seen)}`",
        "",
        "## Unmatched / Manual Review Candidates",
        "",
    ]

    for m in manual_review_records:
        report_lines.append(
            f"- **[MANUAL REVIEW]** {m['candidate']['full_name']} ({m['candidate']['institution_name']}): {m['match'].get('reason')}"
        )
    for u in unmatched_records[:30]:
        report_lines.append(
            f"- **[UNMATCHED]** {u['candidate']['full_name']} ({u['candidate']['institution_name']}): {u['match'].get('reason')}"
        )
    if len(unmatched_records) > 30:
        report_lines.append(f"- ...and {len(unmatched_records) - 30} additional unmatched candidates.")

    QUALITY_REPORT_PATH.write_text("\n".join(report_lines), encoding="utf-8")
    print(f"DONE! Snapshot: {SCOPUS_SNAPSHOT_PATH} ({matched_count} researchers)")
    print(f"Quality Report: {QUALITY_REPORT_PATH}")


if __name__ == "__main__":
    main()
