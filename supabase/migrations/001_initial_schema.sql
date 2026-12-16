-- ============================================================================
-- INDIA RESEARCH EXCELLENCE INDEX - INITIAL SUPABASE POSTGRESQL SCHEMA
-- ============================================================================
-- This schema supports modular bibliometric ingestion (OpenAlex today,
-- Scopus commercial API in the future), standardized Indian institutions,
-- researcher profiles, hierarchical research fields, transparent preliminary
-- rankings, non-commercial recognitions, data quality audits, and RBAC admin.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Data Sources (tracks OpenAlex, Scopus, Crossref, ORCID provenance)
CREATE TABLE IF NOT EXISTS public.data_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL,            -- e.g., 'openalex', 'scopus'
    name TEXT NOT NULL,
    license_note TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    is_commercial_authorized BOOLEAN NOT NULL DEFAULT false,
    last_synced_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Institutions (canonical Indian universities & research centres)
CREATE TABLE IF NOT EXISTS public.institutions (
    id TEXT PRIMARY KEY,                  -- e.g., 'inst-i68891433'
    slug TEXT UNIQUE NOT NULL,
    openalex_id TEXT UNIQUE,
    ror_id TEXT,
    name TEXT NOT NULL,
    institution_type TEXT NOT NULL DEFAULT 'Education',
    city TEXT NOT NULL DEFAULT 'Unspecified',
    state TEXT NOT NULL DEFAULT 'Unspecified',
    country_code TEXT NOT NULL DEFAULT 'IN',
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    works_count INTEGER NOT NULL DEFAULT 0,
    cited_by_count BIGINT NOT NULL DEFAULT 0,
    h_index INTEGER NOT NULL DEFAULT 0,
    i10_index INTEGER NOT NULL DEFAULT 0,
    two_yr_mean_citedness NUMERIC(8, 2) NOT NULL DEFAULT 0,
    homepage_url TEXT,
    indexed_researchers_count INTEGER NOT NULL DEFAULT 0,
    cohort_citations_sum BIGINT NOT NULL DEFAULT 0,
    top_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
    data_source_code TEXT NOT NULL REFERENCES public.data_sources(code) DEFAULT 'openalex',
    last_updated TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_institutions_state ON public.institutions(state);
CREATE INDEX IF NOT EXISTS idx_institutions_name ON public.institutions(name);

-- 3. Institution Aliases (supports "IIT Bombay" <-> "Indian Institute of Technology Bombay")
CREATE TABLE IF NOT EXISTS public.institution_aliases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institution_id TEXT NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
    alias TEXT NOT NULL,
    UNIQUE(institution_id, alias)
);

CREATE INDEX IF NOT EXISTS idx_institution_aliases_alias ON public.institution_aliases(alias);

