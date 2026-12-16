# Preliminary Scopus-Based Ranking Methodology Assessment & Proposal

**Methodology Version:** `v0.2-prototype-scopus`  
**Label:** **Preliminary Scopus-Based Researcher Rankings** (Internal Management Prototype — NOT an official Scopus ranking, NOT a national census, and NOT the Stanford/Elsevier World's Top 2% Scientists list).

---

## 1. Comparison With Previous OpenAlex Formula (`v0.1`)

The OpenAlex prototype (`v0.1`) used:
- `40%` Within-field `h_index` percentile
- `35%` Within-field `log(1 + cited_by_count)` percentile
- `15%` Within-field `recent_5yr_citations` percentile
- `10%` Within-field `citations_per_publication` percentile (capped at 250)

### Why the Formula Must Be Adapted for Scopus
1. **Citation Overview API (`403 Forbidden`)**: Year-by-year *citations received* (`2021–2025` citation velocity) cannot be retrieved with the current developer key. Keeping a `15%` weight for an unavailable indicator would require fabricating or proxying it with OpenAlex data, which is strictly prohibited.
2. **Author Retrieval `METRICS` (`401 Unauthorized`)**: Scopus's precomputed `h-index` is unavailable directly; however, `Scopus Search (STANDARD)` returns every document's `citedby-count`, allowing exact local calculation of `h-index` (`calculated_scopus_h_index`), `total_citations`, `citations_per_publication`, and exact `2021–2025` (`5` complete calendar years) publication counts.
3. **Small-Cohort Distortion**: In our earlier audit, fields with `n = 1` or `n = 2` researchers automatically produced `100.0` percentile scores. For `v0.2-prototype-scopus`, fields with `n < 3` are marked **insufficient cohort for reliable ranking** and are excluded from ranked composite scoring (`preliminary_score = null`) while remaining fully visible in the directory and profiles.

---

## 2. Proposed Scopus Indicators & Data Availability

| Indicator | Definition | Availability | Provenance |
| :--- | :--- | :--- | :--- |
| **Scopus h-index (Calculated)** | Largest $h$ such that $h$ Scopus-indexed documents have $\ge h$ citations | Available for all matched authors (when bibliography complete) | Calculated from `Scopus Search` `citedby-count` |
| **Total Scopus Citations** | Sum of `citedby-count` across retrieved Scopus documents | Available | Calculated from `Scopus Search` |
| **Recent 5-Year Output (`2021–2025`)** | Count of Scopus-indexed documents published in complete calendar years `2021–2025` | Available | Calculated from `prism:coverDate` |
| **Citations per Publication (CPP)** | `Total Citations / Total Publications` (capped at `250.0`) | Available (when `Total Publications > 0`) | Calculated from `Scopus Search` |
| **Annual Citation Velocity** | Citations *received* in `2021–2025` | **Unavailable (`403`)** | Excluded until `Citation Overview` entitlement is provisioned |

---

## 3. Proposed Weights & Rationale (`v0.2-prototype-scopus`)

| Component | Weight | Rationale |
| :--- | :---: | :--- |
| Within-Field **h-index Percentile** | **45%** | Rewards sustained, repeatable scholarly impact and resists single-paper outlier distortion. |
| Within-Field **Log(1 + Total Citations) Percentile** | **35%** | Captures cumulative influence while log-scaling dampens extreme mega-collaboration counts. |
| Within-Field **Recent 5-Year (`2021–2025`) Output Percentile** | **10%** | Incorporates active recent productivity (`5` complete calendar years) using verified Scopus cover dates. |
| Within-Field **Capped Citations/Paper Percentile** | **10%** | Rewards per-paper impact density while capping at `250` prevents low-output review outliers from dominating. |

### Worked Sample Calculation
Consider a researcher in **Chemistry** (`field_total = 12`) with:
- Calculated `h_index` at `75.0`th percentile in Chemistry
- `log1p(total_citations)` at `83.3`th percentile
- `recent_5yr_works (2021–2025)` at `66.7`th percentile
- `min(cpp, 250)` at `91.7`th percentile

$$\text{Preliminary Score} = 0.45(75.0) + 0.35(83.3) + 0.10(66.7) + 0.10(91.7) = 33.75 + 29.16 + 6.67 + 9.17 = 78.75$$

---

## 4. Known Limitations

1. **No Co-Authorship Fractionalization**: Multi-hundred-author consortium papers (e.g., high-energy physics, global epidemiology) count equally with small-team papers.
2. **Sample Cohort Boundary**: Percentiles are computed relative to the sampled Scopus prototype cohort, not all Indian Scopus authors.
3. **Pagination Cap**: Authors with more than `1,200` Scopus works (`48` pages at `25/page`) would have truncated counts and are flagged explicitly (`coverage_truncated = true`).
4. **No Year-by-Year Citation Velocity**: Omitted honestly due to `403` on `Citation Overview`.
