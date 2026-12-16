# Scopus Subject Area Mapping Report

## Overview

Scopus classifies serial publications using the **All Science Journal Classification (ASJC)** system (`27` broad subject abbreviations returned by `/content/serial/title/issn/{issn}` in `subject-area[].@abbrev` and granular 4-digit `@code` subfields in `subject-area[].$`).

Our existing project taxonomy uses `25` research fields grouped into `4` broad domains (`Physical Sciences`, `Life Sciences`, `Health Sciences`, `Social Sciences`).

## Mapping Table

| Scopus ASJC Abbrev | Scopus Broad Subject | Target Project Field | Target Domain | Confidence |
| :--- | :--- | :--- | :--- | :--- |
| `AGRI` | Agricultural and Biological Sciences | Agricultural and Biological Sciences | Life Sciences | Exact |
| `ARTS` | Arts and Humanities | Arts and Humanities | Social Sciences | Exact |
| `BIOC` | Biochemistry, Genetics and Molecular Biology | Biochemistry, Genetics and Molecular Biology | Life Sciences | Exact |
| `BUSI` | Business, Management and Accounting | Business, Management and Accounting | Social Sciences | Exact |
| `CENG` | Chemical Engineering | Chemical Engineering | Physical Sciences | Exact |
| `CHEM` | Chemistry | Chemistry | Physical Sciences | Exact |
| `COMP` | Computer Science | Computer Science | Physical Sciences | Exact |
| `DECI` | Decision Sciences | Decision Sciences | Social Sciences | Exact |
| `DENT` | Dentistry | Dentistry | Health Sciences | Exact |
| `EART` | Earth and Planetary Sciences | Earth and Planetary Sciences | Physical Sciences | Exact |
| `ECON` | Economics, Econometrics and Finance | Economics, Econometrics and Finance | Social Sciences | Exact |
| `ENER` | Energy | Energy | Physical Sciences | Exact |
| `ENGI` | Engineering | Engineering | Physical Sciences | Exact |
| `ENVI` | Environmental Science | Environmental Science | Physical Sciences | Exact |
| `HEAL` | Health Professions | Health Professions | Health Sciences | Exact |
| `IMMU` | Immunology and Microbiology | Immunology and Microbiology | Life Sciences | Exact |
| `MATE` | Materials Science | Materials Science | Physical Sciences | Exact |
| `MATH` | Mathematics | Mathematics | Physical Sciences | Exact |
| `MEDI` | Medicine | Medicine | Health Sciences | Exact |
| `NEUR` | Neuroscience | Neuroscience | Life Sciences | Exact |
| `NURS` | Nursing | Nursing | Health Sciences | Exact |
| `PHAR` | Pharmacology, Toxicology and Pharmaceutics | Pharmacology, Toxicology and Pharmaceutics | Life Sciences | Exact |
| `PHYS` | Physics and Astronomy | Physics and Astronomy | Physical Sciences | Exact |
| `PSYC` | Psychology | Psychology | Social Sciences | Exact |
| `SOCI` | Social Sciences | Social Sciences | Social Sciences | Exact |

## Unmapped / Ambiguous Categories

- **`MULT` (Multidisciplinary)**: Journals such as *Nature*, *Science*, *PNAS*, or *PLOS ONE* carry `MULT` (`1000`). To prevent multi-disciplinary mega-journals from masking a scientist's true discipline, `MULT` is excluded from primary-field voting whenever domain-specific ASJC subjects exist across the researcher's other journals, and flagged if `MULT` dominates.
- **`VETE` (Veterinary)**: Not present in the `25`-field baseline. Preserved natively as `"Veterinary"` without forced mapping.
- **Subfield Extraction**: Granular 4-digit ASJC names (e.g., `Catalysis`, `Materials Chemistry`, `Modeling and Simulation`) from `subject-area[].$` are preserved as subfields and `topics[]` while retaining the original Scopus ASJC codes.
