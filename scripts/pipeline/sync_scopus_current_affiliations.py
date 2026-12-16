"""Synchronise current institutional affiliations in data/scopus_demo_snapshot.json
from live Scopus Author Retrieval (ENHANCED) profiles while strictly preserving
all 1,488 researchers, all Scopus Author IDs, all 685 original institutions,
all publication records, citation metrics, and ranking scores.

Reads:
  - data/backups/scopus_demo_snapshot.original.json (immutable baseline)
  - data/scopus_author_profiles_cache.json (from fetch_scopus_author_affiliations.py)
  - data/scopus_demo_checkpoint.json (for publication_affiliations & year spans)

Writes:
  - data/scopus_demo_snapshot.json
  - data/scopus_affiliation_sync_report.json
"""

from __future__ import annotations

import json
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


ROOT = Path(__file__).resolve().parents[2]
BACKUP_SNAPSHOT_PATH = ROOT / "data" / "backups" / "scopus_demo_snapshot.original.json"
SNAPSHOT_PATH = ROOT / "data" / "scopus_demo_snapshot.json"
PROFILE_CACHE_PATH = ROOT / "data" / "scopus_author_profiles_cache.json"
CHECKPOINT_PATH = ROOT / "data" / "scopus_demo_checkpoint.json"
SYNC_REPORT_PATH = ROOT / "data" / "scopus_affiliation_sync_report.json"

INDIAN_STATE_CODES: Dict[str, str] = {
    "AN": "Andaman & Nicobar Islands",
    "AP": "Andhra Pradesh",
    "AR": "Arunachal Pradesh",
    "AS": "Assam",
    "BR": "Bihar",
    "CH": "Chandigarh",
    "CG": "Chhattisgarh",
    "CT": "Chhattisgarh",
    "DD": "Dadra & Nagar Haveli and Daman & Diu",
    "DN": "Dadra & Nagar Haveli and Daman & Diu",
    "DL": "Delhi",
    "GA": "Goa",
    "GJ": "Gujarat",
    "HR": "Haryana",
    "HP": "Himachal Pradesh",
    "JK": "Jammu & Kashmir",
    "JH": "Jharkhand",
    "KA": "Karnataka",
    "KL": "Kerala",
    "LA": "Ladakh",
    "LD": "Lakshadweep",
    "MP": "Madhya Pradesh",
    "MH": "Maharashtra",
    "MN": "Manipur",
    "ML": "Meghalaya",
    "MZ": "Mizoram",
    "NL": "Nagaland",
    "OD": "Odisha",
    "OR": "Odisha",
    "PY": "Puducherry",
    "PB": "Punjab",
    "RJ": "Rajasthan",
    "SK": "Sikkim",
    "TN": "Tamil Nadu",
    "TG": "Telangana",
    "TS": "Telangana",
    "TR": "Tripura",
    "UP": "Uttar Pradesh",
    "UA": "Uttarakhand",
    "UK": "Uttarakhand",
    "UT": "Uttarakhand",
    "WB": "West Bengal",
}

