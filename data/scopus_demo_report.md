# Scopus Direct Demonstration Dataset Report

- **Collection Date:** `2026-12-15` (`2026-12-15T04:56:54.017906+00:00`)
- **Discovery Method:** Direct Scopus API discovery across Indian publications (`AFFILCOUNTRY(India) AND SUBJAREA(...)` — zero OpenAlex seeding or supplementation)
- **Methodology Version:** `v0.2-prototype-scopus` (Preliminary Demonstration Ranking)
- **API Requests Made This Run:** `0`
- **Quota Snapshot:** `{}`

## Dataset Summary

| Indicator | Actual Count |
| :--- | ---: |
| Unique Scopus researchers collected | 1488 |
| Unique Scopus publications retrieved (deduplicated EIDs) | 70275 |
| Total author-publication rows processed | 71974 |
| Institutions represented | 685 |
| Research fields represented (ASJC-mapped) | 26 |
| Indian States / UTs mapped | 33 |
| Ranked researchers (cohorts n >= 3) | 1488 |
| Unranked researchers (small cohorts n < 3) | 0 |
| Researchers with < 15 publications | 646 |
| Researchers with truncated bibliography (> 750 docs) | 7 |
| Researchers with missing Scopus Affiliation ID | 0 |
| Researchers with unmapped Indian state | 1 |
| Potential duplicate same-name/same-institution pairs | 1 |
| Excluded borderline non-India candidates (<25% India share) | 12 |
| Duplicate publication entries skipped | 242 |
| API errors recorded | 0 |

## Field Distribution

| Research Field | Researchers | Cohort Ranked? |
| :--- | ---: | :---: |
| Computer Science | 297 | Yes |
| Medicine | 141 | Yes |
| Business, Management and Accounting | 126 | Yes |
| Biochemistry, Genetics and Molecular Biology | 124 | Yes |
| Engineering | 114 | Yes |
| Agricultural and Biological Sciences | 105 | Yes |
| Environmental Science | 99 | Yes |
| Materials Science | 90 | Yes |
| Chemistry | 60 | Yes |
| Pharmacology, Toxicology and Pharmaceutics | 55 | Yes |
| Energy | 40 | Yes |
| Dentistry | 32 | Yes |
| Physics and Astronomy | 28 | Yes |
| Social Sciences | 27 | Yes |
| Mathematics | 23 | Yes |
| Immunology and Microbiology | 20 | Yes |
| Earth and Planetary Sciences | 20 | Yes |
| Veterinary | 17 | Yes |
| Economics, Econometrics and Finance | 15 | Yes |
| Chemical Engineering | 14 | Yes |
| Decision Sciences | 8 | Yes |
| Nursing | 8 | Yes |
| Psychology | 8 | Yes |
| Arts and Humanities | 6 | Yes |
| Neuroscience | 6 | Yes |
| Health Professions | 5 | Yes |

## Top 15 Institutions by Cohort Count

| Institution | State | Researchers | Cohort Works | Cohort Citations |
| :--- | :--- | ---: | ---: | ---: |
| Lovely Professional University | Punjab | 15 | 1517 | 55965 |
| Indian Institute of Technology Kharagpur | West Bengal | 15 | 877 | 46506 |
| Vellore Institute of Technology | Tamil Nadu | 15 | 543 | 32625 |
| Birla Institute of Technology and Science, Pilani | Rajasthan | 14 | 1017 | 39539 |
| Chitkara University, Punjab | Punjab | 12 | 1623 | 60396 |
| Sharda University | Uttar Pradesh | 12 | 915 | 28801 |
| Kalaignarkarunanidhi Institute of Technology | Tamil Nadu | 12 | 465 | 14004 |
| Amity University | Uttar Pradesh | 12 | 573 | 11064 |
| Indian Institute of Technology Delhi | Delhi | 11 | 365 | 30138 |
| Indian Institute of Technology Roorkee | Uttarakhand | 11 | 312 | 15243 |
| University of Delhi | Delhi | 11 | 313 | 13004 |
| ICAR - Indian Agricultural Research Institute, New Delhi | Delhi | 10 | 843 | 30909 |
| Aligarh Muslim University | Uttar Pradesh | 10 | 594 | 22806 |
| Delhi Technological University | Delhi | 10 | 455 | 15158 |
| Dr. G.D. Pol Foundation Y.M.T. Dental College and Hospital | Maharashtra | 10 | 779 | 14265 |

## Endpoint Status & Unavailable Metrics

- **Accessible (`200 OK`)**: `Scopus Search (/content/search/scopus, view=STANDARD)`, `Abstract Retrieval (/content/abstract/eid/{eid}, view=META)`, `Serial Title (/content/serial/title/issn/{issn})`.
- **Restricted (`401` / `403`)**: `Author Search`, `Author Retrieval (METRICS/STANDARD/ENHANCED/LIGHT)`, `Affiliation Search/Retrieval`, `Abstract Retrieval (META_ABS/FULL)`, and `Citation Overview`.
- **Metrics Unavailable / Restricted**: Author `ORCID` (`null`), official Elsevier-precomputed `h-index` (`Author Retrieval METRICS 401`; displayed values are clearly labelled as locally calculated from retrieved Scopus documents), annual citations time series (`counts_by_year[].cited_by_count: null`), 5-year citation velocity (`recent_5yr_citations: null`), and institution-wide Scopus totals.