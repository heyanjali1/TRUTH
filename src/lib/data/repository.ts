import fs from "node:fs/promises";
import path from "node:path";
import { connection } from "next/server";
import { createPublicSupabaseClient, hasSupabaseEnv } from "@/lib/supabase/server";
import type {
  FieldSummary,
  Institution,
  PrototypeSnapshot,
  RecognitionNomination,
  Researcher,
  SnapshotMeta,
} from "@/lib/types";
import type { LandscapeMapResearcherRecord } from "./india-state-map";
import { slugify } from "@/lib/utils";

const OPENALEX_SNAPSHOT_FILE = path.join(
  process.cwd(),
  "data",
  "processed",
  "prototype_snapshot.json"
);
const SCOPUS_SNAPSHOT_FILE = path.join(
  process.cwd(),
  "data",
  "scopus_demo_snapshot.json"
);
const VALIDATION_FILE = path.join(
  process.cwd(),
  "data",
  "processed",
  "validation_report.json"
);
const SCOPUS_ACCESS_FILE = path.join(
  process.cwd(),
  "data",
  "scopus_api_access_report.json"
);

export function getConfiguredDataSource(): "scopus" | "openalex" {
  const configured = (process.env.RESEARCH_DATA_SOURCE || "scopus")
    .trim()
    .toLowerCase();
  return configured === "scopus" ? "scopus" : "openalex";
}

const snapshotCache = new Map<
  string,
  { snapshot: PrototypeSnapshot; mtimeMs: number }
>();

async function readSnapshotFile(
  filePath: string,
  sourceLabel: "Scopus" | "OpenAlex",
  backendTag: "scopus_snapshot" | "local_snapshot"
): Promise<PrototypeSnapshot> {
  try {
    const stat = await fs.stat(filePath);
    const cached = snapshotCache.get(filePath);
    if (cached && cached.mtimeMs === stat.mtimeMs) {
      return cached.snapshot;
    }
    const raw = await fs.readFile(filePath, "utf-8");
    const parsed = JSON.parse(raw) as PrototypeSnapshot;
    parsed.meta.storage_backend = backendTag;
    const instById = new Map<string, Institution>();
    for (const inst of parsed.institutions || []) {
      instById.set(inst.id, inst);
    }
    parsed.researchers = (parsed.researchers || []).map((r) => {
      if (r.current_affiliation?.verification_status === "verified") {
        const linkedInst = instById.get(r.institution_id);
        return {
          ...r,
          institution_name: r.current_affiliation.institution_name,
          institution_slug: linkedInst?.slug || r.institution_slug,
          city: r.current_affiliation.city || r.city,
          state: r.current_affiliation.state || r.state,
          country: r.current_affiliation.country || r.country,
        };
      }
      return r;
    });
    parsed.fields = (parsed.fields || []).map((f) => ({
      ...f,
      subfields:
        f.subfields ||
        (f as unknown as { top_subfields?: FieldSummary["subfields"] })
          .top_subfields ||
        [],
    }));
    snapshotCache.set(filePath, { snapshot: parsed, mtimeMs: stat.mtimeMs });
    return parsed;
  } catch {
    return {
      meta: {
        platform_name: "India Research Excellence Index",
        data_source: sourceLabel,
        source_license:
          sourceLabel === "Scopus"
            ? "Elsevier Developer API Key (Internal Management Demonstration Only)"
            : "CC0 Public Domain Metadata",
        scopus_status:
          sourceLabel === "Scopus"
            ? "Scopus snapshot not yet generated"
            : "Pending Commercial Licensing (Modular Adapter Ready)",
        methodology_version:
          sourceLabel === "Scopus"
            ? "v0.2-prototype-scopus"
            : "v0.1-prototype-openalex",
        is_preliminary_prototype: true,
        last_updated: new Date().toISOString(),
        storage_backend: backendTag,
        counts: { researchers: 0, institutions: 0, fields: 0, states: 0 },
      },
      institutions: [],
      fields: [],
      researchers: [],
    };
  }
}

/**
 * Loads the active dataset according to RESEARCH_DATA_SOURCE ('scopus' | 'openalex').
 * In 'scopus' mode, strictly reads data/scopus_demo_snapshot.json and never mixes
 * OpenAlex or Supabase OpenAlex records.
 */