COUNTRY_3_TO_2: Dict[str, str] = {
    "ind": "IN",
    "usa": "US",
    "gbr": "GB",
    "are": "AE",
    "sau": "SA",
    "chn": "CN",
    "deu": "DE",
    "aus": "AU",
    "kor": "KR",
    "fra": "FR",
    "can": "CA",
    "jpn": "JP",
    "twn": "TW",
    "pol": "PL",
    "tha": "TH",
    "chl": "CL",
    "irl": "IE",
    "cze": "CZ",
    "ita": "IT",
    "sgp": "SG",
    "esp": "ES",
    "mys": "MY",
    "nld": "NL",
    "che": "CH",
    "swe": "SE",
    "nor": "NO",
    "dnk": "DK",
    "fin": "FI",
    "bel": "BE",
    "aut": "AT",
    "prt": "PT",
    "nzl": "NZ",
    "zaf": "ZA",
    "bra": "BR",
    "mex": "MX",
    "rus": "RU",
    "isr": "IL",
    "qat": "QA",
    "omn": "OM",
    "kwt": "KW",
    "bhr": "BH",
    "idn": "ID",
    "vnm": "VN",
    "phl": "PH",
    "bgd": "BD",
    "npl": "NP",
    "lka": "LK",
    "lux": "LU",
    "kaz": "KZ",
    "hrv": "HR",
    "egy": "EG",
    "tur": "TR",
    "eth": "ET",
    "nga": "NG",
    "ken": "KE",
    "irq": "IQ",
    "jor": "JO",
    "lbn": "LB",
    "hun": "HU",
    "grc": "GR",
    "rou": "RO",
    "svk": "SK",
    "svn": "SI",
    "est": "EE",
    "ltu": "LT",
    "lva": "LV",
    "ukr": "UA",
    "hk": "HK",
    "hkg": "HK",
    "mac": "MO",
    "pak": "PK",
}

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
    "lonere": "Maharashtra",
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
    "bidar": "Karnataka",
    "davangere": "Karnataka",
    "hassan": "Karnataka",
    "tumkur": "Karnataka",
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
    "devakottai": "Tamil Nadu",
    "erode": "Tamil Nadu",
    "kattankulathur": "Tamil Nadu",
    "palayamkottai": "Tamil Nadu",
    "tiruchengode": "Tamil Nadu",
    "hyderabad": "Telangana",
    "secunderabad": "Telangana",
    "warangal": "Telangana",
    "medchal": "Telangana",
    "sangareddy": "Telangana",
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
    "darjeeling": "West Bengal",
    "jalpaiguri": "West Bengal",
    "birbhum": "West Bengal",
    "purba midnapore": "West Bengal",
    "barasat": "West Bengal",
    "nadia": "West Bengal",
    "badaun": "Uttar Pradesh",
    "changanassery": "Kerala",
    "bagalkot": "Karnataka",
    "garhwal": "Uttarakhand",
    "rudrapur": "Uttarakhand",
    "polsara": "Odisha",
    "burla": "Odisha",
    "ambi": "Maharashtra",
    "bihar": "Bihar",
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
    "ghaziabad": "Uttar Pradesh",
    "mathura": "Uttar Pradesh",
    "muradnagar": "Uttar Pradesh",
    "mau": "Uttar Pradesh",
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
    "longowal": "Punjab",
    "jaipur": "Rajasthan",
    "jodhpur": "Rajasthan",
    "pilani": "Rajasthan",
    "udaipur": "Rajasthan",
    "bikaner": "Rajasthan",
    "kota": "Rajasthan",
    "ajmer": "Rajasthan",
    "vanasthali": "Rajasthan",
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
    "kannur": "Kerala",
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
    "mhow": "Madhya Pradesh",
    "patna": "Bihar",
    "gaya": "Bihar",
    "bhagalpur": "Bihar",
    "muzaffarpur": "Bihar",
    "hajipur": "Bihar",
    "rajgir": "Bihar",
    "dhanbad": "Jharkhand",
    "ranchi": "Jharkhand",
    "jamshedpur": "Jharkhand",
    "raipur": "Chhattisgarh",
    "bhilai": "Chhattisgarh",
    "bilaspur": "Chhattisgarh",
    "kachandur": "Chhattisgarh",
    "visakhapatnam": "Andhra Pradesh",
    "tirupati": "Andhra Pradesh",
    "vijayawada": "Andhra Pradesh",
    "guntur": "Andhra Pradesh",
    "kakinada": "Andhra Pradesh",
    "anantapur": "Andhra Pradesh",
    "bhimavaram": "Andhra Pradesh",
    "nandyal": "Andhra Pradesh",
    "madanapalle": "Andhra Pradesh",
    "cuddapah": "Andhra Pradesh",
    "kadapa": "Andhra Pradesh",
    "gurugram": "Haryana",
    "gurgaon": "Haryana",
    "faridabad": "Haryana",
    "hisar": "Haryana",
    "rohtak": "Haryana",
    "kurukshetra": "Haryana",
    "karnal": "Haryana",
    "sonipat": "Haryana",
    "panchkula": "Haryana",
    "shimla": "Himachal Pradesh",
    "mandi": "Himachal Pradesh",
    "hamirpur": "Himachal Pradesh",
    "solan": "Himachal Pradesh",
    "palampur": "Himachal Pradesh",
    "baddi": "Himachal Pradesh",
    "sunni": "Himachal Pradesh",
    "srinagar": "Jammu & Kashmir",
    "jammu": "Jammu & Kashmir",
    "awantipora": "Jammu & Kashmir",
    "katra": "Jammu & Kashmir",
    "rajouri": "Jammu & Kashmir",
    "ramban": "Jammu & Kashmir",
    "puducherry": "Puducherry",
    "pondicherry": "Puducherry",
    "shillong": "Meghalaya",
    "imphal": "Manipur",
    "agartala": "Tripura",
    "gangtok": "Sikkim",
    "rangpo": "Sikkim",
    "aizawl": "Mizoram",
    "itanagar": "Arunachal Pradesh",
    "kohima": "Nagaland",
    "dimapur": "Nagaland",
    "panaji": "Goa",
    "vasco da gama": "Goa",
    "sancoale": "Goa",
    "leh": "Ladakh",
}


