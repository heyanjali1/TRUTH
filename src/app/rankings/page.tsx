import Link from "next/link";
import React, { Suspense } from "react";
import type { Metadata } from "next";
import { ChevronLeft, ChevronRight, Scale } from "lucide-react";
import { queryResearchers, type ResearcherQueryParams } from "@/lib/data/repository";
import { DirectoryFilters } from "@/components/DirectoryFilters";
import { RankingsFormulaBar } from "@/components/RankingsFormulaBar";
import { RankingsTableClient } from "@/components/RankingsTableClient";
import { TablePageSkeleton } from "@/components/Skeletons";
import { PrototypeBanner } from "@/components/PrototypeBanner";
import { formatNumber } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Preliminary Rankings",
  description:
    "Preliminary field-aware prototype rankings of researchers affiliated with Indian institutions.",
};

function buildRankHref(
  params: Record<string, string | undefined>,
  targetPage: number
) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v && v !== "all") sp.set(k, v);
  });
  sp.set("page", String(targetPage));
  return `/rankings?${sp.toString()}`;
}

async function RankingsContent({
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

  const baseParams = {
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
    institution_name: r.institution_name,
    institution_slug: r.institution_slug,
    state: r.state,
    primary_field: r.primary_field,
    primary_subfield: r.primary_subfield,
    h_index: r.h_index,
    cited_by_count: r.cited_by_count,
    recent_5yr_citations: r.recent_5yr_citations,
    recent_5yr_works: r.recent_5yr_works,
    works_count: r.works_count,
    citations_per_publication: r.citations_per_publication,
    preliminary_score: r.preliminary_score,
    overall_rank: r.overall_rank,
    field_rank: r.field_rank,
    field_total: r.field_total,
    annual_momentum_rank: r.annual_momentum_rank,
    data_source: r.data_source,
  }));

  return (
    <div className="space-y-6">
      <div
        className="rise-item flex flex-col lg:flex-row lg:items-end justify-between gap-4"
        style={{ "--i": 0 } as React.CSSProperties}
      >
        <div>
          <span className="inline-flex items-center rounded-full border border-[var(--amber)]/30 bg-[var(--amber-l)] px-3 py-0.5 font-mono text-[11px] uppercase tracking-wider text-[var(--amber)]">
            Preliminary Prototype Framework · {result.meta.methodology_version}
          </span>
          <h1 className="text-[clamp(28px,4vw,44px)] font-light tracking-[-0.04em] leading-tight text-[var(--text)] mt-2">
            {result.meta.data_source === "Scopus"
              ? "Preliminary Scopus-Based Researcher Rankings"
              : "Indian Research Excellence Rankings (Prototype)"}
          </h1>
          <p className="text-sm text-[var(--text2)] mt-1 max-w-3xl">
            Transparent, field-normalized preliminary rankings constructed from{" "}
            {formatNumber(result.meta.counts.researchers)} {result.meta.data_source}{" "}
            researcher records across {formatNumber(result.meta.counts.institutions)} institutions.
          </p>
        </div>

        {/* Category Switcher */}
        <div className="inline-flex rounded-full border border-[var(--border-strong)] bg-[var(--white)] p-1 shrink-0">
          <Link
            href="/rankings?category=career&sort=score"
            className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${
              category === "career"
                ? "bg-[var(--blue)] text-[var(--white)] font-semibold"
                : "text-[var(--text2)] hover:text-[var(--text)]"
            }`}
          >
            Career-Long Composite
          </Link>
          <Link
            href={
              result.meta.data_source === "Scopus"
                ? "/rankings?category=annual&sort=recent_works"
                : "/rankings?category=annual&sort=recent_citations"
            }
            className={`rounded-full px-4 py-1.5 text-xs font-medium transition-colors ${
              category === "annual"
                ? "bg-[var(--blue)] text-[var(--white)] font-semibold"
                : "text-[var(--text2)] hover:text-[var(--text)]"
            }`}
          >
            {result.meta.data_source === "Scopus"
              ? "5-Year Output (2021–2025)"
              : "Annual / 5Y Momentum"}
          </Link>
        </div>
      </div>

      {/* Preliminary Scoring Formula Card */}
      <div
        className="irei-card rise-item p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
        style={{ "--i": 1 } as React.CSSProperties}
      >
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <Scale className="h-5 w-5 text-[var(--blue)] mt-0.5 shrink-0" />
          <div className="text-xs text-[var(--text2)] space-y-1.5 flex-1 min-w-0">
            <RankingsFormulaBar dataSource={result.meta.data_source} />
            <div className="font-semibold text-[var(--text)]">
              Preliminary Prototype Scoring Formula (Field-Normalized 0–100)
            </div>
            <p>
              {result.meta.data_source === "Scopus" ? (
                <>
                  45% Within-Field Calculated h-index Percentile · 35% Within-Field
                  Log(Citations) Percentile · 10% 2021–2025 Works Percentile · 10%
                  Capped Citations/Paper Percentile (cohorts n &lt; 3 unranked).
                  Preliminary Scopus prototype —{" "}
                  <strong className="text-[var(--text)]">not</strong> an official Scopus or Stanford/Elsevier Top 2% list.
                </>
              ) : (
                <>
                  40% Within-Field h-index Percentile · 35% Within-Field Log(Citations)
                  Percentile · 15% 5-Year Citation Velocity Percentile · 10% Capped
                  Citations/Paper Percentile. This is a prototype model and{" "}
                  <strong className="text-[var(--text)]">not</strong> an official Top 1% or Top 2% national ranking.
                </>
              )}
            </p>
          </div>
        </div>
        <Link
          href="/methodology"
          className="irei-btn-ghost shrink-0 px-4 py-2 text-xs font-medium"
        >
          Full Methodology →
        </Link>
      </div>

      <div className="rise-item" style={{ "--i": 2 } as React.CSSProperties}>
        <PrototypeBanner
          dataSource={result.meta.data_source}
          lastUpdated={result.meta.last_updated}
          title="Prototype Ranking Disclaimer"
          message="Rankings compare researchers within the sampled prototype cohort only. Selecting a Research Field below shows within-field ranks alongside overall prototype rank."
        />
      </div>

      <div className="rise-item" style={{ "--i": 3 } as React.CSSProperties}>
        <DirectoryFilters
          basePath="/rankings"
          showCategory={false}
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

      <div className="irei-card rise-item overflow-hidden" style={{ "--i": 4 } as React.CSSProperties}>
        <RankingsTableClient
          items={rowItems}
          category={category}
          activeSort={sort}
          baseParams={baseParams}
        />

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--bg-2)] px-4 py-3 text-xs text-[var(--text2)]">
          <div>
            Page <strong className="font-mono text-[var(--text)]">{result.page}</strong> of{" "}
            <strong className="font-mono text-[var(--text)]">{result.totalPages}</strong> (
            {formatNumber(result.total)} ranked records)
          </div>
          <div className="flex items-center gap-2">
            {result.page > 1 ? (
              <Link
                href={buildRankHref(baseParams, result.page - 1)}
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
                href={buildRankHref(baseParams, result.page + 1)}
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

export default function RankingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<TablePageSkeleton hasFormulaCard hasBanner />}>
      <RankingsContent searchParams={searchParams} />
    </Suspense>
  );
}
