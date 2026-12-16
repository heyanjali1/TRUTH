"""Verify dataset integrity and cross-verify researchers before and after affiliation sync."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ORIG_PATH = ROOT / "data" / "backups" / "scopus_demo_snapshot.original.json"
CURR_PATH = ROOT / "data" / "scopus_demo_snapshot.json"
CACHE_PATH = ROOT / "data" / "scopus_author_profiles_cache.json"
REPORT_PATH = ROOT / "data" / "scopus_affiliation_sync_report.json"


def main() -> None:
    orig = json.loads(ORIG_PATH.read_text(encoding="utf-8"))
    curr = json.loads(CURR_PATH.read_text(encoding="utf-8"))
    cache = json.loads(CACHE_PATH.read_text(encoding="utf-8"))["profiles"]

    orig_r = orig["researchers"]
    curr_r = curr["researchers"]
    assert len(orig_r) == len(curr_r) == 1488
    orig_auids = [r["scopus_author_id"] for r in orig_r]
    curr_auids = [r["scopus_author_id"] for r in curr_r]
    assert orig_auids == curr_auids
    assert len(set(curr_auids)) == 1488

    unchanged_fields = [
        "id", "slug", "scopus_author_id", "full_name", "alternative_names",
        "primary_domain", "primary_field", "primary_subfield",
        "works_count", "retrieved_works_count", "coverage_truncated",
        "cited_by_count", "h_index", "i10_index", "citations_per_publication",
        "recent_5yr_works", "recent_pubyear_citations", "counts_by_year",
        "preliminary_score", "overall_rank", "field_rank", "field_total",
        "field_percentile", "annual_momentum_rank",
    ]
    for o, c in zip(orig_r, curr_r):
        sid = o["scopus_author_id"]
        for f in unchanged_fields:
            assert o.get(f) == c.get(f), f"Mismatch on {sid} field {f}"
        assert len(o["top_works"]) == len(c["top_works"])
        for ow, cw in zip(o["top_works"], c["top_works"]):
            for wf in ["scopus_eid", "title", "publication_year", "cited_by_count", "doi", "venue"]:
                assert ow.get(wf) == cw.get(wf), f"Work mismatch on {sid}"

    assert orig["fields"] == curr["fields"]

    orig_inst_ids = {i["id"] for i in orig["institutions"]}
    curr_inst_by_id = {i["id"]: i for i in curr["institutions"]}
    assert orig_inst_ids.issubset(curr_inst_by_id.keys())

    total_indexed_sum = sum(i["indexed_researchers_count"] for i in curr["institutions"])
    assert total_indexed_sum == 1488
    for r in curr_r:
        sid = r["scopus_author_id"]
        inst = curr_inst_by_id.get(r["institution_id"])
        assert inst is not None, f"Missing institution for {sid}"
        assert inst["name"] == r["institution_name"], f"Name mismatch for {sid}"
        assert inst["slug"] == r["institution_slug"], f"Slug mismatch for {sid}"

    print("ALL INTEGRITY ASSERTIONS PASSED!")

    sync_rep = json.loads(REPORT_PATH.read_text(encoding="utf-8"))
    seen = {"57263801000"}
    sample_auids = ["57263801000"]
    for x in sync_rep["sample_corrections"]:
        a = x["scopus_author_id"]
        if a not in seen:
            seen.add(a)
            sample_auids.append(a)
        if len(sample_auids) >= 21:
            break
    sample_auids += ["57445628800", "57195773504", "57203587247", "57203972857"]
    curr_by_auid = {r["scopus_author_id"]: r for r in curr_r}
    orig_by_auid = {r["scopus_author_id"]: r for r in orig_r}

    print(f"\nCross-verification of {len(sample_auids)} researchers:")
    for idx, auid in enumerate(sample_auids, 1):
        o = orig_by_auid[auid]
        c = curr_by_auid[auid]
        p = cache[auid]
        pac = (p.get("profile_affiliation_current") or {}).get("affiliation")
        pac_list = pac if isinstance(pac, list) else ([pac] if isinstance(pac, dict) else [])
        raw_names = []
        for a in pac_list:
            ip = a.get("ip-doc") or {}
            pn = ip.get("parent-preferred-name")
            pr = ip.get("preferred-name")
            nm = (
                (pn.get("$") if isinstance(pn, dict) else pn)
                or (pr.get("$") if isinstance(pr, dict) else pr)
                or ip.get("afdispname")
                or "(empty external)"
            )
            raw_names.append(nm)
        print(
            f"{idx:2d}. {c['full_name']} ({auid}) | "
            f"before: {o['institution_name']} -> after: {c['institution_name']} "
            f"[{c['affiliation_verification_status']}] | scopus_raw: {raw_names}"
        )


if __name__ == "__main__":
    main()
