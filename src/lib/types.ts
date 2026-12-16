export interface YearlyCount {
  year: number;
  works_count: number;
  cited_by_count: number | null;
}

export interface TopicTag {
  name: string;
  count: number;
  field: string;
  subfield: string;
}

export interface AffiliationHistory {
  affiliation_id?: string | null;
  institution_name: string;
  city?: string | null;
  country?: string | null;
  country_code: string | null;
  years: number[];
  period?: string | null;
  is_current?: boolean;
  verification_status?: "verified" | "unverified";
}

export interface CurrentAffiliation {
  affiliation_id: string | null;
  department_affiliation_id?: string | null;
  institution_name: string;
  department_name?: string | null;
  city: string;
  state: string;
  country: string;
  country_code: string;
  years: number[];
  period: string | null;
  source: string;
  verification_status: "verified" | "unverified";
  display_status?: string;
  org_url?: string | null;
}

export interface HistoricalAffiliation {
  affiliation_id: string | null;
  department_affiliation_id?: string | null;
  institution_name: string;
  department_name?: string | null;
  city: string;
  state: string;
  country: string;
  country_code: string;
  years: number[];
  period: string | null;
  source: string;
}

export interface PublicationAffiliationItem {
  affiliation_id: string | null;
  institution_name: string;
  city: string | null;
  country: string | null;
}

export interface PublicationAffiliationRecord {
  scopus_eid: string;
  title: string;
  publication_year: number | null;
  cover_date: string | null;
  affiliations: PublicationAffiliationItem[];
}

export interface ResearcherWork {
  openalex_id: string | null;
  scopus_eid?: string | null;
  title: string;
  publication_year: number | null;
  cited_by_count: number;
  doi: string | null;
  venue: string;
  document_type?: string;
  open_access: boolean;
  affiliations?: PublicationAffiliationItem[];
}

export interface Researcher {
  id: string;
  slug: string;
  openalex_id: string | null;
  orcid: string | null;
  scopus_author_id: string | null;
  scopus_affiliation_ids?: string[];
  full_name: string;
  alternative_names: string[];
  institution_id: string;
  institution_name: string;
  institution_slug: string;
  institution_type: string;
  city: string;
  state: string;
  country?: string;
  primary_domain: string;
  primary_field: string;
  primary_subfield: string;
  scopus_subject_areas?: Array<{ name: string; count: number }>;
  topics: TopicTag[];
  works_count: number;
  retrieved_works_count?: number;
  coverage_truncated?: boolean;
  cited_by_count: number;
  h_index: number;
  h_index_source?: string;
  i10_index: number;
  two_yr_mean_citedness: number | null;
  citations_per_publication: number | null;
  recent_5yr_works: number;
  recent_5yr_window?: string;
  recent_5yr_citations: number | null;
  recent_pubyear_citations?: number | null;
  counts_by_year: YearlyCount[];
  affiliation_verification_status?: "verified" | "unverified";
  current_affiliation?: CurrentAffiliation;
  historical_affiliations?: HistoricalAffiliation[];
  publication_affiliations?: PublicationAffiliationRecord[];
  affiliations_history: AffiliationHistory[];
  top_works: ResearcherWork[];
  preliminary_score: number | null;
  overall_rank: number | null;
  field_rank: number | null;
  field_total: number;
  field_percentile: number | null;
  field_rank_reliable?: boolean;
  annual_momentum_rank: number;
  data_source: string;
  data_status?: string;
  collection_date?: string;
  last_updated: string;
  verification_status?: string;
  is_verified?: boolean;
  is_featured?: boolean;
}

export interface Institution {
  id: string;
  slug: string;
  openalex_id: string | null;
  scopus_affiliation_id?: string | null;
  ror_id: string | null;
  name: string;
  aliases: string[];
  type: string;
  city: string;
  state: string;
  country_code: string;
  country?: string;
  added_via_affiliation_sync?: boolean;
  latitude: number | null;
  longitude: number | null;
  works_count: number | null;
  cited_by_count: number | null;
  h_index: number | null;
  i10_index: number | null;
  two_yr_mean_citedness: number | null;
  homepage_url: string | null;
  indexed_researchers_count: number;
  cohort_citations_sum: number;
  cohort_works_sum?: number;
  top_fields: string[];
  data_source: string;
  data_status?: string;
  collection_date?: string;
  last_updated: string;
}

export interface SubfieldSummary {
  name: string;
  slug: string;
  count: number;
}

export interface FieldSummary {
  slug: string;
  name: string;
  domain: string;
  researcher_count: number;
  total_citations: number;
  total_works: number;
  avg_h_index: number;
  subfields: SubfieldSummary[];
}

export interface SnapshotCapabilities {
  citation_overview_available?: boolean;
  affiliation_retrieval_available?: boolean;
  author_retrieval_metrics_available?: boolean;
  h_index_calculated_from_works?: boolean;
  recent_window?: string;
}

export interface SnapshotMeta {
  platform_name: string;
  data_source: string;
  data_status?: string;
  source_license: string;
  scopus_status: string;
  methodology_version: string;
  is_preliminary_prototype: boolean;
  collection_date?: string;
  last_updated: string;
  storage_backend?: "supabase" | "local_snapshot" | "scopus_snapshot";
  capabilities?: SnapshotCapabilities;
  affiliation_sync?: {
    synced_at: string;
    source: string;
    original_institutions_preserved: number;
    new_institutions_added: number;
    verified_current_affiliations: number;
    unverified_affiliations: number;
    affiliations_name_corrected: number;
    affiliations_id_corrected: number;
  };
  counts: {
    researchers: number;
    institutions: number;
    fields: number;
    states: number;
  };
}

export interface PrototypeSnapshot {
  meta: SnapshotMeta;
  institutions: Institution[];
  fields: FieldSummary[];
  researchers: Researcher[];
}

export interface RecognitionNomination {
  id: string;
  researcher_id: string;
  researcher_name: string;
  institution_name: string;
  field: string;
  category:
    | "Career-Long Excellence"
    | "Annual Momentum"
    | "Field Excellence"
    | "Emerging Excellence";
  cycle_year: number;
  status: "Candidate" | "Shortlisted" | "Awarded";
  rationale: string;
}