export async function loadDataset(): Promise<PrototypeSnapshot> {
  await connection();
  const activeSource = getConfiguredDataSource();

  if (activeSource === "scopus") {
    return readSnapshotFile(SCOPUS_SNAPSHOT_FILE, "Scopus", "scopus_snapshot");
  }

  if (hasSupabaseEnv()) {
    const supabase = createPublicSupabaseClient();
    if (supabase) {
      try {
        const [{ count }, { data: instRows }, { data: fieldRows }, { data: subRows }] =
          await Promise.all([
            supabase.from("researchers").select("id", { count: "exact", head: true }),
            supabase.from("institutions").select("*").order("indexed_researchers_count", { ascending: false }),
            supabase.from("fields").select("*").order("researcher_count", { ascending: false }),
            supabase.from("subfields").select("*"),
          ]);

        if (count && count > 0 && instRows && fieldRows) {
          const allResearcherRows: Record<string, unknown>[] = [];
          const pageSize = 1000;
          for (let offset = 0; offset < count; offset += pageSize) {
            const { data: batch } = await supabase
              .from("researchers")
              .select(
                `
                *,
                institutions:primary_institution_id (id, name, slug, institution_type, city, state),
                fields:primary_field_slug (slug, name, domain),
                researcher_metrics (*),
                researcher_identifiers (identifier_type, identifier_value),
                ranking_results (overall_rank, field_rank, field_total, field_percentile, annual_momentum_rank, preliminary_score)
              `
              )
              .range(offset, offset + pageSize - 1);
            if (batch) allResearcherRows.push(...(batch as Record<string, unknown>[]));
          }

          const researchers: Researcher[] = allResearcherRows.map((row) => {
            const inst = (row.institutions || {}) as Record<string, unknown>;
            const fld = (row.fields || {}) as Record<string, unknown>;
            const met = (
              Array.isArray(row.researcher_metrics)
                ? row.researcher_metrics[0]
                : row.researcher_metrics || {}
            ) as Record<string, unknown>;
            const rank = (
              Array.isArray(row.ranking_results)
                ? row.ranking_results[0]
                : row.ranking_results || {}
            ) as Record<string, unknown>;
            const idents = (row.researcher_identifiers || []) as Array<{
              identifier_type: string;
              identifier_value: string;
            }>;

            const oaIdent = idents.find((i) => i.identifier_type === "openalex")?.identifier_value || null;
            const orcidIdent = idents.find((i) => i.identifier_type === "orcid")?.identifier_value || null;
            const scopusIdent = idents.find((i) => i.identifier_type === "scopus")?.identifier_value || null;

            return {
              id: String(row.id),
              slug: String(row.slug),
              openalex_id: oaIdent,
              orcid: orcidIdent,
              scopus_author_id: scopusIdent,
              full_name: String(row.full_name),
              alternative_names: (row.alternative_names as string[]) || [],
              institution_id: String(inst.id || row.primary_institution_id || ""),
              institution_name: String(inst.name || "Unknown Institution"),
              institution_slug: String(inst.slug || ""),
              institution_type: String(inst.institution_type || "Education"),
              city: String(row.city || inst.city || "Unspecified"),
              state: String(row.state || inst.state || "Unspecified"),
              primary_domain: String(row.primary_domain || fld.domain || "General"),
              primary_field: String(fld.name || "Multidisciplinary"),
              primary_subfield: String(row.primary_subfield_name || "General Science"),
              topics: (row.topics as Researcher["topics"]) || [],
              works_count: Number(met.works_count || 0),
              cited_by_count: Number(met.cited_by_count || 0),
              h_index: Number(met.h_index || 0),
              i10_index: Number(met.i10_index || 0),
              two_yr_mean_citedness: Number(met.two_yr_mean_citedness || 0),
              citations_per_publication: Number(met.citations_per_publication || 0),
              recent_5yr_works: Number(met.recent_5yr_works || 0),
              recent_5yr_citations: Number(met.recent_5yr_citations || 0),
              counts_by_year: (met.counts_by_year as Researcher["counts_by_year"]) || [],
              affiliations_history: [],
              top_works: [],
              preliminary_score: Number(rank.preliminary_score || 0),
              overall_rank: Number(rank.overall_rank || 999999),
              field_rank: Number(rank.field_rank || 999999),
              field_total: Number(rank.field_total || 1),
              field_percentile: Number(rank.field_percentile || 0),
              annual_momentum_rank: Number(rank.annual_momentum_rank || 999999),
              data_source: "OpenAlex (via Supabase PostgreSQL)",
              last_updated: String(row.last_updated || new Date().toISOString()),
              is_verified: Boolean(row.is_verified),
              is_featured: Boolean(row.is_featured),
            };
          });

          researchers.sort((a, b) => (a.overall_rank ?? 999999) - (b.overall_rank ?? 999999));

          const institutions: Institution[] = instRows.map((i: Record<string, unknown>) => ({
            id: String(i.id),
            slug: String(i.slug),
            openalex_id: i.openalex_id ? String(i.openalex_id) : null,
            ror_id: i.ror_id ? String(i.ror_id) : null,
            name: String(i.name),
            aliases: [],
            type: String(i.institution_type || "Education"),
            city: String(i.city || "Unspecified"),
            state: String(i.state || "Unspecified"),
            country_code: String(i.country_code || "IN"),
            latitude: i.latitude ? Number(i.latitude) : null,
            longitude: i.longitude ? Number(i.longitude) : null,
            works_count: Number(i.works_count || 0),
            cited_by_count: Number(i.cited_by_count || 0),
            h_index: Number(i.h_index || 0),
            i10_index: Number(i.i10_index || 0),
            two_yr_mean_citedness: Number(i.two_yr_mean_citedness || 0),
            homepage_url: i.homepage_url ? String(i.homepage_url) : null,
            indexed_researchers_count: Number(i.indexed_researchers_count || 0),
            cohort_citations_sum: Number(i.cohort_citations_sum || 0),
            top_fields: (i.top_fields as string[]) || [],
            data_source: "OpenAlex (via Supabase PostgreSQL)",
            last_updated: String(i.last_updated || new Date().toISOString()),
          }));

          const subByField = new Map<string, Array<{ name: string; slug: string; count: number }>>();
          for (const sf of (subRows || []) as Array<Record<string, unknown>>) {
            const fSlug = String(sf.field_slug);
            const list = subByField.get(fSlug) || [];
            list.push({
              name: String(sf.name),
              slug: slugify(String(sf.name)),
              count: Number(sf.researcher_count || 0),
            });
            subByField.set(fSlug, list);
          }

          const fields: FieldSummary[] = fieldRows.map((f: Record<string, unknown>) => ({
            slug: String(f.slug),
            name: String(f.name),
            domain: String(f.domain),
            researcher_count: Number(f.researcher_count || 0),
            total_citations: Number(f.total_citations || 0),
            total_works: Number(f.total_works || 0),
            avg_h_index: Number(f.avg_h_index || 0),
            subfields: (subByField.get(String(f.slug)) || []).sort((a, b) => b.count - a.count),
          }));

          const statesCount = new Set(
            researchers.map((r) => r.state).filter((s) => s !== "Unspecified")
          ).size;

          return {
            meta: {
              platform_name: "India Research Excellence Index",
              data_source: "OpenAlex",
              source_license: "CC0 Public Domain Metadata",
              scopus_status: "Pending Commercial Licensing (Modular Adapter Ready)",
              methodology_version: "v0.1-prototype-openalex",
              is_preliminary_prototype: true,
              last_updated: researchers[0]?.last_updated || new Date().toISOString(),
              storage_backend: "supabase",
              counts: {
                researchers: researchers.length,
                institutions: institutions.length,
                fields: fields.length,
                states: statesCount,
              },
            },
            institutions,
            fields,
            researchers,
          };
        }
      } catch (err) {
        console.warn("Supabase read failed, falling back to local snapshot:", err);
      }
    }
  }

  return readSnapshotFile(OPENALEX_SNAPSHOT_FILE, "OpenAlex", "local_snapshot");
}

