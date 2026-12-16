# Scopus Data Quality & Coverage Report

- **Collection Date:** `2026-12-12` (`2026-12-12T07:13:08.101503+00:00`)
- **Methodology Version:** `v0.2-prototype-scopus`
- **API Calls Executed This Run:** `1`
- **Remaining Quota Snapshot:** `{"search": {"limit": "20000", "remaining": "18840", "reset": "1797657974", "els_status": "OK"}}`

## Coverage & Quality Metrics (Actual Pipeline Counts)

| Indicator | Result |
| :--- | ---: |
| Candidate researchers evaluated | 110 |
| Researchers matched & deduplicated in Scopus | 54 |
| Researchers not matched | 33 |
| Researchers requiring manual verification | 23 |
| Researchers with Scopus Author IDs (`@auid`) | 54 |
| Researchers with ORCID | 54 |
| Researchers with affiliation data | 54 |
| Researchers with calculated Scopus h-index | 54 |
| Researchers with Scopus citation totals | 54 |
| Unique Scopus publications retrieved | 17508 |
| Duplicate publications skipped | 71 |
| Research fields mapped | 11 |
| Researchers with truncated bibliography (> 1000 docs) | 7 |
| Researchers in small cohorts (n < 3, unranked) | 3 |
| API errors recorded | 0 |

## Endpoint Availability & Limitations

- **Accessible (`200 OK`)**: `Scopus Search (STANDARD, 25/page)`, `Abstract Retrieval (META)`, `Serial Title (ISSN)`.
- **Unavailable (`401` / `403`)**: `Author Search`, `Author Retrieval (METRICS/ENHANCED/STANDARD/LIGHT)`, `Affiliation Search/Retrieval`, `Citation Overview`.
- **Missing Metrics**: Annual citation time series (`counts_by_year[].cited_by_count`), 5-year citation velocity (`recent_5yr_citations`), OpenAlex `two_yr_mean_citedness`, and institutional career-wide Scopus totals are `null` and displayed as unavailable in the UI.
- **h-index Provenance**: Calculated locally from complete Scopus publication `citedby-count` values (not retrieved from `Author Retrieval METRICS`).
- **Unmapped ASJC Abbreviations Observed**: `{}`

## Unmatched / Manual Review Candidates

