# Scopus Field Availability Report

Generated from live API verification (`data/scopus_api_access_report.json`) using the local `SCOPUS_API_KEY` (no `SCOPUS_INSTTOKEN`).

## Key API Entitlement Summary

- **Accessible:**
  - `Scopus Search` (`GET /content/search/scopus`, `view=STANDARD`) — `20,000` req/week, max `25` entries/page
  - `Abstract Retrieval` (`GET /content/abstract/eid/{eid}`, `view=META`) — `10,000` req/week
  - `Serial Title` (`GET /content/serial/title/issn/{issn}`) — `20,000` req/week (returns journal ASJC `subject-area`)
- **Restricted (`401` / `403` without Institutional Token):**
  - `Author Search`, `Author Retrieval` (`LIGHT`/`STANDARD`/`ENHANCED`/`METRICS`), `Scopus Search (COMPLETE)`, `Affiliation Search`, `Affiliation Retrieval`, `Abstract Retrieval (META_ABS`/`FULL)`, `Citation Overview`

---

## A. Researcher Information

| Desired Field | Status | Source API & JSON Field | Direct vs. Calculated | Limitations |
| :--- | :--- | :--- | :--- | :--- |
| Researcher full name | Available | `Abstract Retrieval (META)` → `coredata.dc:creator.author[0]` (`ce:given-name`, `ce:surname`, `ce:indexed-name`) | Direct (when matched as first author) | Only first author's structured name is exposed in `META` view; falls back to `dc:creator` or candidate reference name if co-author only |
| Scopus Author ID (`auid`) | Available (via 1st-author lookup) | `Abstract Retrieval (META)` → `coredata.dc:creator.author[0].@auid` | Direct | Because `Author Search` (`401`) and `Author Retrieval` (`401`) are restricted, `@auid` is discovered by finding a paper where the researcher is first author (`@seq: 1`) |
| ORCID | Match Input / Partial | `Scopus Search` query `ORCID(...)` | Match verification | Returned as searchable query filter in `Scopus Search`, not as a field in `STANDARD` JSON response |
| Current affiliation | Available | `Scopus Search` / `Abstract Retrieval (META)` → `affiliation[].affilname`, `affiliation-city`, `affiliation-country` | Direct (from most recent paper) | `Scopus Search (STANDARD)` does not include affiliation IDs; `Abstract Retrieval (META)` includes `coredata.dc:creator.author[0].affiliation[].@id` |
| Previous affiliations | Partial | Aggregated across retrieved publications' `affiliation[]` | Calculated locally | Co-author institutional affiliations on multi-center papers appear in `entry[].affiliation`; requires conservative filtering |
| Scopus Affiliation ID | Available (on 1st-author papers) | `Abstract Retrieval (META)` → `coredata.dc:creator.author[0].affiliation[].@id` | Direct | `Affiliation Retrieval` is `401`, so institutional aggregate counts cannot be queried directly from Elsevier |
| Country | Available | `affiliation[].affiliation-country` | Direct | Text country name (`"India"`), not ISO code |
| Subject areas | Available | `Serial Title` → `entry[].subject-area[]` (`@code`, `@abbrev`, `$`) | Calculated locally from researcher's journal ISSNs | Requires ISSN/eISSN lookup via Serial Title API; conference/book entries without ISSN may remain unclassified |
| Document count | Available | `Scopus Search (AU-ID)` → `opensearch:totalResults` | Direct | Exact Scopus publication count for that `AU-ID` |
| Total citation count | Available (via complete pagination) | `Scopus Search (AU-ID)` → sum of `entry[].citedby-count` | Calculated from Scopus records | Exact when all pages of `AU-ID` are retrieved; flagged if author exceeds pagination ceiling |
| h-index | Calculated (Scopus `METRICS` restricted) | `Scopus Search (AU-ID)` → `entry[].citedby-count` sorted descending | **Calculated from Scopus publication records** | Scopus-provided `h-index` (`Author Retrieval METRICS`) returned `401`. Calculated h-index is exact when full bibliography is retrieved |
| Citations per publication | Available | `total_citations / total_publications` | Calculated locally | Only calculated when `total_publications > 0` and coverage is complete |

---

## B. Publication Information

| Desired Field | Status | Source API & JSON Field | Direct vs. Calculated | Limitations |
| :--- | :--- | :--- | :--- | :--- |
| Publication title | Available | `Scopus Search (STANDARD)` → `entry[].dc:title` | Direct | — |
| Publication year | Available | `entry[].prism:coverDate` (`YYYY-MM-DD`[:4]) | Direct | Parsed from cover date |
| DOI | Available | `entry[].prism:doi` | Direct | Null for non-DOI conference/book chapters |
| Scopus EID / ID | Available | `entry[].eid`, `entry[].dc:identifier` | Direct | — |
| Journal / source title | Available | `entry[].prism:publicationName`, `source-id` | Direct | — |
| Document type | Available | `entry[].subtypeDescription`, `subtype`, `prism:aggregationType` | Direct | — |
| Subject classification | Available (per journal) | `Serial Title (ISSN)` → `subject-area[]` | Derived via ISSN join | Unavailable if entry lacks `prism:issn` / `prism:eIssn` |
| Cited-by count | Available | `entry[].citedby-count` | Direct | — |
| Open access flag | Available | `entry[].openaccessFlag`, `freetoreadLabel` | Direct | — |

---

## C. Institutional Information

| Desired Field | Status | Source API & JSON Field | Direct vs. Calculated | Limitations |
| :--- | :--- | :--- | :--- | :--- |
| Institution name & Scopus ID | Partial | `Abstract Retrieval (META)` `@id` + `affilname`, `affiliation-city`, `affiliation-country` | Direct (from papers) | `Affiliation Search` & `Affiliation Retrieval` are `401` |
| Institutional works / citations / h-index | **Unavailable from Elsevier API** | — | Cohort sums only | Because `Affiliation Retrieval` is `401`, institutional career-wide Scopus totals (`works_count`, `cited_by_count`, `h_index`) cannot be retrieved and must be shown as `Unavailable` / `Cohort Totals Only` |

---

## D. Trend & Velocity Indicators

| Desired Field | Status | Source API & JSON Field | Direct vs. Calculated | Limitations |
| :--- | :--- | :--- | :--- | :--- |
| Publications by year | Available | `Scopus Search` → `prism:coverDate` grouped by year | Calculated locally | Exact for retrieved bibliography |
| **Citations by year (`Citation Overview`)** | **UNAVAILABLE (`403`)** | `/content/abstract/citations` returned `403 AUTHENTICATION_ERROR` | Unavailable | Cannot calculate annual citation trends (`counts_by_year.cited_by_count`) or true 5-year citation velocity (`recent_5yr_citations`) without `Citation Overview`. Must remain `null` / `"Unavailable"` in UI |
| Recent 5-year publications (`2021–2025`) | Available | `Scopus Search` → `prism:coverDate` in `2021..2025` | Calculated locally | Strict 5 complete calendar years (`2021–2025`) |
| Recent 5-year publication-year citations | Available (cumulative citations to 2021–2025 papers) | `Scopus Search` → sum of `citedby-count` for papers published in `2021–2025` | Calculated locally | Distinct from citations *received during* 2021–2025; measures impact of recent 2021–2025 works |