export async function getSnapshotMeta(): Promise<SnapshotMeta> {
  const data = await loadDataset();
  return data.meta;
}

export interface ResearcherQueryParams {
  q?: string;
  institution?: string;
  field?: string;
  subfield?: string;
  state?: string;
  sort?: "score" | "citations" | "h_index" | "works" | "recent_citations" | "recent_works" | "cpp";
  category?: "career" | "annual";
  page?: number;
  pageSize?: number;
}

export async function queryResearchers(params: ResearcherQueryParams = {}) {
  const data = await loadDataset();
  const isScopus = data.meta.data_source === "Scopus";
  const q = (params.q || "").trim().toLowerCase();
  const institutionFilter = (params.institution || "").trim().toLowerCase();
  const fieldFilter = (params.field || "").trim().toLowerCase();
  const subfieldFilter = (params.subfield || "").trim().toLowerCase();
  const stateFilter = (params.state || "").trim().toLowerCase();
  const category = params.category === "annual" ? "annual" : "career";
  const defaultAnnualSort = isScopus ? "recent_works" : "recent_citations";
  const sort = params.sort || (category === "annual" ? defaultAnnualSort : "score");
  const pageSize = Math.min(Math.max(params.pageSize || 25, 5), 100);
  const page = Math.max(params.page || 1, 1);

  const instAliasMap = new Map<string, string[]>();
  for (const inst of data.institutions) {
    instAliasMap.set(
      inst.id,
      [inst.name, ...inst.aliases].map((s) => s.toLowerCase())
    );
  }

  let filtered = data.researchers.filter((r) => {
    if (q) {
      const aliases = instAliasMap.get(r.institution_id) || [r.institution_name.toLowerCase()];
      const matchesQuery =
        r.full_name.toLowerCase().includes(q) ||
        r.alternative_names.some((n) => n.toLowerCase().includes(q)) ||
        r.institution_name.toLowerCase().includes(q) ||
        aliases.some((a) => a.includes(q)) ||
        r.primary_field.toLowerCase().includes(q) ||
        r.primary_subfield.toLowerCase().includes(q) ||
        (r.openalex_id && r.openalex_id.toLowerCase().includes(q)) ||
        (r.scopus_author_id && r.scopus_author_id.toLowerCase().includes(q)) ||
        (r.orcid && r.orcid.toLowerCase().includes(q));
      if (!matchesQuery) return false;
    }

    if (institutionFilter && institutionFilter !== "all") {
      if (
        r.institution_slug.toLowerCase() !== institutionFilter &&
        r.institution_id.toLowerCase() !== institutionFilter &&
        r.institution_name.toLowerCase() !== institutionFilter
      ) {
        return false;
      }
    }

    if (fieldFilter && fieldFilter !== "all") {
      if (
        slugify(r.primary_field) !== fieldFilter &&
        r.primary_field.toLowerCase() !== fieldFilter
      ) {
        return false;
      }
    }

    if (subfieldFilter && subfieldFilter !== "all") {
      if (
        slugify(r.primary_subfield) !== subfieldFilter &&
        r.primary_subfield.toLowerCase() !== subfieldFilter
      ) {
        return false;
      }
    }

    if (stateFilter && stateFilter !== "all") {
      if (r.state.toLowerCase() !== stateFilter) return false;
    }

    return true;
  });

  filtered = [...filtered].sort((a, b) => {
    switch (sort) {
      case "citations":
        return b.cited_by_count - a.cited_by_count;
      case "h_index":
        return b.h_index - a.h_index || b.cited_by_count - a.cited_by_count;
      case "works":
        return b.works_count - a.works_count;
      case "recent_works":
        return b.recent_5yr_works - a.recent_5yr_works || (b.recent_pubyear_citations ?? 0) - (a.recent_pubyear_citations ?? 0);
      case "recent_citations":
        if (isScopus) {
          return b.recent_5yr_works - a.recent_5yr_works || b.cited_by_count - a.cited_by_count;
        }
        return (b.recent_5yr_citations ?? 0) - (a.recent_5yr_citations ?? 0);
      case "cpp":
        return (b.citations_per_publication ?? -1) - (a.citations_per_publication ?? -1);
      case "score":
      default: {
        const aScore = a.preliminary_score ?? -1;
        const bScore = b.preliminary_score ?? -1;
        if (bScore !== aScore) return bScore - aScore;
        return (a.overall_rank ?? 999999) - (b.overall_rank ?? 999999) || b.h_index - a.h_index;
      }
    }
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);

  const states = Array.from(
    new Set(
      data.researchers
        .filter((r) => (r.country ?? "India") === "India")
        .map((r) => r.state)
        .filter((s) => s !== "Unspecified")
    )
  ).sort();

  const subfields = Array.from(
    new Set(
      data.researchers
        .filter((r) =>
          fieldFilter && fieldFilter !== "all"
            ? slugify(r.primary_field) === fieldFilter ||
              r.primary_field.toLowerCase() === fieldFilter
            : true
        )
        .map((r) => r.primary_subfield)
    )
  ).sort();

  return {
    meta: data.meta,
    items,
    total,
    page: safePage,
    pageSize,
    totalPages,
    filters: {
      institutions: data.institutions.map((i) => ({
        id: i.id,
        slug: i.slug,
        name: i.name,
        state: i.state,
        count: i.indexed_researchers_count,
      })),
      fields: data.fields.map((f) => ({
        slug: f.slug,
        name: f.name,
        count: f.researcher_count,
      })),
      subfields,
      states,
    },
  };
}

export async function getResearcherBySlugOrId(slugOrId: string) {
  const data = await loadDataset();
  const normalized = slugOrId.toLowerCase();
  const researcher = data.researchers.find(
    (r) =>
      r.slug.toLowerCase() === normalized ||
      r.id.toLowerCase() === normalized ||
      (r.openalex_id && r.openalex_id.toLowerCase() === normalized) ||
      (r.scopus_author_id && r.scopus_author_id.toLowerCase() === normalized)
  );
  if (!researcher) return null;

  const institution =
    data.institutions.find((i) => i.id === researcher.institution_id) || null;

  const sameFieldPeers = data.researchers
    .filter((r) => r.primary_field === researcher.primary_field && r.id !== researcher.id)
    .slice(0, 5);

  const sameInstitutionPeers = data.researchers
    .filter((r) => r.institution_id === researcher.institution_id && r.id !== researcher.id)
    .slice(0, 5);

  const recognitions = derivePreliminaryRecognitions(data.researchers).filter(
    (rec) => rec.researcher_id === researcher.id
  );

  return {
    meta: data.meta,
    researcher,
    institution,
    sameFieldPeers,
    sameInstitutionPeers,
    recognitions,
  };
}

export interface InstitutionQueryParams {
  q?: string;
  state?: string;
  type?: string;
  sort?: "researchers" | "citations" | "h_index" | "works";
}

export async function queryInstitutions(params: InstitutionQueryParams = {}) {
  const data = await loadDataset();
  const q = (params.q || "").trim().toLowerCase();
  const stateFilter = (params.state || "").trim().toLowerCase();
  const typeFilter = (params.type || "").trim().toLowerCase();
  const sort = params.sort || "researchers";

  let items = data.institutions.filter((inst) => {
    if (q) {
      const matches =
        inst.name.toLowerCase().includes(q) ||
        inst.city.toLowerCase().includes(q) ||
        inst.state.toLowerCase().includes(q) ||
        inst.aliases.some((a) => a.toLowerCase().includes(q));
      if (!matches) return false;
    }
    if (stateFilter && stateFilter !== "all" && inst.state.toLowerCase() !== stateFilter) {
      return false;
    }
    if (typeFilter && typeFilter !== "all" && inst.type.toLowerCase() !== typeFilter) {
      return false;
    }
    return true;
  });

  items = [...items].sort((a, b) => {
    switch (sort) {
      case "citations":
        return (b.cited_by_count ?? b.cohort_citations_sum) - (a.cited_by_count ?? a.cohort_citations_sum);
      case "h_index":
        return (b.h_index ?? 0) - (a.h_index ?? 0) || b.cohort_citations_sum - a.cohort_citations_sum;
      case "works":
        return (b.works_count ?? b.cohort_works_sum ?? 0) - (a.works_count ?? a.cohort_works_sum ?? 0);
      case "researchers":
      default:
        return b.indexed_researchers_count - a.indexed_researchers_count || b.cohort_citations_sum - a.cohort_citations_sum;
    }
  });

  const states = Array.from(
    new Set(
      data.institutions
        .filter((i) => i.country_code === "IN" || i.country === "India")
        .map((i) => i.state)
        .filter((s) => s !== "Unspecified")
    )
  ).sort();
  const types = Array.from(new Set(data.institutions.map((i) => i.type))).sort();

  return {
    meta: data.meta,
    items,
    total: items.length,
    states,
    types,
  };
}

export async function getInstitutionBySlugOrId(slugOrId: string) {
  const data = await loadDataset();
  const normalized = slugOrId.toLowerCase();
  const institution = data.institutions.find(
    (i) =>
      i.slug.toLowerCase() === normalized ||
      i.id.toLowerCase() === normalized ||
      (i.openalex_id && i.openalex_id.toLowerCase() === normalized) ||
      (i.scopus_affiliation_id && i.scopus_affiliation_id.toLowerCase() === normalized)
  );
  if (!institution) return null;

  const researchers = data.researchers
    .filter((r) => r.institution_id === institution.id)
    .sort((a, b) => (a.overall_rank ?? 999999) - (b.overall_rank ?? 999999) || b.h_index - a.h_index);

  const fieldCounts = new Map<string, { name: string; count: number; citations: number }>();
  const yearMap = new Map<number, { year: number; works: number; citations: number | null }>();
  const hasCitationsSeries = researchers.some((r) =>
    r.counts_by_year.some((cy) => cy.cited_by_count !== null)
  );

  for (const r of researchers) {
    const existing = fieldCounts.get(r.primary_field) || {
      name: r.primary_field,
      count: 0,
      citations: 0,
    };
    existing.count += 1;
    existing.citations += r.cited_by_count;
    fieldCounts.set(r.primary_field, existing);

    for (const cy of r.counts_by_year) {
      const y = yearMap.get(cy.year) || {
        year: cy.year,
        works: 0,
        citations: hasCitationsSeries ? 0 : null,
      };
      y.works += cy.works_count;
      if (hasCitationsSeries && cy.cited_by_count !== null) {
        y.citations = (y.citations ?? 0) + cy.cited_by_count;
      }
      yearMap.set(cy.year, y);
    }
  }

  const fieldBreakdown = Array.from(fieldCounts.values()).sort((a, b) => b.count - a.count);
  const yearlyTrends = Array.from(yearMap.values()).sort((a, b) => a.year - b.year);

  return {
    meta: data.meta,
    institution,
    researchers,
    fieldBreakdown,
    yearlyTrends,
  };
}

export async function getFieldsSummary() {
  const data = await loadDataset();
  return {
    meta: data.meta,
    fields: data.fields,
  };
}

export async function getFieldDetail(slug: string) {
  const data = await loadDataset();
  const field = data.fields.find((f) => f.slug === slug.toLowerCase());
  if (!field) return null;

  const researchers = data.researchers
    .filter((r) => slugify(r.primary_field) === field.slug)
    .sort((a, b) => (a.field_rank ?? 999999) - (b.field_rank ?? 999999) || b.h_index - a.h_index);

  const hasCitationsSeries = researchers.some((r) =>
    r.counts_by_year.some((cy) => cy.cited_by_count !== null)
  );
  const yearMap = new Map<number, { year: number; works: number; citations: number | null }>();
  for (const r of researchers) {
    for (const cy of r.counts_by_year) {
      const y = yearMap.get(cy.year) || {
        year: cy.year,
        works: 0,
        citations: hasCitationsSeries ? 0 : null,
      };
      y.works += cy.works_count;
      if (hasCitationsSeries && cy.cited_by_count !== null) {
        y.citations = (y.citations ?? 0) + cy.cited_by_count;
      }
      yearMap.set(cy.year, y);
    }
  }

  return {
    meta: data.meta,
    field,
    researchers,
    yearlyTrends: Array.from(yearMap.values()).sort((a, b) => a.year - b.year),
  };
}

export async function getLandscapeAnalytics() {
  const data = await loadDataset();

  const mapRecords: LandscapeMapResearcherRecord[] = [];
  const stateMap = new Map<
    string,
    { state: string; researchers: number; institutions: Set<string>; citations: number }
  >();
  for (const r of data.researchers) {
    if ((r.country ?? "India") !== "India") continue;
    mapRecords.push({
      id: r.id,
      slug: r.slug,
      full_name: r.full_name,
      state: r.state,
      city: r.city,
      institution_id: r.institution_id,
      institution_name: r.institution_name,
      institution_slug: r.institution_slug,
      primary_field: r.primary_field,
      h_index: r.h_index,
      cited_by_count: r.cited_by_count,
      preliminary_score: r.preliminary_score,
      overall_rank: r.overall_rank,
    });
    const entry = stateMap.get(r.state) || {
      state: r.state,
      researchers: 0,
      institutions: new Set<string>(),
      citations: 0,
    };
    entry.researchers += 1;
    entry.institutions.add(r.institution_id);
    entry.citations += r.cited_by_count;
    stateMap.set(r.state, entry);
  }

  const byState = Array.from(stateMap.values())
    .map((s) => ({
      state: s.state,
      researchers: s.researchers,
      institutions: s.institutions.size,
      citations: s.citations,
    }))
    .sort((a, b) => b.researchers - a.researchers);

  const hasCitationsSeries = data.researchers.some((r) =>
    r.counts_by_year.some((cy) => cy.cited_by_count !== null)
  );
  const yearMap = new Map<number, { year: number; works: number; citations: number | null }>();
  for (const r of data.researchers) {
    for (const cy of r.counts_by_year) {
      const y = yearMap.get(cy.year) || {
        year: cy.year,
        works: 0,
        citations: hasCitationsSeries ? 0 : null,
      };
      y.works += cy.works_count;
      if (hasCitationsSeries && cy.cited_by_count !== null) {
        y.citations = (y.citations ?? 0) + cy.cited_by_count;
      }
      yearMap.set(cy.year, y);
    }
  }
  const yearlyTrends = Array.from(yearMap.values())
    .sort((a, b) => a.year - b.year)
    .filter((y) => y.year >= 2016);

  const scoreBrackets = [
    { label: "90 – 100 (Prototype Top Tier)", count: 0 },
    { label: "75 – 89.9 (High Impact)", count: 0 },
    { label: "50 – 74.9 (Established)", count: 0 },
    { label: "Below 50 / Unranked Small Cohort", count: 0 },
  ];
  for (const r of data.researchers) {
    if (r.preliminary_score === null || r.preliminary_score < 50) scoreBrackets[3].count += 1;
    else if (r.preliminary_score >= 90) scoreBrackets[0].count += 1;
    else if (r.preliminary_score >= 75) scoreBrackets[1].count += 1;
    else scoreBrackets[2].count += 1;
  }

  return {
    meta: data.meta,
    byState,
    byField: data.fields,
    topInstitutions: data.institutions.slice(0, 15),
    yearlyTrends,
    scoreBrackets,
    mapRecords,
  };
}

export function derivePreliminaryRecognitions(researchers: Researcher[]): RecognitionNomination[] {
  if (!researchers.length) return [];
  const results: RecognitionNomination[] = [];
  const isScopus = researchers[0]?.data_source === "Scopus";

  // 1. Career-Long Excellence candidates (ranked researchers first)
  const careerPool = researchers.filter((r) => r.preliminary_score !== null);
  for (const r of (careerPool.length ? careerPool : researchers).slice(0, 6)) {
    results.push({
      id: `rec-career-${r.id}`,
      researcher_id: r.id,
      researcher_name: r.full_name,
      institution_name: r.institution_name,
      field: r.primary_field,
      category: "Career-Long Excellence",
      cycle_year: 2026,
      status: "Candidate",
      rationale:
        r.preliminary_score !== null
          ? `Preliminary composite score ${r.preliminary_score} with h-index ${r.h_index} and ${r.cited_by_count.toLocaleString("en-IN")} total citations.`
          : `h-index ${r.h_index} and ${r.cited_by_count.toLocaleString("en-IN")} total citations.`,
    });
  }

  // 2. Annual / Recent Momentum candidates
  const annual = [...researchers]
    .sort((a, b) =>
      isScopus
        ? b.recent_5yr_works - a.recent_5yr_works || (b.recent_pubyear_citations ?? 0) - (a.recent_pubyear_citations ?? 0)
        : (b.recent_5yr_citations ?? 0) - (a.recent_5yr_citations ?? 0)
    )
    .slice(0, 6);
  for (const r of annual) {
    results.push({
      id: `rec-annual-${r.id}`,
      researcher_id: r.id,
      researcher_name: r.full_name,
      institution_name: r.institution_name,
      field: r.primary_field,
      category: "Annual Momentum",
      cycle_year: 2026,
      status: "Candidate",
      rationale: isScopus
        ? `${r.recent_5yr_works.toLocaleString("en-IN")} Scopus-indexed works published across 2021–2025.`
        : `${(r.recent_5yr_citations ?? 0).toLocaleString("en-IN")} citations accrued across recent window.`,
    });
  }

  // 3. Field Excellence (top 1 from top 6 reliable fields)
  const fieldTop = new Set<string>();
  for (const r of researchers) {
    if (r.field_rank !== 1) continue;
    if (fieldTop.has(r.primary_field)) continue;
    fieldTop.add(r.primary_field);
    results.push({
      id: `rec-field-${r.id}`,
      researcher_id: r.id,
      researcher_name: r.full_name,
      institution_name: r.institution_name,
      field: r.primary_field,
      category: "Field Excellence",
      cycle_year: 2026,
      status: "Candidate",
      rationale: `Rank #1 in preliminary ${r.primary_field} cohort (n=${r.field_total}).`,
    });
    if (fieldTop.size >= 6) break;
  }

  // 4. Emerging Excellence
  const emerging = [...researchers]
    .filter((r) => r.works_count >= 15 && r.works_count <= 200)
    .sort((a, b) =>
      isScopus
        ? (b.citations_per_publication ?? 0) - (a.citations_per_publication ?? 0)
        : (b.two_yr_mean_citedness ?? 0) - (a.two_yr_mean_citedness ?? 0)
    )
    .slice(0, 6);
  for (const r of emerging) {
    results.push({
      id: `rec-emerging-${r.id}`,
      researcher_id: r.id,
      researcher_name: r.full_name,
      institution_name: r.institution_name,
      field: r.primary_field,
      category: "Emerging Excellence",
      cycle_year: 2026,
      status: "Candidate",
      rationale: isScopus
        ? `${(r.citations_per_publication ?? 0).toFixed(1)} citations/publication across ${r.works_count} Scopus works.`
        : `2-year mean citedness of ${r.two_yr_mean_citedness ?? "—"} across ${r.works_count} indexed works.`,
    });
  }

  return results;
}

export async function getValidationReport() {
  if (getConfiguredDataSource() === "scopus") {
    try {
      const [snap, accessRaw] = await Promise.all([
        loadDataset(),
        fs.readFile(SCOPUS_ACCESS_FILE, "utf-8").catch(() => null),
      ]);
      const access = accessRaw ? JSON.parse(accessRaw) : null;
      const orcidCount = snap.researchers.filter((r) => Boolean(r.orcid)).length;
      const n = snap.researchers.length;
      const mappedStateCount = snap.researchers.filter((r) => r.state !== "Unspecified").length;
      return {
        generated_at: snap.meta.last_updated,
        providers: {
          scopus: {
            available: true,
            reason: snap.meta.scopus_status,
            endpoints: access?.endpoint_tests?.filter((e: { accessible: boolean }) => e.accessible)?.length ?? 5,
          },
          openalex: {
            available: false,
            reason: "Disabled in active RESEARCH_DATA_SOURCE=scopus mode (backup preserved).",
          },
        },
        summary: {
          unique_researchers_stored: n,
          active_institutions_stored: snap.institutions.length,
          orcid_coverage_pct: n ? Math.round((orcidCount / n) * 1000) / 10 : 0,
          state_coverage_pct: n ? Math.round((mappedStateCount / n) * 1000) / 10 : 0,
        },
        quality_flags: {
          potential_same_name_institution_collisions: [],
          orcid_multi_id_collisions: {},
        },
      };
    } catch {
      return null;
    }
  }

  try {
    const raw = await fs.readFile(VALIDATION_FILE, "utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
