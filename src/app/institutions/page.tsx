import Link from "next/link";
import React, { Suspense } from "react";
import type { Metadata } from "next";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  queryInstitutions,
  type InstitutionQueryParams,
} from "@/lib/data/repository";
import { InstitutionFilters } from "@/components/InstitutionFilters";
import { InstitutionsTableClient } from "@/components/InstitutionsTableClient";
import { PrototypeBanner } from "@/components/PrototypeBanner";
import { formatNumber } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Indian Institutions",
  description:
    "Explore Indian universities, institutes of national importance, and research laboratories.",
};

function buildInstHref(
  params: Record<string, string | undefined>,
  page: number
) {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v && v !== "all") sp.set(k, v);
  });
  sp.set("page", String(page));
  return `/institutions?${sp.toString()}`;
}

async function InstitutionsContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const pick = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };

  const q = pick("q") || "";
  const state = pick("state") || "all";
  const type = pick("type") || "all";
  const sort = (pick("sort") || "researchers") as NonNullable<
    InstitutionQueryParams["sort"]
  >;
  const pageSize = 40;
  const rawPage = Number(pick("page") || "1") || 1;

  const result = await queryInstitutions({ q, state, type, sort });
  const totalPages = Math.max(1, Math.ceil(result.items.length / pageSize));
  const page = Math.min(Math.max(1, rawPage), totalPages);
  const visibleItems = result.items.slice(
    (page - 1) * pageSize,
    page * pageSize
  );
  const maxCitations = Math.max(
    ...result.items.map((i) => i.cited_by_count ?? i.cohort_citations_sum),
    1
  );

  const baseParams = {
    q: q || undefined,
    state,
    type,
    sort,
  };

  return (
    <div className="space-y-6">
      <div className="rise-item" style={{ "--i": 0 } as React.CSSProperties}>
        <div className="mono-label text-[var(--amber)]">
          Standardized Institutional Directory
        </div>
        <h1 className="text-[clamp(28px,4vw,44px)] font-light tracking-[-0.04em] leading-tight text-[var(--text)] mt-1">
          Universities &amp; Research Institutions
        </h1>
        <p className="text-sm text-[var(--text2)] mt-1">
          Showing{" "}
          <strong className="font-mono text-[var(--text)]">
            {formatNumber(result.total)}
          </strong>{" "}
          institutions across{" "}
          <strong className="font-mono text-[var(--text)]">
            {result.states.length}
          </strong>{" "}
          Indian states and union territories. Select an institution to open its profile panel.
        </p>
      </div>

      <div className="rise-item" style={{ "--i": 1 } as React.CSSProperties}>
        <PrototypeBanner
          dataSource={result.meta.data_source}
          lastUpdated={result.meta.last_updated}
          message={
            result.meta.data_source === "Scopus"
              ? "Institution-wide career metrics are unavailable under current Scopus API entitlements. Cohort Researchers and Cohort Citations reflect verified current Scopus affiliations indexed in this prototype."
              : "Institutional totals (Works, Citations, h-index) reflect OpenAlex institutional records; Cohort Researchers reflects the sampled researcher records indexed in this prototype."
          }
        />
      </div>

      <div className="rise-item" style={{ "--i": 2 } as React.CSSProperties}>
        <InstitutionFilters
          initialValues={{ q, state, type, sort }}
          states={result.states}
          types={result.types}
          dataSource={result.meta.data_source}
        />
      </div>

      <div className="irei-card rise-item overflow-hidden" style={{ "--i": 3 } as React.CSSProperties}>
        <InstitutionsTableClient
          items={visibleItems}
          maxCitations={maxCitations}
        />

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--bg-2)] px-4 py-3 text-xs text-[var(--text2)]">
          <div>
            Page <strong className="font-mono text-[var(--text)]">{page}</strong> of{" "}
            <strong className="font-mono text-[var(--text)]">{totalPages}</strong> (
            {formatNumber(result.total)} institutions)
          </div>
          <div className="flex items-center gap-2">
            {page > 1 ? (
              <Link
                href={buildInstHref(baseParams, page - 1)}
                className="irei-btn-ghost inline-flex items-center gap-1 px-3 py-1.5 font-medium"
              >
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-3 py-1.5 text-[var(--text2)] opacity-60">
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </span>
            )}
            {page < totalPages ? (
              <Link
                href={buildInstHref(baseParams, page + 1)}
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

export default function InstitutionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-[var(--text2)]">
          Loading institutions...
        </div>
      }
    >
      <InstitutionsContent searchParams={searchParams} />
    </Suspense>
  );
}
