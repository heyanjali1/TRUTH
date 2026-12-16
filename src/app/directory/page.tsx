import Link from "next/link";
import React, { Suspense } from "react";
import type { Metadata } from "next";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { queryResearchers, type ResearcherQueryParams } from "@/lib/data/repository";
import { DirectoryFilters } from "@/components/DirectoryFilters";
import { DirectoryTableClient } from "@/components/DirectoryTableClient";
import { PrototypeBanner } from "@/components/PrototypeBanner";
import { formatNumber } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Scientist Directory",
  description:
    "Searchable directory of researchers affiliated with Indian universities and research institutions.",
};

function buildPageHref(
  params: Record<string, string | undefined>,
  targetPage: number
) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v && v !== "all") sp.set(k, v);
  });
  sp.set("page", String(targetPage));
  return `/directory?${sp.toString()}`;
}

async function DirectoryContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const pick = (key: string) => {
    const v = sp[key];
    return Array.isArray(v) ? v[0] : v;
  };

  const q = pick("q") || "";
  const institution = pick("institution") || "all";
  const field = pick("field") || "all";
  const subfield = pick("subfield") || "all";
  const state = pick("state") || "all";
  const category = (pick("category") === "annual" ? "annual" : "career") as
    | "career"
    | "annual";
  const sort = (pick("sort") ||
    (category === "annual" ? "recent_citations" : "score")) as NonNullable<
    ResearcherQueryParams["sort"]
  >;
  const page = Number(pick("page") || "1") || 1;

  const result = await queryResearchers({
    q,
    institution,
    field,
    subfield,
    state,
    sort,
    category,
    page,
    pageSize: 25,
  });

  const baseQueryParams = {
    q: q || undefined,
    institution,
    field,
    subfield,
    state,
    sort,
    category,
  };

  const rowItems = result.items.map((r) => ({
    id: r.id,
    slug: r.slug,
    full_name: r.full_name,
    scopus_author_id: r.scopus_author_id,
    openalex_id: r.openalex_id,
    orcid: r.orcid,
    institution_name: r.institution_name,
    institution_slug: r.institution_slug,
    city: r.city,
    state: r.state,
    primary_field: r.primary_field,
    primary_subfield: r.primary_subfield,
    h_index: r.h_index,
    cited_by_count: r.cited_by_count,
    recent_5yr_citations: r.recent_5yr_citations,
    recent_pubyear_citations: r.recent_pubyear_citations,
    works_count: r.works_count,
    recent_5yr_works: r.recent_5yr_works,
    preliminary_score: r.preliminary_score,
    overall_rank: r.overall_rank,
    annual_momentum_rank: r.annual_momentum_rank,
    data_source: r.data_source,
    affiliation_verification_status: r.affiliation_verification_status,
  }));

  return (
    <div className="space-y-6">
      <div className="rise-item flex flex-col sm:flex-row sm:items-end justify-between gap-4" style={{ "--i": 0 } as React.CSSProperties}>
        <div>
          <div className="mono-label text-[var(--amber)]">
            Evaluation Cycle 2026 · Prototype Directory
          </div>
          <h1 className="text-[clamp(28px,4vw,44px)] font-light tracking-[-0.04em] leading-tight text-[var(--text)] mt-1">
            Indian Scientist Directory
          </h1>
          <p className="text-sm text-[var(--text2)] mt-1">
            Showing{" "}
            <strong className="font-mono text-[var(--text)]">
              {formatNumber(result.total)}
            </strong>{" "}
            {result.meta.data_source} profiles across{" "}
            <strong className="font-mono text-[var(--text)]">
              {formatNumber(result.filters.institutions.length)}
            </strong>{" "}
            institutions. Click any row to open the profile panel.
          </p>
        </div>

        <Link
          href="/rankings"
          className="irei-btn-ghost inline-flex items-center px-4 py-2 text-xs font-medium shrink-0"
        >
          View Preliminary Rankings →
        </Link>
      </div>

      <div className="rise-item" style={{ "--i": 1 } as React.CSSProperties}>
        <PrototypeBanner
          dataSource={result.meta.data_source}
          lastUpdated={result.meta.last_updated}
          message={`Search by researcher name, institutional alias, field, sub-field, ${
            result.meta.data_source === "Scopus" ? "Scopus AU-ID" : "OpenAlex ID"
          }, or ORCID. Metrics represent ${result.meta.data_source} API snapshots.`}
        />
      </div>

      <div className="rise-item" style={{ "--i": 2 } as React.CSSProperties}>
        <DirectoryFilters
          basePath="/directory"
          dataSource={result.meta.data_source}
          initialValues={{
            q,
            institution,
            field,
            subfield,
            state,
            sort,
            category,
          }}
          institutions={result.filters.institutions}
          fields={result.filters.fields}
          subfields={result.filters.subfields}
          states={result.filters.states}
        />
      </div>

      <div className="irei-card rise-item overflow-hidden" style={{ "--i": 3 } as React.CSSProperties}>
        <DirectoryTableClient items={rowItems} category={category} />

        {/* Pagination */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--bg-2)] px-4 py-3 text-xs text-[var(--text2)]">
          <div>
            Page <strong className="font-mono text-[var(--text)]">{result.page}</strong> of{" "}
            <strong className="font-mono text-[var(--text)]">{result.totalPages}</strong> (
            {formatNumber(result.total)} researchers)
          </div>
          <div className="flex items-center gap-2">
            {result.page > 1 ? (
              <Link
                href={buildPageHref(baseQueryParams, result.page - 1)}
                className="irei-btn-ghost inline-flex items-center gap-1 px-3 py-1.5 font-medium"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-3 py-1.5 text-[var(--text2)] opacity-60">
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </span>
            )}

            {result.page < result.totalPages ? (
              <Link
                href={buildPageHref(baseQueryParams, result.page + 1)}
                className="irei-btn-ghost inline-flex items-center gap-1 px-3 py-1.5 font-medium"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-3 py-1.5 text-[var(--text2)] opacity-60">
                Next <ChevronRight className="h-3.5 w-3.5" />
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DirectoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-[var(--text2)]">
          Loading scientist directory...
        </div>
      }
    >
      <DirectoryContent searchParams={searchParams} />
    </Suspense>
  );
}