- **[MANUAL REVIEW]** Satish Kumar (Thapar Institute of Engineering & Technology): Given-name mismatch flagged for review: 'Satish Kumar' vs Scopus 'Sandeep Kumar'.
- **[MANUAL REVIEW]** Shamsul Hayat (Aligarh Muslim University): Ambiguous match: multiple Scopus AU-IDs returned (35459425100, 23018653700).
- **[MANUAL REVIEW]** Ashok Kumar Das (University of Calcutta): Ambiguous match: multiple Scopus AU-IDs returned (55628533379, 22978893800).
- **[MANUAL REVIEW]** S. Choudhury (Indian Institute of Science Bangalore): Low publication count (3 works) suggests split/secondary Scopus AU-ID (57226314694).
- **[MANUAL REVIEW]** Sandeep Kumar (Banaras Hindu University): Given-name mismatch flagged for review: 'Sandeep Kumar' vs Scopus 'Rajesh Kumar Sharma'.
- **[MANUAL REVIEW]** Smita Mohanty (Indian Institute of Chemical Technology): Given-name mismatch flagged for review: 'Smita Mohanty' vs Scopus 'Sudhanya Mohanty'.
- **[MANUAL REVIEW]** Aniruddha Kembhavi (Inter-University Centre for Astronomy and Astrophysics): Given-name mismatch flagged for review: 'Aniruddha Kembhavi' vs Scopus 'Ajit Kembhavi'.
- **[MANUAL REVIEW]** S. Venkata Mohan (Council of Scientific and Industrial Research): Low publication count (5 works) suggests split/secondary Scopus AU-ID (57210150002).
- **[MANUAL REVIEW]** Amitava Mukherjee (Vellore Institute of Technology University): Given-name mismatch flagged for review: 'Amitava Mukherjee' vs Scopus 'Subhash Chandra Mukherjee'.
- **[MANUAL REVIEW]** Debabrata Maiti (Indian Institute of Technology Bombay): Given-name mismatch flagged for review: 'Debabrata Maiti' vs Scopus 'Sudip Maiti'.
- **[MANUAL REVIEW]** Nafees A. Khan (Aligarh Muslim University): Given-name mismatch flagged for review: 'Nafees A. Khan' vs Scopus 'M. Iqbal R. Khan'.
- **[MANUAL REVIEW]** Sukumar Mishra (Indian Institute of Technology Dhanbad): Given-name mismatch flagged for review: 'Sukumar Mishra' vs Scopus 'Swapnil Mishra'.
- **[MANUAL REVIEW]** Benjaram Mahipal Reddy (Birla Institute of Technology and Science, Pilani): Ambiguous match: multiple Scopus AU-IDs returned (57201548763, 57216301936).
- **[MANUAL REVIEW]** B. V. Subba Reddy (Indian Institute of Chemical Technology): Given-name mismatch flagged for review: 'B. V. Subba Reddy' vs Scopus 'K. Nagarjuna Reddy'.
- **[MANUAL REVIEW]** J. B. Singh (Panjab University): Ambiguous match: multiple Scopus AU-IDs returned (57191805046, 57225863783).
- **[MANUAL REVIEW]** Shantikumar Vasudevan Nair (Amrita Vishwa Vidyapeetham): Ambiguous match: multiple Scopus AU-IDs returned (24504029200, 13605827700).
- **[MANUAL REVIEW]** Anil Kumar Sharma (Jamia Millia Islamia): Ambiguous match: multiple Scopus AU-IDs returned (57215232554, 57212274397).
- **[MANUAL REVIEW]** Mangi Lal Jat (Indian Council of Agricultural Research): Given-name mismatch flagged for review: 'Mangi Lal Jat' vs Scopus 'H. S. Jat'.
- **[MANUAL REVIEW]** Balaji Lakshminarayanan (Anna University, Chennai): Low publication count (8 works) suggests split/secondary Scopus AU-ID (57217687826).
- **[MANUAL REVIEW]** Subir Sarkar (Jawaharlal Nehru University): Given-name mismatch flagged for review: 'Subir Sarkar' vs Scopus 'Sayantan Sarkar'.
- **[MANUAL REVIEW]** Arun Kumar (University of Delhi): Ambiguous match: multiple Scopus AU-IDs returned (57203774891, 58604017900).
- **[MANUAL REVIEW]** Nilanjan Dey (Indian Institute of Technology Roorkee): Low publication count (7 works) suggests split/secondary Scopus AU-ID (59956241300).
- **[MANUAL REVIEW]** A. Pai (Indian Institute of Technology Bombay): Low publication count (10 works) suggests split/secondary Scopus AU-ID (57985760400).
- **[UNMATCHED]** Rajender S. Varma (Amrita Vishwa Vidyapeetham): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Pulickel Madhavapanicker Ajayan (Indian Institute of Technology Kharagpur): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Vinod Kumar Gupta (Indian Council of Agricultural Research): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Rajkumar Buyya (Anna University, Chennai): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Sudhir Kumar (Jawaharlal Nehru University): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Juan Jose Nieto (Vellore Institute of Technology University): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** B. C. Choudhary (University of Delhi): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Sabu Thomas (Indian Institute of Technology Roorkee): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Neeraj Kumar (Indian Institute of Technology Delhi): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Anindya Dutta (Indian Institute of Technology Bombay): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Yogendra Kumar Mishra (Indian Institute of Technology Kanpur): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Asim Bhaumik (Jadavpur University): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Sudeep Tanwar (SRM Institute of Science and Technology): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** S. Dube (University of Hyderabad): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** B. Parida (Amity University): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Om Prakash (Indian Agricultural Research Institute): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Parvaiz Ahmad (Lovely Professional University): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Tarasankar Pal (Indian Institute of Technology Kharagpur): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Lalit Kumar (Indian Council of Agricultural Research): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Kamal Kishore Pant (Indian Institute of Technology Roorkee): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Ajit Kumar Sarmah (Indian Institute of Technology Guwahati): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** P. K. Behera (Indian Institute of Technology Madras): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** M. Maity (Tata Institute of Fundamental Research): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Satishchandra Ogale (Academy of Scientific and Innovative Research): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Aditya Sadhanala (Indian Institute of Science Bangalore): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Himanshu K. Pathak (Banaras Hindu University): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Yogesh Shreepad Shouche (Savitribai Phule Pune University): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Jitendra Kumar (Indian Agricultural Research Institute): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Ramasamy Harikrishnan (University of Madras): No verified Indian first-author document found to extract Scopus AU-ID.
- **[UNMATCHED]** Mika E. T. Sillanpää (Saveetha University): No verified Indian first-author document found to extract Scopus AU-ID.
- ...and 3 additional unmatched candidates.