-- 4. Research Fields & Subfields (OpenAlex Domain > Field > Subfield taxonomy)
CREATE TABLE IF NOT EXISTS public.fields (
    slug TEXT PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    domain TEXT NOT NULL,
    researcher_count INTEGER NOT NULL DEFAULT 0,
    total_citations BIGINT NOT NULL DEFAULT 0,
    total_works BIGINT NOT NULL DEFAULT 0,
    avg_h_index NUMERIC(6, 2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.subfields (
    slug TEXT PRIMARY KEY,
    field_slug TEXT NOT NULL REFERENCES public.fields(slug) ON DELETE CASCADE,
    name TEXT NOT NULL,
    researcher_count INTEGER NOT NULL DEFAULT 0
);

-- 5. Researchers (core researcher profile records)
CREATE TABLE IF NOT EXISTS public.researchers (
    id TEXT PRIMARY KEY,                  -- e.g., 'res-a5023888391'
    slug TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    alternative_names JSONB NOT NULL DEFAULT '[]'::jsonb,
    primary_institution_id TEXT REFERENCES public.institutions(id) ON DELETE SET NULL,
    primary_field_slug TEXT REFERENCES public.fields(slug) ON DELETE SET NULL,
    primary_subfield_name TEXT,
    primary_domain TEXT,
    state TEXT NOT NULL DEFAULT 'Unspecified',
    city TEXT NOT NULL DEFAULT 'Unspecified',
    topics JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_verified BOOLEAN NOT NULL DEFAULT false,
    is_featured BOOLEAN NOT NULL DEFAULT false,
    data_source_code TEXT NOT NULL REFERENCES public.data_sources(code) DEFAULT 'openalex',
    last_updated TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_researchers_name ON public.researchers(full_name);
CREATE INDEX IF NOT EXISTS idx_researchers_inst ON public.researchers(primary_institution_id);
CREATE INDEX IF NOT EXISTS idx_researchers_field ON public.researchers(primary_field_slug);
CREATE INDEX IF NOT EXISTS idx_researchers_state ON public.researchers(state);

-- 6. Researcher Identifiers (OpenAlex ID, ORCID, future Scopus Author ID)
CREATE TABLE IF NOT EXISTS public.researcher_identifiers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    researcher_id TEXT NOT NULL REFERENCES public.researchers(id) ON DELETE CASCADE,
    identifier_type TEXT NOT NULL,        -- 'openalex', 'orcid', 'scopus'
    identifier_value TEXT NOT NULL,
    verified BOOLEAN NOT NULL DEFAULT false,
    UNIQUE(researcher_id, identifier_type)
);

CREATE INDEX IF NOT EXISTS idx_res_ident_type_val ON public.researcher_identifiers(identifier_type, identifier_value);

-- 7. Researcher Affiliations (current and historical affiliations)
CREATE TABLE IF NOT EXISTS public.researcher_affiliations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    researcher_id TEXT NOT NULL REFERENCES public.researchers(id) ON DELETE CASCADE,
    institution_id TEXT REFERENCES public.institutions(id) ON DELETE SET NULL,
    institution_name TEXT NOT NULL,
    country_code TEXT,
    years JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_primary BOOLEAN NOT NULL DEFAULT false
);

-- 8. Researcher Field Mapping
CREATE TABLE IF NOT EXISTS public.researcher_field_mapping (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    researcher_id TEXT NOT NULL REFERENCES public.researchers(id) ON DELETE CASCADE,
    field_slug TEXT NOT NULL REFERENCES public.fields(slug) ON DELETE CASCADE,
    subfield_slug TEXT REFERENCES public.subfields(slug) ON DELETE SET NULL,
    is_primary BOOLEAN NOT NULL DEFAULT true,
    UNIQUE(researcher_id, field_slug)
);

-- 9. Publications & Publication Authors (preloaded / cached works)
CREATE TABLE IF NOT EXISTS public.publications (
    id TEXT PRIMARY KEY,                  -- e.g., OpenAlex work ID 'W...'
    title TEXT NOT NULL,
    publication_year INTEGER,
    cited_by_count INTEGER NOT NULL DEFAULT 0,
    doi TEXT,
    venue TEXT,
    open_access BOOLEAN NOT NULL DEFAULT false,
    data_source_code TEXT NOT NULL REFERENCES public.data_sources(code) DEFAULT 'openalex'
);

CREATE TABLE IF NOT EXISTS public.publication_authors (
    publication_id TEXT NOT NULL REFERENCES public.publications(id) ON DELETE CASCADE,
    researcher_id TEXT NOT NULL REFERENCES public.researchers(id) ON DELETE CASCADE,
    author_position INTEGER,
    PRIMARY KEY (publication_id, researcher_id)
);

-- 10. Researcher Metrics (snapshot metrics + 10-year yearly trend JSON)
CREATE TABLE IF NOT EXISTS public.researcher_metrics (
    researcher_id TEXT PRIMARY KEY REFERENCES public.researchers(id) ON DELETE CASCADE,
    works_count INTEGER NOT NULL DEFAULT 0,
    cited_by_count BIGINT NOT NULL DEFAULT 0,
    h_index INTEGER NOT NULL DEFAULT 0,
    i10_index INTEGER NOT NULL DEFAULT 0,
    two_yr_mean_citedness NUMERIC(8, 2) NOT NULL DEFAULT 0,
    citations_per_publication NUMERIC(10, 2) NOT NULL DEFAULT 0,
    recent_5yr_works INTEGER NOT NULL DEFAULT 0,
    recent_5yr_citations BIGINT NOT NULL DEFAULT 0,
    counts_by_year JSONB NOT NULL DEFAULT '[]'::jsonb,
    snapshot_date TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. Ranking Methodology Versions, Rankings & Ranking Results
CREATE TABLE IF NOT EXISTS public.ranking_methodology_versions (
    version TEXT PRIMARY KEY,             -- e.g., 'v0.1-prototype-openalex'
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    weights JSONB NOT NULL,
    is_preliminary BOOLEAN NOT NULL DEFAULT true,
    published_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.rankings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL,            -- 'career-preliminary-2026', 'annual-momentum-2026'
    title TEXT NOT NULL,
    category TEXT NOT NULL,               -- 'career', 'annual', 'field'
    evaluation_year INTEGER NOT NULL,
    methodology_version TEXT NOT NULL REFERENCES public.ranking_methodology_versions(version),
    is_preliminary BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ranking_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ranking_id UUID NOT NULL REFERENCES public.rankings(id) ON DELETE CASCADE,
    researcher_id TEXT NOT NULL REFERENCES public.researchers(id) ON DELETE CASCADE,
    overall_rank INTEGER NOT NULL,
    field_rank INTEGER NOT NULL,
    field_total INTEGER NOT NULL,
    field_percentile NUMERIC(5, 2) NOT NULL,
    annual_momentum_rank INTEGER,
    preliminary_score NUMERIC(6, 2) NOT NULL,
    UNIQUE(ranking_id, researcher_id)
);

CREATE INDEX IF NOT EXISTS idx_ranking_results_rank ON public.ranking_results(ranking_id, overall_rank);

-- 12. Recognition Programme (strictly merit-based, never purchasable)
CREATE TABLE IF NOT EXISTS public.recognitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    researcher_id TEXT NOT NULL REFERENCES public.researchers(id) ON DELETE CASCADE,
    category TEXT NOT NULL,               -- 'Career-Long Excellence', 'Annual Momentum', 'Field Excellence', 'Emerging Excellence'
    cycle_year INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'Candidate', -- 'Candidate', 'Shortlisted', 'Awarded'
    rationale TEXT,
    awarded_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. Admin Users, Import Jobs, Data Quality Checks & Audit Logs
CREATE TABLE IF NOT EXISTS public.admin_users (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    role TEXT NOT NULL DEFAULT 'editor',  -- 'super_admin', 'editor', 'reviewer'
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.data_import_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_code TEXT NOT NULL REFERENCES public.data_sources(code),
    status TEXT NOT NULL DEFAULT 'completed',
    researchers_imported INTEGER NOT NULL DEFAULT 0,
    institutions_imported INTEGER NOT NULL DEFAULT 0,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ,
    notes TEXT
);

CREATE TABLE IF NOT EXISTS public.data_quality_checks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    import_job_id UUID REFERENCES public.data_import_jobs(id) ON DELETE CASCADE,
    check_name TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info', -- 'info', 'warning', 'error'
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    resolved BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    target_table TEXT NOT NULL,
    target_id TEXT,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
-- Helper function to verify active admin status
CREATE OR REPLACE FUNCTION public.is_active_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.admin_users
        WHERE user_id = auth.uid()
          AND is_active = true
    );
$$;

-- Enable RLS on all tables
ALTER TABLE public.data_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institution_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subfields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.researchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.researcher_identifiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.researcher_affiliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.researcher_field_mapping ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publication_authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.researcher_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ranking_methodology_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rankings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ranking_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recognitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_quality_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- Public read access for published research intelligence tables
CREATE POLICY "Public read data_sources" ON public.data_sources FOR SELECT USING (true);
CREATE POLICY "Public read institutions" ON public.institutions FOR SELECT USING (true);
CREATE POLICY "Public read institution_aliases" ON public.institution_aliases FOR SELECT USING (true);
CREATE POLICY "Public read fields" ON public.fields FOR SELECT USING (true);
CREATE POLICY "Public read subfields" ON public.subfields FOR SELECT USING (true);
CREATE POLICY "Public read researchers" ON public.researchers FOR SELECT USING (true);
CREATE POLICY "Public read researcher_identifiers" ON public.researcher_identifiers FOR SELECT USING (true);
CREATE POLICY "Public read researcher_affiliations" ON public.researcher_affiliations FOR SELECT USING (true);
CREATE POLICY "Public read researcher_field_mapping" ON public.researcher_field_mapping FOR SELECT USING (true);
CREATE POLICY "Public read publications" ON public.publications FOR SELECT USING (true);
CREATE POLICY "Public read publication_authors" ON public.publication_authors FOR SELECT USING (true);
CREATE POLICY "Public read researcher_metrics" ON public.researcher_metrics FOR SELECT USING (true);
CREATE POLICY "Public read methodology" ON public.ranking_methodology_versions FOR SELECT USING (true);
CREATE POLICY "Public read rankings" ON public.rankings FOR SELECT USING (true);
CREATE POLICY "Public read ranking_results" ON public.ranking_results FOR SELECT USING (true);
CREATE POLICY "Public read recognitions" ON public.recognitions FOR SELECT USING (true);

-- Admin-only access on internal governance & audit tables
CREATE POLICY "Admin read admin_users" ON public.admin_users FOR SELECT USING (public.is_active_admin() OR user_id = auth.uid());
CREATE POLICY "Admin manage import_jobs" ON public.data_import_jobs FOR ALL USING (public.is_active_admin());
CREATE POLICY "Admin manage quality_checks" ON public.data_quality_checks FOR ALL USING (public.is_active_admin());
CREATE POLICY "Admin manage audit_logs" ON public.admin_audit_logs FOR ALL USING (public.is_active_admin());

-- Admin write policies on public directory tables (read remains public)
CREATE POLICY "Admin write researchers" ON public.researchers FOR ALL USING (public.is_active_admin());
CREATE POLICY "Admin write institutions" ON public.institutions FOR ALL USING (public.is_active_admin());
CREATE POLICY "Admin write recognitions" ON public.recognitions FOR ALL USING (public.is_active_admin());
CREATE POLICY "Admin write ranking_results" ON public.ranking_results FOR ALL USING (public.is_active_admin());