def slugify(text: str) -> str:
    value = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode("ascii")
    value = re.sub(r"[^a-zA-Z0-9]+", "-", value.lower()).strip("-")
    return value or "item"


def norm_key(text: str) -> str:
    value = unicodedata.normalize("NFKD", str(text or "")).encode("ascii", "ignore").decode("ascii")
    value = value.replace("\u2013", "-").replace("\u2014", "-")
    return re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()


def classify_institution_type(name: str) -> str:
    low = norm_key(name)
    if any(
        k in low
        for k in (
            "indian institute of technology",
            "national institute of technology",
            "indian institute of science",
            "indian institute of management",
            "iiser",
            "aiims",
            "all india institute of medical",
            "postgraduate institute of medical",
            "jipmer",
        )
    ):
        return "Institute of National Importance"
    if any(
        k in low
        for k in (
            "csir",
            "icmr",
            "icar",
            "drdo",
            "bhabha",
            "tata institute",
            "research centre",
            "research center",
            "research institute",
            "laboratory",
        )
    ):
        return "Research Institute / Laboratory"
    if any(k in low for k in ("medical college", "hospital", "dental", "health sciences")):
        return "Medical / Health Institution"
    if any(k in low for k in ("university", "institute of technology", "academy of higher education", "vidyapeeth")):
        return "University / Higher Education"
    return "Academic & Research Institution"


def resolve_state(raw_state: str, city: str, inst_name: str, country: str, country_code_raw: str) -> str:
    is_india = norm_key(country) == "india" or country_code_raw.lower() == "ind"
    if not is_india:
        return country or raw_state or "International"

    st_clean = (raw_state or "").strip()
    if st_clean.upper() in INDIAN_STATE_CODES:
        return INDIAN_STATE_CODES[st_clean.upper()]

    # Check if raw_state contains a full Indian state name or city clue
    st_low = norm_key(st_clean)
    for canonical in set(INDIAN_STATE_CODES.values()):
        if norm_key(canonical) in st_low and st_low:
            return canonical
    if st_low in CITY_TO_STATE:
        return CITY_TO_STATE[st_low]

    c_low = norm_key(city)
    if c_low in CITY_TO_STATE:
        return CITY_TO_STATE[c_low]
    for token, st in CITY_TO_STATE.items():
        if token in c_low and c_low:
            return st

    inst_low = norm_key(inst_name)
    for token, st in CITY_TO_STATE.items():
        if f" {token}" in f" {inst_low}" or inst_low.endswith(token):
            return st
    for canonical in set(INDIAN_STATE_CODES.values()):
        if norm_key(canonical) in inst_low:
            return canonical

    return "Unspecified"


