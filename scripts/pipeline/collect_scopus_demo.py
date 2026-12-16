"""Direct Scopus-only researcher discovery & demonstration dataset collector.

Discovers ~150-250 unique Indian-affiliated researchers directly via accessible
Scopus Search + Abstract Retrieval (META) + Serial Title endpoints WITHOUT using
OpenAlex to identify, select, match, or supplement any records.

Outputs (preserving prototype_snapshot.json and scopus_prototype_snapshot.json):
  - data/scopus_demo_snapshot.json
  - data/scopus_demo_report.md
  - data/scopus_demo_checkpoint.json
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import re
import sys
from typing import Any, Dict, List, Optional, Tuple
import unicodedata

from dotenv import load_dotenv
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
load_dotenv(ROOT / ".env.local")

from scripts.pipeline.providers.scopus_provider import ScopusProvider  # noqa: E402

DATA_DIR = ROOT / "data"
FIELD_MAPPING_PATH = DATA_DIR / "scopus_field_mapping.json"
JOURNAL_CACHE_PATH = DATA_DIR / "scopus_journal_cache.json"
CHECKPOINT_PATH = DATA_DIR / "scopus_demo_checkpoint.json"
DEMO_SNAPSHOT_PATH = DATA_DIR / "scopus_demo_snapshot.json"
DEMO_REPORT_PATH = DATA_DIR / "scopus_demo_report.md"

# Target ASJC discipline slices for broad disciplinary & institutional diversity
DISCOVERY_SUBJECTS = [
    "MEDI",
    "ENGI",
    "COMP",
    "MATE",
    "CHEM",
    "PHYS",
    "BIOC",
    "ENVI",
    "ENER",
    "AGRI",
    "PHAR",
    "MATH",
    "CENG",
    "EART",
    "IMMU",
    "NEUR",
    "BUSI",
    "SOCI",
    "ECON",
    "DECI",
    "NURS",
    "DENT",
    "PSYC",
    "ARTS",
]

# Geographic mapping from Scopus affiliation-city / institution clues to Indian States & UTs
CITY_TO_STATE: Dict[str, str] = {
    "new delhi": "Delhi",
    "delhi": "Delhi",
    "mumbai": "Maharashtra",
    "bombay": "Maharashtra",
    "pune": "Maharashtra",
    "nagpur": "Maharashtra",
    "aurangabad": "Maharashtra",
    "nashik": "Maharashtra",
    "kolhapur": "Maharashtra",
    "wardha": "Maharashtra",
    "navi mumbai": "Maharashtra",
    "thane": "Maharashtra",
    "bengaluru": "Karnataka",
    "bangalore": "Karnataka",
    "manipal": "Karnataka",
    "mysuru": "Karnataka",
    "mysore": "Karnataka",
    "mangalore": "Karnataka",
    "mangaluru": "Karnataka",
    "surathkal": "Karnataka",
    "dharwad": "Karnataka",
    "belagavi": "Karnataka",
    "belgaum": "Karnataka",
    "kalaburagi": "Karnataka",
    "chennai": "Tamil Nadu",
    "madras": "Tamil Nadu",
    "vellore": "Tamil Nadu",
    "coimbatore": "Tamil Nadu",
    "tiruchirappalli": "Tamil Nadu",
    "trichy": "Tamil Nadu",
    "madurai": "Tamil Nadu",
    "thanjavur": "Tamil Nadu",
    "salem": "Tamil Nadu",
    "kalpakkam": "Tamil Nadu",
    "karaikudi": "Tamil Nadu",
    "chithambaram": "Tamil Nadu",
    "annamalainagar": "Tamil Nadu",
    "hyderabad": "Telangana",
    "secunderabad": "Telangana",
    "warangal": "Telangana",
    "kolkata": "West Bengal",
    "calcutta": "West Bengal",
    "kharagpur": "West Bengal",
    "howrah": "West Bengal",
    "shibpur": "West Bengal",
    "durgapur": "West Bengal",
    "kalyani": "West Bengal",
    "santiniketan": "West Bengal",
    "burdwan": "West Bengal",
    "siliguri": "West Bengal",
    "ahmedabad": "Gujarat",
    "gandhinagar": "Gujarat",
    "vadodara": "Gujarat",
    "baroda": "Gujarat",
    "surat": "Gujarat",
    "rajkot": "Gujarat",
    "anand": "Gujarat",
    "bhavnagar": "Gujarat",
    "jamnagar": "Gujarat",
    "kanpur": "Uttar Pradesh",
    "lucknow": "Uttar Pradesh",
    "varanasi": "Uttar Pradesh",
    "aligarh": "Uttar Pradesh",
    "allahabad": "Uttar Pradesh",
    "prayagraj": "Uttar Pradesh",
    "noida": "Uttar Pradesh",
    "greater noida": "Uttar Pradesh",
    "agra": "Uttar Pradesh",
    "meerut": "Uttar Pradesh",
    "jhansi": "Uttar Pradesh",
    "gorakhpur": "Uttar Pradesh",
    "bareilly": "Uttar Pradesh",
    "roorkee": "Uttarakhand",
    "dehradun": "Uttarakhand",
    "rishikesh": "Uttarakhand",
    "nainital": "Uttarakhand",
    "pantnagar": "Uttarakhand",
    "chandigarh": "Chandigarh",
    "mohali": "Punjab",
    "patiala": "Punjab",
    "ludhiana": "Punjab",
    "amritsar": "Punjab",
    "jalandhar": "Punjab",
    "phagwara": "Punjab",
    "bathinda": "Punjab",
    "ropar": "Punjab",
    "rupnagar": "Punjab",
    "jaipur": "Rajasthan",
    "jodhpur": "Rajasthan",
    "pilani": "Rajasthan",
    "udaipur": "Rajasthan",
    "bikaner": "Rajasthan",
    "kota": "Rajasthan",
    "ajmer": "Rajasthan",
    "bhubaneswar": "Odisha",
    "rourkela": "Odisha",
    "cuttack": "Odisha",
    "sambalpur": "Odisha",
    "berhampur": "Odisha",
    "thiruvananthapuram": "Kerala",
    "trivandrum": "Kerala",
    "kochi": "Kerala",
    "cochin": "Kerala",
    "kozhikode": "Kerala",
    "calicut": "Kerala",
    "thrissur": "Kerala",
    "kottayam": "Kerala",
    "palakkad": "Kerala",
    "kollam": "Kerala",
    "guwahati": "Assam",
    "tezpur": "Assam",
    "silchar": "Assam",
    "jorhat": "Assam",
    "dibrugarh": "Assam",
    "bhopal": "Madhya Pradesh",
    "indore": "Madhya Pradesh",
    "gwalior": "Madhya Pradesh",
    "jabalpur": "Madhya Pradesh",
    "sagar": "Madhya Pradesh",
    "ujjain": "Madhya Pradesh",
    "patna": "Bihar",
    "gaya": "Bihar",
    "bhagalpur": "Bihar",
    "muzaffarpur": "Bihar",
    "dhanbad": "Jharkhand",
    "ranchi": "Jharkhand",
    "jamshedpur": "Jharkhand",
    "raipur": "Chhattisgarh",
    "bhilai": "Chhattisgarh",
    "bilaspur": "Chhattisgarh",
    "visakhapatnam": "Andhra Pradesh",
    "tirupati": "Andhra Pradesh",
    "vijayawada": "Andhra Pradesh",
    "guntur": "Andhra Pradesh",
    "kakinada": "Andhra Pradesh",
    "anantapur": "Andhra Pradesh",
    "gurugram": "Haryana",
    "gurgaon": "Haryana",
    "faridabad": "Haryana",
    "hisar": "Haryana",
    "rohtak": "Haryana",
    "kurukshetra": "Haryana",
    "karnal": "Haryana",
    "sonipat": "Haryana",
    "shimla": "Himachal Pradesh",
    "mandi": "Himachal Pradesh",
    "hamirpur": "Himachal Pradesh",
    "solan": "Himachal Pradesh",
    "palampur": "Himachal Pradesh",
    "srinagar": "Jammu & Kashmir",
    "jammu": "Jammu & Kashmir",
    "awantipora": "Jammu & Kashmir",
    "katra": "Jammu & Kashmir",
    "puducherry": "Puducherry",
    "pondicherry": "Puducherry",
    "shillong": "Meghalaya",
    "imphal": "Manipur",
    "agartala": "Tripura",
    "gangtok": "Sikkim",
    "aizawl": "Mizoram",
    "itanagar": "Arunachal Pradesh",
    "kohima": "Nagaland",
    "panaji": "Goa",
    "vasco da gama": "Goa",
    "sancoale": "Goa",
    "panchkula": "Haryana",
    "baddi": "Himachal Pradesh",
    "bhimavaram": "Andhra Pradesh",
    "nandyal": "Andhra Pradesh",
    "bidar": "Karnataka",
    "davangere": "Karnataka",
    "hassan": "Karnataka",
    "tumkur": "Karnataka",
    "darjeeling": "West Bengal",
    "jalpaiguri": "West Bengal",
    "birbhum": "West Bengal",
    "purba midnapore": "West Bengal",
    "devakottai": "Tamil Nadu",
    "erode": "Tamil Nadu",
    "kattankulathur": "Tamil Nadu",
    "palayamkottai": "Tamil Nadu",
    "tiruchengode": "Tamil Nadu",
    "dimapur": "Nagaland",
    "ghaziabad": "Uttar Pradesh",
    "mathura": "Uttar Pradesh",
    "muradnagar": "Uttar Pradesh",
    "hajipur": "Bihar",
    "rajgir": "Bihar",
    "kachandur": "Chhattisgarh",
    "kannur": "Kerala",
    "lonere": "Maharashtra",
    "longowal": "Punjab",
    "medchal": "Telangana",
    "sangareddy": "Telangana",
    "mhow": "Madhya Pradesh",
    "rajouri": "Jammu & Kashmir",
    "rangpo": "Sikkim",
    "vanasthali": "Rajasthan",
}

INSTITUTION_STATE_CLUES: List[Tuple[str, str]] = [
    ("iit delhi", "Delhi"),
    ("all india institute of medical sciences, new delhi", "Delhi"),
    ("jawaharlal nehru university", "Delhi"),
    ("university of delhi", "Delhi"),
    ("jamia millia islamia", "Delhi"),
    ("iit bombay", "Maharashtra"),
    ("indian institute of technology bombay", "Maharashtra"),
    ("tata institute of fundamental research", "Maharashtra"),
    ("indian institute of science", "Karnataka"),
    ("iit madras", "Tamil Nadu"),
    ("indian institute of technology madras", "Tamil Nadu"),
    ("anna university", "Tamil Nadu"),
    ("vellore institute of technology", "Tamil Nadu"),
    ("iit kharagpur", "West Bengal"),
    ("jadavpur university", "West Bengal"),
    ("university of calcutta", "West Bengal"),
    ("iit kanpur", "Uttar Pradesh"),
    ("banaras hindu university", "Uttar Pradesh"),
    ("aligarh muslim university", "Uttar Pradesh"),
    ("iit roorkee", "Uttarakhand"),
    ("iit guwahati", "Assam"),
    ("university of hyderabad", "Telangana"),
    ("iit hyderabad", "Telangana"),
    ("panjab university", "Chandigarh"),
    ("pgimer", "Chandigarh"),
    ("kerala", "Kerala"),
    ("gujarat", "Gujarat"),
    ("rajasthan", "Rajasthan"),
    ("punjab", "Punjab"),
    ("haryana", "Haryana"),
    ("odisha", "Odisha"),
    ("bihar", "Bihar"),
    ("jharkhand", "Jharkhand"),
    ("assam", "Assam"),
    ("kashmir", "Jammu & Kashmir"),
    ("goa", "Goa"),
]


def slugify(text: str) -> str:
    value = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode("ascii")
    value = re.sub(r"[^a-zA-Z0-9]+", "-", value.lower()).strip("-")
    return value or "item"


def normalize_ascii(text: str) -> str:
    value = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode("ascii")
    return re.sub(r"\s+", " ", value).strip().lower()


def infer_state(city: Optional[str], inst_name: str) -> str:
    if city:
        c_low = normalize_ascii(city)
        if c_low in CITY_TO_STATE:
            return CITY_TO_STATE[c_low]
        for token, st in CITY_TO_STATE.items():
            if token in c_low:
                return st
    inst_low = normalize_ascii(inst_name)
    for clue, st in INSTITUTION_STATE_CLUES:
        if clue in inst_low:
            return st
    return "Unspecified"


def classify_institution_type(name: str) -> str:
    low = normalize_ascii(name)
    if any(
        k in low
        for k in (
            "indian institute of technology",
            "national institute of technology",
            "indian institute of science",
            "iiser",
            "aiims",
            "all india institute of medical",
            "postgraduate institute of medical",
            "jipmer",
        )
    ):
        return "Institute of National Importance"
    if any(k in low for k in ("csir", "icmr", "icar", "drdo", "bhabha", "tata institute", "research centre", "research institute", "laboratory")):
        return "Research Institute / Laboratory"
    if any(k in low for k in ("medical college", "hospital", "dental", "health sciences")):
        return "Medical / Health Institution"
    if any(k in low for k in ("university", "institute of technology", "academy of higher education", "vidyapeeth")):
        return "University / Higher Education"
    return "Academic & Research Institution"


def calc_h_index(citations: List[int]) -> int:
    sorted_c = sorted([max(0, int(c)) for c in citations], reverse=True)
    h = 0
    for idx, c in enumerate(sorted_c, start=1):
        if c >= idx:
            h = idx
        else:
            break
    return h


def percentile_ranks(values: List[float]) -> List[float]:
    n = len(values)
    if n <= 1:
        return [100.0] * n
    order = sorted(range(n), key=lambda i: values[i])
    ranks = [0.0] * n
    i = 0
    while i < n:
        j = i
        while j + 1 < n and values[order[j + 1]] == values[order[i]]:
            j += 1
        avg_pos = (i + j) / 2.0
        pct = (avg_pos / (n - 1)) * 100.0
        for k in range(i, j + 1):
            ranks[order[k]] = pct
        i = j + 1
    return ranks


def resolve_primary_indian_affiliation(
    entries: List[Dict[str, Any]],
    fallback_affil_name: str,
    fallback_city: str,
    meta_afids: List[str],
    author_profile: Optional[Dict[str, Any]] = None,
) -> Tuple[str, str, float]:
    """Prioritize Author Retrieval affiliation-current over publication-level counts."""
    all_docs = len(entries)
    india_docs = 0
    solo_india_counts: Counter[Tuple[str, str]] = Counter()
    any_india_counts: Counter[Tuple[str, str]] = Counter()

    for e in entries:
        affs = e.get("affiliation") or []
        if not isinstance(affs, list):
            affs = [affs]
        ind_affs = [a for a in affs if normalize_ascii(a.get("affiliation-country") or "") == "india"]
        if ind_affs:
            india_docs += 1
            for a in ind_affs:
                nm = (a.get("affilname") or "").strip()
                ct = (a.get("affiliation-city") or "").strip()
                if nm:
                    any_india_counts[(nm, ct)] += 1
                    if len(affs) == 1:
                        solo_india_counts[(nm, ct)] += 1

    india_share = (india_docs / all_docs) if all_docs else 0.0

    # Priority 1: Explicit Author Retrieval affiliation-current
    if author_profile:
        pac = ((author_profile.get("author-profile") or {}).get("affiliation-current") or {}).get("affiliation")
        pac_list = pac if isinstance(pac, list) else ([pac] if isinstance(pac, dict) else [])
        parsed_curr = []
        for a in pac_list:
            ip = (a or {}).get("ip-doc") or {}
            p_nm = ip.get("parent-preferred-name")
            pr_nm = ip.get("preferred-name")
            nm = (
                (p_nm.get("$") if isinstance(p_nm, dict) else p_nm)
                or (pr_nm.get("$") if isinstance(pr_nm, dict) else pr_nm)
                or ip.get("afdispname")
                or ""
            ).strip()
            addr = ip.get("address") or {}
            ct = (addr.get("city") or "").strip()
            co = normalize_ascii(addr.get("country") or "")
            if nm:
                parsed_curr.append((nm, ct, co == "india" or (addr.get("@country") or "").lower() == "ind"))
        ind_curr = [x for x in parsed_curr if x[2]]
        chosen = ind_curr[0] if ind_curr else (parsed_curr[0] if parsed_curr else None)
        if chosen:
            return chosen[0], chosen[1] or "India", india_share

    # Fallback: publication-level Indian affiliation counts
    if solo_india_counts:
        (inst_nm, inst_ct), _ = solo_india_counts.most_common(1)[0]
    elif any_india_counts:
        if fallback_affil_name and any(nm == fallback_affil_name for nm, _ in any_india_counts):
            inst_nm = fallback_affil_name
            inst_ct = fallback_city
        else:
            (inst_nm, inst_ct), _ = any_india_counts.most_common(1)[0]
    else:
        inst_nm = fallback_affil_name or "Indian Affiliated Institution"
        inst_ct = fallback_city or ""

    return inst_nm, inst_ct or "India", india_share


def main() -> None:
    parser = argparse.ArgumentParser(description="Collect pure Scopus demo dataset (no OpenAlex)")
    parser.add_argument("--target", type=int, default=200, help="Target unique researchers (150-250)")
    parser.add_argument("--max-per-inst", type=int, default=5, help="Max researchers per institution")
    parser.add_argument("--max-per-subj", type=int, default=12, help="Max researchers per discovery ASJC")
    parser.add_argument("--max-pages", type=int, default=30, help="Max Scopus Search pages per author (25/page)")
    args = parser.parse_args()

    provider = ScopusProvider(delay_seconds=0.14)
    avail = provider.check_availability()
    if not avail.get("available"):
        raise SystemExit(f"Scopus API unavailable: {avail.get('reason')}")
    print(f"[1/5] {avail['reason']}")

    mapping_raw = json.loads(FIELD_MAPPING_PATH.read_text(encoding="utf-8"))
    asjc_map: Dict[str, Dict[str, str]] = mapping_raw["asjc_abbreviations"]

    journal_cache: Dict[str, Any] = (
        json.loads(JOURNAL_CACHE_PATH.read_text(encoding="utf-8"))
        if JOURNAL_CACHE_PATH.exists()
        else {}
    )
    checkpoint: Dict[str, Any] = (
        json.loads(CHECKPOINT_PATH.read_text(encoding="utf-8"))
        if CHECKPOINT_PATH.exists()
        else {"meta_by_eid": {}, "authors": {}, "works_by_auid": {}}
    )
    meta_by_eid: Dict[str, Any] = checkpoint.setdefault("meta_by_eid", {})
    authors_ckpt: Dict[str, Any] = checkpoint.setdefault("authors", {})
    works_by_auid: Dict[str, Any] = checkpoint.setdefault("works_by_auid", {})

    # ------------------------------------------------------------------
    # STEP 1: Direct Scopus Discovery across 24 ASJC disciplines
    # ------------------------------------------------------------------
    print(f"[2/5] Discovering Indian researchers across {len(DISCOVERY_SUBJECTS)} ASJC areas (target={args.target})...")
    inst_counts: Counter[str] = Counter(a["seed_institution"] for a in authors_ckpt.values())
    subj_counts: Counter[str] = Counter(a["seed_subject"] for a in authors_ckpt.values())

    def try_add_candidate(entry: Dict[str, Any], subj: str) -> bool:
        if len(authors_ckpt) >= args.target:
            return False
        eid = entry.get("eid")
        if not eid:
            return False

        # Prefer entries whose search affiliation list includes India cleanly
        affs = entry.get("affiliation") or []
        if not isinstance(affs, list):
            affs = [affs]
        india_affs = [a for a in affs if normalize_ascii(a.get("affiliation-country") or "") == "india"]
        if not india_affs:
            return False

        seed_inst = (india_affs[0].get("affilname") or "").strip()
        seed_city = (india_affs[0].get("affiliation-city") or "").strip()
        if not seed_inst or inst_counts[normalize_ascii(seed_inst)] >= args.max_per_inst:
            return False

        if eid in meta_by_eid:
            ab = meta_by_eid[eid]
        else:
            try:
                ab = provider.fetch_abstract_meta(eid)
                meta_by_eid[eid] = ab
            except Exception:
                return False

        core = (ab or {}).get("coredata") or {}
        dc_creator = core.get("dc:creator") or {}
        author_list = dc_creator.get("author") if isinstance(dc_creator, dict) else []
        if isinstance(author_list, dict):
            author_list = [author_list]
        if not author_list:
            return False

        first = author_list[0]
        auid = str(first.get("@auid") or "").strip()
        if not auid or auid in authors_ckpt:
            return False

        given = (first.get("ce:given-name") or "").strip()
        surname = (first.get("ce:surname") or "").strip()
        full_name = f"{given} {surname}".strip() or (first.get("ce:indexed-name") or "").strip()
        if not full_name:
            return False

        # Extract @afid(s) from Abstract META author[0]
        raw_af = first.get("affiliation") or []
        if isinstance(raw_af, dict):
            raw_af = [raw_af]
        afids = [str(a.get("@id")) for a in raw_af if isinstance(a, dict) and a.get("@id")]

        # Verify first author's affiliation country on Abstract META is predominantly India
        ab_affs = (ab or {}).get("affiliation") or []
        if isinstance(ab_affs, dict):
            ab_affs = [ab_affs]
        non_india_ab = [
            a for a in ab_affs if normalize_ascii(a.get("affiliation-country") or "") != "india"
        ]
        # Skip papers with non-India co-authors during discovery if single-country India is available,
        # OR only allow if Search returned exclusively Indian affiliations
        if non_india_ab and len(india_affs) < len(affs):
            return False

        authors_ckpt[auid] = {
            "scopus_author_id": auid,
            "full_name": full_name,
            "given_name": given,
            "surname": surname,
            "indexed_name": (first.get("ce:indexed-name") or "").strip(),
            "seed_subject": subj,
            "seed_eid": eid,
            "seed_institution": normalize_ascii(seed_inst),
            "seed_institution_name": seed_inst,
            "seed_city": seed_city,
            "meta_afids": afids,
        }
        inst_counts[normalize_ascii(seed_inst)] += 1
        subj_counts[subj] += 1
        return True

    # Two discovery passes for diversity of career stage & output levels:
    # Pass A: Active 2023-2025 Indian publications (varying citation/output profiles)
    # Pass B: Cited 2019-2025 Indian publications (high-impact anchor cohort)
    for round_idx, (query_tpl, sort_mode, per_subj_cap) in enumerate(
        [
            ("AFFILCOUNTRY(India) AND SUBJAREA({subj}) AND PUBYEAR = 2024", "-pubyear", 6),
            ("AFFILCOUNTRY(India) AND SUBJAREA({subj}) AND PUBYEAR > 2019", "-citedby-count", args.max_per_subj),
        ],
        start=1,
    ):
        for subj in DISCOVERY_SUBJECTS:
            if len(authors_ckpt) >= args.target:
                break
            if subj_counts[subj] >= per_subj_cap:
                continue
            q = query_tpl.format(subj=subj)
            for start_offset in (0, 25):
                if len(authors_ckpt) >= args.target or subj_counts[subj] >= per_subj_cap:
                    break
                try:
                    sr = provider.search_scopus(q, start=start_offset, count=25, sort=sort_mode)
                except Exception as exc:
                    print(f"  [WARN] Discovery search error {subj}: {exc}")
                    break
                entries = sr.get("entry") or []
                if not entries:
                    break
                # Prioritize single-country India papers first for cleanest @afid attribution
                ordered = sorted(
                    entries,
                    key=lambda e: (
                        0
                        if all(
                            normalize_ascii(a.get("affiliation-country") or "") == "india"
                            for a in (e.get("affiliation") or [])
                        )
                        else 1
                    ),
                )
                for e in ordered:
                    if len(authors_ckpt) >= args.target or subj_counts[subj] >= per_subj_cap:
                        break
                    try_add_candidate(e, subj)
        CHECKPOINT_PATH.write_text(json.dumps(checkpoint, indent=2, ensure_ascii=False), encoding="utf-8")
        print(f"  Discovery pass {round_idx} complete -> {len(authors_ckpt)} unique Scopus AU-IDs selected.")

    # ------------------------------------------------------------------
    # STEP 2: Retrieve Works & Verify Indian Affiliation + Serial ASJCs
    # ------------------------------------------------------------------
    print(f"[3/5] Retrieving Scopus bibliographies & ASJC classifications for {len(authors_ckpt)} authors...")
    auid_list = list(authors_ckpt.keys())
    for idx, auid in enumerate(auid_list, start=1):
        info = authors_ckpt[auid]
        if auid not in works_by_auid:
            try:
                works_bundle = provider.fetch_all_author_works(auid, max_pages=args.max_pages)
                works_by_auid[auid] = works_bundle
                print(
                    f"  ({idx}/{len(auid_list)}) [FETCHED] {info['full_name']} ({auid}) -> "
                    f"{works_bundle['retrieved_count']}/{works_bundle['total_results']} works"
                )
            except Exception as exc:
                print(f"  ({idx}/{len(auid_list)}) [ERROR] {info['full_name']} ({auid}): {exc}")
                continue

        # Ensure Serial Title ASJC lookup is cached for unique ISSNs
        issns_needed = set()
        for e in works_by_auid[auid].get("entries") or []:
            issn = (e.get("prism:issn") or e.get("prism:eIssn") or "").strip().replace("-", "")
            if issn and issn not in journal_cache:
                issns_needed.add(issn)
        for issn in list(issns_needed)[:15]:
            try:
                serial = provider.fetch_serial_by_issn(issn)
                if serial:
                    journal_cache[issn] = {
                        "title": serial.get("dc:title"),
                        "subject_areas": [
                            {
                                "code": str(s.get("@code") or ""),
                                "abbrev": str(s.get("@abbrev") or "").upper(),
                                "name": str(s.get("$") or ""),
                            }
                            for s in (serial.get("subject-area") or [])
                            if isinstance(s, dict)
                        ],
                    }
                else:
                    journal_cache[issn] = {"title": None, "subject_areas": []}
            except Exception:
                journal_cache[issn] = {"title": None, "subject_areas": []}

        if idx % 15 == 0:
            CHECKPOINT_PATH.write_text(json.dumps(checkpoint, indent=2, ensure_ascii=False), encoding="utf-8")
            JOURNAL_CACHE_PATH.write_text(json.dumps(journal_cache, indent=2, ensure_ascii=False), encoding="utf-8")

    CHECKPOINT_PATH.write_text(json.dumps(checkpoint, indent=2, ensure_ascii=False), encoding="utf-8")
    JOURNAL_CACHE_PATH.write_text(json.dumps(journal_cache, indent=2, ensure_ascii=False), encoding="utf-8")

    # ------------------------------------------------------------------
    # STEP 3: Pandas Aggregation, Metrics, Duplicate & Completeness Checks
    # ------------------------------------------------------------------
    print("[4/5] Processing Scopus metrics, ASJC subjects, and completeness checks...")
    now_dt = datetime.now(timezone.utc)
    collection_date = now_dt.strftime("%Y-%m-%d")
    collection_iso = now_dt.isoformat()

    researchers_list: List[Dict[str, Any]] = []
    excluded_non_india: List[Dict[str, Any]] = []
    unique_eids_seen: set[str] = set()
    duplicate_pub_skips = 0
    unmapped_asjc_observed: Counter[str] = Counter()

    for auid, info in authors_ckpt.items():
        wb = works_by_auid.get(auid)
        if not wb or not wb.get("entries"):
            continue

        entries = wb["entries"]
        total_results = int(wb.get("total_results") or len(entries))
        truncated = bool(wb.get("coverage_truncated"))

        # Deduplicate works within author by eid
        author_pub_rows: List[Dict[str, Any]] = []
        seen_author_eids: set[str] = set()
        for e in entries:
            eid = e.get("eid") or e.get("dc:identifier")
            if not eid:
                continue
            if eid in seen_author_eids:
                duplicate_pub_skips += 1
                continue
            seen_author_eids.add(eid)
            unique_eids_seen.add(eid)

            yr_str = str(e.get("prism:coverDate") or "")[:4]
            yr_int = int(yr_str) if yr_str.isdigit() else None
            cites = int(e.get("citedby-count") or 0)
            issn = (e.get("prism:issn") or e.get("prism:eIssn") or "").strip().replace("-", "")
            raw_doi = e.get("prism:doi")
            doi_url = f"https://doi.org/{raw_doi}" if raw_doi else None

            author_pub_rows.append(
                {
                    "scopus_eid": str(eid),
                    "doi": doi_url,
                    "title": str(e.get("dc:title") or "Untitled Publication"),
                    "publication_year": yr_int,
                    "source_title": str(e.get("prism:publicationName") or "Indexed Publication"),
                    "document_type": str(e.get("subtypeDescription") or e.get("prism:aggregationType") or "Article"),
                    "cited_by_count": cites,
                    "open_access": bool(e.get("openaccessFlag")),
                    "issn": issn,
                }
            )

        if not author_pub_rows:
            continue

        inst_name, inst_city, india_share = resolve_primary_indian_affiliation(
            entries,
            info.get("seed_institution_name") or "",
            info.get("seed_city") or "",
            info.get("meta_afids") or [],
        )
        # Ensure primarily Indian-affiliated scholars (filter out pure foreign visitors with <25% India papers)
        if india_share < 0.25:
            excluded_non_india.append(
                {"auid": auid, "name": info["full_name"], "india_share": round(india_share, 2)}
            )
            continue

        df = pd.DataFrame(author_pub_rows)
        retrieved_count = len(df)
        total_citations = int(df["cited_by_count"].sum())
        calc_h = calc_h_index(df["cited_by_count"].tolist())
        calc_i10 = int((df["cited_by_count"] >= 10).sum())
        cpp = round(total_citations / retrieved_count, 2) if retrieved_count > 0 else None

        # Strict 5 complete calendar years: 2021-2025
        recent_mask = df["publication_year"].isin([2021, 2022, 2023, 2024, 2025])
        recent_works_5y = int(recent_mask.sum())
        recent_pubyear_cites = int(df.loc[recent_mask, "cited_by_count"].sum())

        # Annual publication counts (citations per year unavailable -> None)
        yr_counts = (
            df.dropna(subset=["publication_year"])
            .assign(publication_year=lambda x: x["publication_year"].astype(int))
            .query("2016 <= publication_year <= 2026")
            .groupby("publication_year")
            .size()
            .to_dict()
        )
        counts_by_year = [
            {"year": yr, "works_count": int(yr_counts.get(yr, 0)), "cited_by_count": None}
            for yr in range(2016, 2027)
        ]

        # ASJC Subject Classification
        asjc_abbrevs: Counter[str] = Counter()
        subfield_names: Counter[Tuple[str, str]] = Counter()
        for issn in df["issn"].dropna():
            if not issn or issn not in journal_cache:
                continue
            for sa in journal_cache[issn].get("subject_areas") or []:
                ab = sa.get("abbrev") or ""
                nm = sa.get("name") or ""
                if ab:
                    asjc_abbrevs[ab] += 1
                    if nm and ab != "MULT":
                        subfield_names[(ab, nm)] += 1

        # Exclude MULT when domain-specific subjects exist
        non_mult = Counter({k: v for k, v in asjc_abbrevs.items() if k != "MULT"})
        effective_ab = non_mult if non_mult else asjc_abbrevs
        top_abbrev = effective_ab.most_common(1)[0][0] if effective_ab else info["seed_subject"]

        if top_abbrev in asjc_map:
            primary_field = asjc_map[top_abbrev]["target_field"]
            primary_domain = asjc_map[top_abbrev]["target_domain"]
        elif top_abbrev == "VETE":
            primary_field = "Veterinary"
            primary_domain = "Life Sciences"
        else:
            unmapped_asjc_observed[top_abbrev] += 1
            seed_ab = info["seed_subject"]
            primary_field = asjc_map.get(seed_ab, {}).get("target_field", "Multidisciplinary")
            primary_domain = asjc_map.get(seed_ab, {}).get("target_domain", "Physical Sciences")

        matching_sf = [(nm, cnt) for (ab, nm), cnt in subfield_names.items() if ab == top_abbrev]
        matching_sf.sort(key=lambda x: x[1], reverse=True)
        primary_subfield = matching_sf[0][0] if matching_sf else primary_field

        top_topics = [
            {
                "name": nm,
                "count": cnt,
                "field": asjc_map.get(ab, {}).get("target_field", primary_field),
                "subfield": nm,
            }
            for (ab, nm), cnt in subfield_names.most_common(5)
        ]

        # Top 6 cited Scopus publications (strictly sanitized for JSON)
        top_df = df.sort_values(by="cited_by_count", ascending=False).head(6)
        top_works = [
            {
                "openalex_id": None,
                "scopus_eid": str(w["scopus_eid"]) if pd.notna(w.get("scopus_eid")) else None,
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

        # Affiliations history (Indian affiliations observed on author's retrieved works)
        aff_seen: Dict[str, Dict[str, Any]] = {}
        for e in entries[:40]:
            yr_s = str(e.get("prism:coverDate") or "")[:4]
            yr_i = int(yr_s) if yr_s.isdigit() else None
            for af in (e.get("affiliation") or []):
                if not isinstance(af, dict):
                    continue
                if normalize_ascii(af.get("affiliation-country") or "") != "india":
                    continue
                aname = (af.get("affilname") or "").strip()
                if not aname:
                    continue
                rec = aff_seen.setdefault(
                    aname,
                    {"institution_name": aname, "country_code": "India", "years": set()},
                )
                if yr_i:
                    rec["years"].add(yr_i)

        affiliations_history = sorted(
            [
                {
                    "institution_name": v["institution_name"],
                    "country_code": "IN",
                    "years": sorted(v["years"]),
                }
                for v in aff_seen.values()
            ],
            key=lambda x: len(x["years"]),
            reverse=True,
        )[:6]

        state = infer_state(inst_city, inst_name)
        inst_type = classify_institution_type(inst_name)
        afids = info.get("meta_afids") or []
        inst_slug = slugify(inst_name)
        inst_id = f"scopus-afid-{afids[0]}" if afids else f"inst-{inst_slug}"

        missing_fields: List[str] = [
            "orcid (Author Retrieval 401)",
            "official_scopus_h_index (Author Retrieval METRICS 401)",
            "annual_citation_series (Citation Overview 403)",
        ]
        if not afids:
            missing_fields.append("scopus_affiliation_id")
        if state == "Unspecified":
            missing_fields.append("indian_state_unmapped")
        if truncated:
            missing_fields.append(f"full_bibliography_truncated_at_{retrieved_count}_of_{total_results}")

        researchers_list.append(
            {
                "id": f"scopus-{auid}",
                "slug": f"{slugify(info['full_name'])}-{auid}",
                "openalex_id": None,
                "orcid": None,
                "scopus_author_id": auid,
                "scopus_affiliation_ids": afids,
                "full_name": info["full_name"],
                "alternative_names": [info["indexed_name"]]
                if info.get("indexed_name") and info["indexed_name"] != info["full_name"]
                else [],
                "institution_id": inst_id,
                "institution_name": inst_name,
                "institution_slug": inst_slug,
                "institution_type": inst_type,
                "city": inst_city or "India",
                "state": state,
                "country": "India",
                "primary_domain": primary_domain,
                "primary_field": primary_field,
                "primary_subfield": primary_subfield,
                "scopus_subject_areas": [
                    {"name": asjc_map.get(ab, {}).get("target_field", ab), "count": cnt}
                    for ab, cnt in effective_ab.most_common(6)
                ],
                "topics": top_topics,
                "works_count": total_results,
                "retrieved_works_count": retrieved_count,
                "coverage_truncated": truncated,
                "cited_by_count": total_citations,
                "h_index": calc_h,
                "h_index_source": "Locally calculated from retrieved Scopus Search records (Author Retrieval METRICS 401)",
                "i10_index": calc_i10,
                "two_yr_mean_citedness": None,
                "citations_per_publication": cpp,
                "recent_5yr_works": recent_works_5y,
                "recent_5yr_window": "2021-2025 (5 complete calendar years)",
                "recent_5yr_citations": None,
                "recent_pubyear_citations": recent_pubyear_cites,
                "counts_by_year": counts_by_year,
                "affiliations_history": affiliations_history,
                "top_works": top_works,
                "data_source": "Scopus",
                "data_status": "demo_prototype",
                "collection_date": collection_date,
                "last_updated": collection_iso,
                "verification_status": "ambiguous" if truncated else "verified",
                "is_verified": not truncated,
                "data_completeness": {
                    "has_scopus_auid": True,
                    "has_orcid": False,
                    "has_affiliation_id": bool(afids),
                    "has_mapped_state": state != "Unspecified",
                    "has_complete_bibliography": not truncated,
                    "india_affiliation_share": round(india_share, 2),
                    "unavailable_or_restricted": missing_fields,
                },
            }
        )

    # Deduplicate institution IDs cleanly by normalized institution name
    inst_canonical: Dict[str, str] = {}
    for r in researchers_list:
        key = normalize_ascii(r["institution_name"])
        if key not in inst_canonical:
            inst_canonical[key] = r["institution_id"]
        else:
            r["institution_id"] = inst_canonical[key]
        r["institution_slug"] = slugify(r["institution_name"])

    # Detect potential duplicate/ambiguous researcher identities (same name + institution)
    name_inst_map: Dict[Tuple[str, str], List[Dict[str, Any]]] = defaultdict(list)
    for r in researchers_list:
        name_inst_map[(normalize_ascii(r["full_name"]), normalize_ascii(r["institution_name"]))].append(r)

    potential_duplicates = []
    for (nm, inst), grp in name_inst_map.items():
        if len(grp) > 1:
            potential_duplicates.append(
                {
                    "full_name": grp[0]["full_name"],
                    "institution_name": grp[0]["institution_name"],
                    "scopus_author_ids": [g["scopus_author_id"] for g in grp],
                }
            )

    # ------------------------------------------------------------------
    # STEP 4: Preliminary Scopus Ranking (v0.2-prototype-scopus)
    # ------------------------------------------------------------------
    by_field: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for r in researchers_list:
        by_field[r["primary_field"]].append(r)

    rankable: List[Dict[str, Any]] = []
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
            rankable.append(r)

        grp_sorted = sorted(
            grp,
            key=lambda x: (x["preliminary_score"], x["h_index"], x["cited_by_count"]),
            reverse=True,
        )
        for fk, r in enumerate(grp_sorted, start=1):
            r["field_rank"] = fk
            r["field_total"] = n_group
            r["field_percentile"] = round(((n_group - fk + 1) / n_group) * 100.0, 1)

    rankable.sort(
        key=lambda x: (x["preliminary_score"], x["h_index"], x["cited_by_count"]),
        reverse=True,
    )
    for rk, r in enumerate(rankable, start=1):
        r["overall_rank"] = rk
    for r in researchers_list:
        if r.get("preliminary_score") is None:
            r["overall_rank"] = None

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

    # Institutions aggregation (cohort sums only; career institutional metrics unavailable due to 401)
    inst_groups: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for r in researchers_list:
        inst_groups[r["institution_id"]].append(r)

    institutions_out: List[Dict[str, Any]] = []
    for inst_id, members in inst_groups.items():
        m0 = members[0]
        fld_cnt = Counter(m["primary_field"] for m in members)
        af_ids = sorted({aid for m in members for aid in (m.get("scopus_affiliation_ids") or [])})
        institutions_out.append(
            {
                "id": inst_id,
                "slug": m0["institution_slug"],
                "openalex_id": None,
                "scopus_affiliation_id": af_ids[0] if af_ids else None,
                "ror_id": None,
                "name": m0["institution_name"],
                "aliases": [],
                "type": m0["institution_type"],
                "city": m0["city"],
                "state": m0["state"],
                "country_code": "IN",
                "latitude": None,
                "longitude": None,
                "works_count": None,
                "cited_by_count": None,
                "h_index": None,
                "i10_index": None,
                "two_yr_mean_citedness": None,
                "homepage_url": None,
                "indexed_researchers_count": len(members),
                "cohort_citations_sum": sum(m["cited_by_count"] for m in members),
                "cohort_works_sum": sum(m["works_count"] for m in members),
                "top_fields": [f for f, _ in fld_cnt.most_common(4)],
                "data_source": "Scopus",
                "data_status": "demo_prototype",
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
                "avg_h_index": round(sum(m["h_index"] for m in members) / cnt, 1) if cnt else 0.0,
                "subfields": [{"name": sf, "slug": slugify(sf), "count": c} for sf, c in sf_cnt.most_common(8)],
                "ranking_reliable": cnt >= 3,
            }
        )
    fields_out.sort(key=lambda x: x["researcher_count"], reverse=True)

    states_represented = sorted({r["state"] for r in researchers_list if r["state"] != "Unspecified"})
    truncated_count = sum(1 for r in researchers_list if r["coverage_truncated"])
    under_15_count = sum(1 for r in researchers_list if r["works_count"] < 15)
    unmapped_state_count = sum(1 for r in researchers_list if r["state"] == "Unspecified")
    missing_afid_count = sum(1 for r in researchers_list if not r["scopus_affiliation_ids"])

    snapshot_out = {
        "meta": {
            "platform_name": "India Research Excellence Index",
            "data_source": "Scopus",
            "data_status": "demo_prototype",
            "source_license": "Elsevier Developer API Key (Direct Scopus Discovery — Internal Demo)",
            "scopus_status": "Direct Scopus Collection (Scopus Search STANDARD + Abstract META + Serial Title)",
            "methodology_version": "v0.2-prototype-scopus",
            "is_preliminary_prototype": True,
            "collection_date": collection_date,
            "last_updated": collection_iso,
            "counts": {
                "researchers": len(researchers_list),
                "institutions": len(institutions_out),
                "fields": len(fields_out),
                "states": len(states_represented),
                "unique_publications_retrieved": len(unique_eids_seen),
            },
            "capabilities": {
                "citation_overview_available": False,
                "affiliation_retrieval_available": False,
                "author_retrieval_metrics_available": False,
                "h_index_calculated_from_works": True,
                "recent_window": "2021-2025",
            },
            "quality_flags": {
                "potential_duplicate_profiles": potential_duplicates,
                "excluded_low_india_share": excluded_non_india,
                "truncated_bibliographies": truncated_count,
                "researchers_under_15_works": under_15_count,
                "unmapped_states": unmapped_state_count,
                "missing_affiliation_ids": missing_afid_count,
            },
        },
        "institutions": institutions_out,
        "fields": fields_out,
        "researchers": researchers_list,
    }

    DEMO_SNAPSHOT_PATH.write_text(
        json.dumps(snapshot_out, indent=2, ensure_ascii=False, allow_nan=False),
        encoding="utf-8",
    )

    # ------------------------------------------------------------------
    # STEP 5: Concise Demo Dataset Report
    # ------------------------------------------------------------------
    print("[5/5] Writing concise Scopus demo dataset report...")
    total_retrieved_rows = sum(r["retrieved_works_count"] for r in researchers_list)
    report_lines = [
        "# Scopus Direct Demonstration Dataset Report",
        "",
        f"- **Collection Date:** `{collection_date}` (`{collection_iso}`)",
        "- **Discovery Method:** Direct Scopus API discovery across Indian publications (`AFFILCOUNTRY(India) AND SUBJAREA(...)` — zero OpenAlex seeding or supplementation)",
        "- **Methodology Version:** `v0.2-prototype-scopus` (Preliminary Demonstration Ranking)",
        f"- **API Requests Made This Run:** `{provider.api_calls_made}`",
        f"- **Quota Snapshot:** `{json.dumps(provider.quota_info)}`",
        "",
        "## Dataset Summary",
        "",
        "| Indicator | Actual Count |",
        "| :--- | ---: |",
        f"| Unique Scopus researchers collected | {len(researchers_list)} |",
        f"| Unique Scopus publications retrieved (deduplicated EIDs) | {len(unique_eids_seen)} |",
        f"| Total author-publication rows processed | {total_retrieved_rows} |",
        f"| Institutions represented | {len(institutions_out)} |",
        f"| Research fields represented (ASJC-mapped) | {len(fields_out)} |",
        f"| Indian States / UTs mapped | {len(states_represented)} |",
        f"| Ranked researchers (cohorts n >= 3) | {len(rankable)} |",
        f"| Unranked researchers (small cohorts n < 3) | {len(researchers_list) - len(rankable)} |",
        f"| Researchers with < 15 publications | {under_15_count} |",
        f"| Researchers with truncated bibliography (> {args.max_pages * 25} docs) | {truncated_count} |",
        f"| Researchers with missing Scopus Affiliation ID | {missing_afid_count} |",
        f"| Researchers with unmapped Indian state | {unmapped_state_count} |",
        f"| Potential duplicate same-name/same-institution pairs | {len(potential_duplicates)} |",
        f"| Excluded borderline non-India candidates (<25% India share) | {len(excluded_non_india)} |",
        f"| Duplicate publication entries skipped | {duplicate_pub_skips} |",
        f"| API errors recorded | {len(provider.api_errors)} |",
        "",
        "## Field Distribution",
        "",
        "| Research Field | Researchers | Cohort Ranked? |",
        "| :--- | ---: | :---: |",
    ]
    for f in fields_out:
        report_lines.append(f"| {f['name']} | {f['researcher_count']} | {'Yes' if f['ranking_reliable'] else 'No (n < 3)'} |")

    report_lines.extend(
        [
            "",
            "## Top 15 Institutions by Cohort Count",
            "",
            "| Institution | State | Researchers | Cohort Works | Cohort Citations |",
            "| :--- | :--- | ---: | ---: | ---: |",
        ]
    )
    for inst in institutions_out[:15]:
        report_lines.append(
            f"| {inst['name']} | {inst['state']} | {inst['indexed_researchers_count']} | {inst['cohort_works_sum']} | {inst['cohort_citations_sum']} |"
        )

    report_lines.extend(
        [
            "",
            "## Endpoint Status & Unavailable Metrics",
            "",
            "- **Accessible (`200 OK`)**: `Scopus Search (/content/search/scopus, view=STANDARD)`, `Abstract Retrieval (/content/abstract/eid/{eid}, view=META)`, `Serial Title (/content/serial/title/issn/{issn})`.",
            "- **Restricted (`401` / `403`)**: `Author Search`, `Author Retrieval (METRICS/STANDARD/ENHANCED/LIGHT)`, `Affiliation Search/Retrieval`, `Abstract Retrieval (META_ABS/FULL)`, and `Citation Overview`.",
            "- **Metrics Unavailable / Restricted**: Author `ORCID` (`null`), official Elsevier-precomputed `h-index` (`Author Retrieval METRICS 401`; displayed values are clearly labelled as locally calculated from retrieved Scopus documents), annual citations time series (`counts_by_year[].cited_by_count: null`), 5-year citation velocity (`recent_5yr_citations: null`), and institution-wide Scopus totals.",
        ]
    )

    DEMO_REPORT_PATH.write_text("\n".join(report_lines), encoding="utf-8")
    print(f"DONE! Demo snapshot: {DEMO_SNAPSHOT_PATH} ({len(researchers_list)} researchers)")
    print(f"Report: {DEMO_REPORT_PATH}")


if __name__ == "__main__":
    main()