def parse_scopus_aff_entry(aff: Any) -> Optional[Dict[str, Any]]:
    if not isinstance(aff, dict):
        return None
    ip = aff.get("ip-doc") or {}
    parent_id = str(aff.get("@parent") or "").strip()
    afid = str(aff.get("@affiliation-id") or ip.get("@id") or "").strip()

    p_name_obj = ip.get("parent-preferred-name")
    pref_obj = ip.get("preferred-name")
    p_name = p_name_obj.get("$") if isinstance(p_name_obj, dict) else (p_name_obj if isinstance(p_name_obj, str) else None)
    pref_name = pref_obj.get("$") if isinstance(pref_obj, dict) else (pref_obj if isinstance(pref_obj, str) else None)
    disp_name = ip.get("afdispname")

    inst_name = (p_name or pref_name or disp_name or "").strip()
    if not inst_name:
        return None

    dept_name = pref_name.strip() if (p_name and pref_name and norm_key(p_name) != norm_key(pref_name)) else None
    addr = ip.get("address") or {}
    city = (addr.get("city") or "").strip()
    raw_state = (addr.get("state") or "").strip()
    country = (addr.get("country") or "").strip() or "India"
    cc_raw = (addr.get("@country") or "").strip().lower()
    country_code = COUNTRY_3_TO_2.get(cc_raw, cc_raw[:2].upper() if cc_raw else "IN")
    org_url = (ip.get("org-URL") or "").strip() or None
    canonical_afid = parent_id or afid

    state = resolve_state(raw_state, city, inst_name, country, cc_raw)
    return {
        "affiliation_id": canonical_afid or None,
        "department_affiliation_id": afid if parent_id else None,
        "institution_name": inst_name,
        "department_name": dept_name,
        "display_name": disp_name,
        "city": city or state,
        "state": state,
        "country": country,
        "country_code": country_code,
        "org_url": org_url,
    }


def format_period(years: List[int]) -> Optional[str]:
    if not years:
        return None
    if len(years) == 1:
        return str(years[0])
    return f"{years[0]}–{years[-1]}"


def extract_works_affiliation_index(entries: List[Dict[str, Any]]) -> Tuple[Dict[str, List[int]], List[Dict[str, Any]]]:
    years_by_inst: Dict[str, set[int]] = defaultdict(set)
    pub_affs: List[Dict[str, Any]] = []
    seen_eids: set[str] = set()

    for e in entries:
        eid = str(e.get("eid") or e.get("dc:identifier") or "").strip()
        if not eid or eid in seen_eids:
            continue
        seen_eids.add(eid)

        cover_date = str(e.get("prism:coverDate") or "").strip()
        yr_str = cover_date[:4]
        yr_int = int(yr_str) if yr_str.isdigit() else None

        raw_affs = e.get("affiliation") or []
        if isinstance(raw_affs, dict):
            raw_affs = [raw_affs]

        parsed_pub_affs: List[Dict[str, Any]] = []
        for a in raw_affs:
            if not isinstance(a, dict):
                continue
            nm = (a.get("affilname") or "").strip()
            ct = (a.get("affiliation-city") or "").strip() or None
            co = (a.get("affiliation-country") or "").strip() or None
            afid = str(a.get("afid") or "").strip() or None
            if nm:
                parsed_pub_affs.append(
                    {
                        "affiliation_id": afid,
                        "institution_name": nm,
                        "city": ct,
                        "country": co,
                    }
                )
                if yr_int is not None:
                    years_by_inst[norm_key(nm)].add(yr_int)

        pub_affs.append(
            {
                "scopus_eid": eid,
                "title": str(e.get("dc:title") or "Untitled Publication"),
                "publication_year": yr_int,
                "cover_date": cover_date or None,
                "affiliations": parsed_pub_affs,
            }
        )

    pub_affs.sort(key=lambda x: (x["publication_year"] or 0, x["scopus_eid"]), reverse=True)
    years_sorted = {k: sorted(v) for k, v in years_by_inst.items()}
    return years_sorted, pub_affs


def main() -> None:
    if not BACKUP_SNAPSHOT_PATH.exists():
        raise SystemExit(f"Missing immutable backup at {BACKUP_SNAPSHOT_PATH}")
    if not PROFILE_CACHE_PATH.exists():
        raise SystemExit(f"Missing Scopus author profile cache at {PROFILE_CACHE_PATH}")

    snap = json.loads(BACKUP_SNAPSHOT_PATH.read_text(encoding="utf-8"))
    profiles = json.loads(PROFILE_CACHE_PATH.read_text(encoding="utf-8")).get("profiles", {})
    works_by_auid = json.loads(CHECKPOINT_PATH.read_text(encoding="utf-8")).get("works_by_auid", {})

    orig_researchers = snap["researchers"]
    orig_institutions = snap["institutions"]

    # Preserve ALL 685 original institutions keyed by their original ID & normalized name
    institutions_by_id: Dict[str, Dict[str, Any]] = {}
    inst_by_norm_name: Dict[str, Dict[str, Any]] = {}
    used_slugs: set[str] = set()

    for inst in orig_institutions:
        inst_copy = dict(inst)
        inst_copy.setdefault("country", "India" if inst_copy.get("country_code", "IN") == "IN" else inst_copy.get("country_code"))
        institutions_by_id[inst_copy["id"]] = inst_copy
        inst_by_norm_name[norm_key(inst_copy["name"])] = inst_copy
        used_slugs.add(inst_copy["slug"])

    def get_or_create_institution(
        name: str,
        afid: Optional[str],
        city: str,
        state: str,
        country: str,
        country_code: str,
        org_url: Optional[str],
    ) -> Dict[str, Any]:
        nk = norm_key(name)
        existing = inst_by_norm_name.get(nk)
        if existing is not None:
            # Update scopus_affiliation_id if verified and non-colliding
            if afid and not existing.get("_afid_verified"):
                existing["scopus_affiliation_id"] = afid
                existing["_afid_verified"] = True
            if org_url and not existing.get("homepage_url"):
                existing["homepage_url"] = org_url
            if city and (not existing.get("city") or existing.get("city") == "India"):
                existing["city"] = city
            if state and state != "Unspecified":
                existing["state"] = state
            existing["country_code"] = country_code
            existing["country"] = country
            return existing

        # Create a new institution entry (for verified current affiliations not in the 685)
        base_slug = slugify(name)
        slug = base_slug
        suffix = 2
        while slug in used_slugs:
            slug = f"{base_slug}-{afid or suffix}"
            suffix += 1
        used_slugs.add(slug)

        candidate_id = f"scopus-afid-{afid}" if afid else f"inst-{slug}"
        if candidate_id in institutions_by_id:
            candidate_id = f"scopus-afid-{afid}-{slug}" if afid else f"inst-{slug}-{len(institutions_by_id) + 1}"

        now_iso = datetime.now(timezone.utc).isoformat()
        new_inst: Dict[str, Any] = {
            "id": candidate_id,
            "slug": slug,
            "openalex_id": None,
            "scopus_affiliation_id": afid,
            "ror_id": None,
            "name": name,
            "aliases": [],
            "type": classify_institution_type(name),
            "city": city or state or country,
            "state": state or country,
            "country_code": country_code,
            "country": country,
            "latitude": None,
            "longitude": None,
            "works_count": None,
            "cited_by_count": None,
            "h_index": None,
            "i10_index": None,
            "two_yr_mean_citedness": None,
            "homepage_url": org_url,
            "indexed_researchers_count": 0,
            "cohort_citations_sum": 0,
            "cohort_works_sum": 0,
            "top_fields": [],
            "data_source": "Scopus",
            "data_status": "demo_prototype",
            "collection_date": snap["meta"].get("collection_date"),
            "last_updated": snap["meta"].get("last_updated", now_iso),
            "added_via_affiliation_sync": True,
            "_afid_verified": True,
        }
        institutions_by_id[candidate_id] = new_inst
        inst_by_norm_name[nk] = new_inst
        return new_inst

    corrected_name_count = 0
    corrected_id_count = 0
    verified_count = 0
    unverified_count = 0
    moved_examples: List[Dict[str, Any]] = []

    updated_researchers: List[Dict[str, Any]] = []
    for r in orig_researchers:
        rec = dict(r)
        auid = str(rec["scopus_author_id"])
        prof = profiles.get(auid, {})
        entries = (works_by_auid.get(auid) or {}).get("entries") or []
        years_by_inst, pub_affs = extract_works_affiliation_index(entries)

        # Map publication affiliations onto top_works
        pub_aff_map = {p["scopus_eid"]: p["affiliations"] for p in pub_affs}
        new_top_works = []
        for w in rec.get("top_works") or []:
            w_copy = dict(w)
            eid = w_copy.get("scopus_eid")
            if eid and eid in pub_aff_map:
                w_copy["affiliations"] = pub_aff_map[eid]
            new_top_works.append(w_copy)
        rec["top_works"] = new_top_works
        rec["publication_affiliations"] = pub_affs

        # Parse current affiliations from Author Retrieval
        pac = (prof.get("profile_affiliation_current") or {}).get("affiliation")
        curr_raw_list = pac if isinstance(pac, list) else ([pac] if isinstance(pac, dict) else [])
        parsed_curr = [p for p in (parse_scopus_aff_entry(a) for a in curr_raw_list) if p]

        # Parse historical affiliations from Author Retrieval
        pah = (prof.get("profile_affiliation_history") or {}).get("affiliation")
        hist_raw_list = pah if isinstance(pah, list) else ([pah] if isinstance(pah, dict) else [])
        parsed_hist = [p for p in (parse_scopus_aff_entry(a) for a in hist_raw_list) if p]

        if parsed_curr:
            verified_count += 1
            # Prefer Indian current affiliation if author holds concurrent Indian + foreign affiliations
            indian_curr = [p for p in parsed_curr if p["country_code"] == "IN" or norm_key(p["country"]) == "india"]
            chosen = indian_curr[0] if indian_curr else parsed_curr[0]

            curr_years = years_by_inst.get(norm_key(chosen["institution_name"]), [])
            current_aff_obj = {
                "affiliation_id": chosen["affiliation_id"],
                "department_affiliation_id": chosen["department_affiliation_id"],
                "institution_name": chosen["institution_name"],
                "department_name": chosen["department_name"],
                "city": chosen["city"],
                "state": chosen["state"],
                "country": chosen["country"],
                "country_code": chosen["country_code"],
                "years": curr_years,
                "period": format_period(curr_years),
                "source": "scopus_author_retrieval_affiliation_current",
                "verification_status": "verified",
                "org_url": chosen["org_url"],
            }

            target_inst = get_or_create_institution(
                name=chosen["institution_name"],
                afid=chosen["affiliation_id"],
                city=chosen["city"],
                state=chosen["state"],
                country=chosen["country"],
                country_code=chosen["country_code"],
                org_url=chosen["org_url"],
            )

            old_name = rec["institution_name"]
            old_id = rec["institution_id"]
            if norm_key(old_name) != norm_key(target_inst["name"]):
                corrected_name_count += 1
                if len(moved_examples) < 30:
                    moved_examples.append(
                        {
                            "scopus_author_id": auid,
                            "full_name": rec["full_name"],
                            "previous_snapshot_institution": old_name,
                            "corrected_current_institution": target_inst["name"],
                            "city": chosen["city"],
                            "country": chosen["country"],
                        }
                    )
            if old_id != target_inst["id"]:
                corrected_id_count += 1

            rec["institution_id"] = target_inst["id"]
            rec["institution_name"] = target_inst["name"]
            rec["institution_slug"] = target_inst["slug"]
            rec["institution_type"] = target_inst["type"]
            rec["city"] = chosen["city"] or target_inst["city"]
            rec["state"] = chosen["state"] or target_inst["state"]
            rec["country"] = chosen["country"]
            rec["scopus_affiliation_ids"] = [chosen["affiliation_id"]] if chosen["affiliation_id"] else rec.get("scopus_affiliation_ids", [])
            rec["affiliation_verification_status"] = "verified"
            rec["current_affiliation"] = current_aff_obj
        else:
            # Unresolvable external affiliation ID (e.g., corrapi-external returning 404)
            unverified_count += 1
            ext_ref_id = str(((prof.get("affiliation_current_ref") or {}).get("@id")) or "").strip() or None
            existing_inst = inst_by_norm_name.get(norm_key(rec["institution_name"])) or institutions_by_id.get(rec["institution_id"])
            if existing_inst:
                # Ensure researcher stays cleanly bound to the matching existing institution
                rec["institution_id"] = existing_inst["id"]
                rec["institution_name"] = existing_inst["name"]
                rec["institution_slug"] = existing_inst["slug"]
            rec["affiliation_verification_status"] = "unverified"
            rec["current_affiliation"] = {
                "affiliation_id": ext_ref_id,
                "department_affiliation_id": None,
                "institution_name": rec["institution_name"],
                "department_name": None,
                "city": rec["city"],
                "state": rec["state"],
                "country": rec.get("country") or "India",
                "country_code": "IN" if (rec.get("country") or "India") == "India" else "UN",
                "years": years_by_inst.get(norm_key(rec["institution_name"]), []),
                "period": format_period(years_by_inst.get(norm_key(rec["institution_name"]), [])),
                "source": "unverified_external_afid_retained_existing",
                "verification_status": "unverified",
                "display_status": "Not verified",
                "org_url": None,
            }

        # Build historical_affiliations (separate from current_affiliation)
        curr_norm = norm_key(rec["current_affiliation"]["institution_name"])
        curr_afid = rec["current_affiliation"].get("affiliation_id")
        hist_by_key: Dict[str, Dict[str, Any]] = {}
        for h in parsed_hist:
            hn = norm_key(h["institution_name"])
            if hn == curr_norm or (curr_afid and h["affiliation_id"] == curr_afid):
                continue
            dedup_k = h["affiliation_id"] or hn
            if dedup_k in hist_by_key:
                continue
            yrs = years_by_inst.get(hn, [])
            hist_by_key[dedup_k] = {
                "affiliation_id": h["affiliation_id"],
                "department_affiliation_id": h["department_affiliation_id"],
                "institution_name": h["institution_name"],
                "department_name": h["department_name"],
                "city": h["city"],
                "state": h["state"],
                "country": h["country"],
                "country_code": h["country_code"],
                "years": yrs,
                "period": format_period(yrs),
                "source": "scopus_author_retrieval_affiliation_history",
            }

        # Also preserve any previous snapshot institution if it differs from current & isn't in hist yet
        prev_snap_norm = norm_key(r["institution_name"])
        if prev_snap_norm != curr_norm and prev_snap_norm not in {norm_key(v["institution_name"]) for v in hist_by_key.values()}:
            yrs = years_by_inst.get(prev_snap_norm, [])
            if yrs:
                hist_by_key[f"prev-{prev_snap_norm}"] = {
                    "affiliation_id": (r.get("scopus_affiliation_ids") or [None])[0],
                    "department_affiliation_id": None,
                    "institution_name": r["institution_name"],
                    "department_name": None,
                    "city": r.get("city") or "",
                    "state": r.get("state") or "",
                    "country": r.get("country") or "India",
                    "country_code": "IN",
                    "years": yrs,
                    "period": format_period(yrs),
                    "source": "previous_snapshot_publication_history",
                }

        historical_list = sorted(
            hist_by_key.values(),
            key=lambda x: (max(x["years"]) if x["years"] else 0, len(x["years"])),
            reverse=True,
        )
        rec["historical_affiliations"] = historical_list

        # Update affiliations_history cleanly: current first (marked is_current=True), then historical
        compat_history: List[Dict[str, Any]] = [
            {
                "affiliation_id": rec["current_affiliation"].get("affiliation_id"),
                "institution_name": rec["current_affiliation"]["institution_name"],
                "city": rec["current_affiliation"].get("city"),
                "country": rec["current_affiliation"].get("country"),
                "country_code": rec["current_affiliation"].get("country_code") or "IN",
                "years": rec["current_affiliation"].get("years") or [],
                "period": rec["current_affiliation"].get("period"),
                "is_current": True,
                "verification_status": rec["affiliation_verification_status"],
            }
        ]
        for h in historical_list:
            compat_history.append(
                {
                    "affiliation_id": h.get("affiliation_id"),
                    "institution_name": h["institution_name"],
                    "city": h.get("city"),
                    "country": h.get("country"),
                    "country_code": h.get("country_code") or "IN",
                    "years": h.get("years") or [],
                    "period": h.get("period"),
                    "is_current": False,
                }
            )
        rec["affiliations_history"] = compat_history
        updated_researchers.append(rec)

    # Recompute institution cohort aggregates from updated researchers (preserving ALL 685 + new)
    members_by_inst: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for r in updated_researchers:
        members_by_inst[r["institution_id"]].append(r)

    institutions_out: List[Dict[str, Any]] = []
    for inst_id, inst in institutions_by_id.items():
        inst.pop("_afid_verified", None)
        members = members_by_inst.get(inst_id, [])
        fld_cnt = Counter(m["primary_field"] for m in members)
        inst["indexed_researchers_count"] = len(members)
        inst["cohort_citations_sum"] = sum(int(m["cited_by_count"]) for m in members)
        inst["cohort_works_sum"] = sum(int(m["works_count"]) for m in members)
        if members:
            inst["top_fields"] = [f for f, _ in fld_cnt.most_common(4)]
        institutions_out.append(inst)

    institutions_out.sort(
        key=lambda x: (x["indexed_researchers_count"], x["cohort_citations_sum"]),
        reverse=True,
    )

    indian_states_represented = sorted(
        {
            r["state"]
            for r in updated_researchers
            if (r.get("country") or "India") == "India" and r["state"] != "Unspecified"
        }
    )

    new_meta = dict(snap["meta"])
    new_meta["counts"] = dict(snap["meta"]["counts"])
    new_meta["counts"]["researchers"] = len(updated_researchers)
    new_meta["counts"]["institutions"] = len(institutions_out)
    new_meta["counts"]["states"] = len(indian_states_represented)
    new_meta["capabilities"] = dict(snap["meta"].get("capabilities") or {})
    new_meta["capabilities"]["affiliation_retrieval_available"] = True
    new_meta["capabilities"]["author_retrieval_affiliation_current_available"] = True
    new_meta["affiliation_sync"] = {
        "synced_at": datetime.now(timezone.utc).isoformat(),
        "source": "Scopus Author Retrieval (ENHANCED) affiliation-current & affiliation-history",
        "original_institutions_preserved": len(orig_institutions),
        "new_institutions_added": len(institutions_out) - len(orig_institutions),
        "verified_current_affiliations": verified_count,
        "unverified_affiliations": unverified_count,
        "affiliations_name_corrected": corrected_name_count,
        "affiliations_id_corrected": corrected_id_count,
    }

    updated_snap = {
        "meta": new_meta,
        "institutions": institutions_out,
        "fields": snap["fields"],  # Preserved untouched
        "researchers": updated_researchers,
    }

    SNAPSHOT_PATH.write_text(
        json.dumps(updated_snap, indent=2, ensure_ascii=False, allow_nan=False),
        encoding="utf-8",
    )

    sync_report = {
        "before": {
            "total_researchers": len(orig_researchers),
            "unique_scopus_author_ids": len({r["scopus_author_id"] for r in orig_researchers}),
            "total_institutions": len(orig_institutions),
        },
        "after": {
            "total_researchers": len(updated_researchers),
            "unique_scopus_author_ids": len({r["scopus_author_id"] for r in updated_researchers}),
            "total_institutions": len(institutions_out),
            "original_institutions_preserved": len(orig_institutions),
            "new_institutions_added": len(institutions_out) - len(orig_institutions),
            "verified_current_affiliations": verified_count,
            "unverified_affiliations": unverified_count,
            "affiliations_name_corrected": corrected_name_count,
            "affiliations_id_corrected": corrected_id_count,
        },
        "sample_corrections": moved_examples,
    }
    SYNC_REPORT_PATH.write_text(
        json.dumps(sync_report, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    print("Sync complete!")
    print(json.dumps(sync_report["after"], indent=2))


if __name__ == "__main__":
    main()
