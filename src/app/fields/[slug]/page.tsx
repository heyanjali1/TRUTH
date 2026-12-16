import Link from "next/link";
import { notFound } from "next/navigation";
import React, { Suspense } from "react";
import { getFieldDetail } from "@/lib/data/repository";
import { HorizontalBarChart, YearlyTrendChart } from "@/components/Charts";
import { PrototypeBanner } from "@/components/PrototypeBanner";
import {
  CountUp,
  InstitutionSheetButton,
  ResearcherSheetButton,
} from "@/components/MotionPrimitives";
import { formatCompactNumber, formatNumber } from "@/lib/utils";

async function FieldDetailContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const detail = await getFieldDetail(slug);
  if (!detail) notFound();

  const { meta, field, researchers, yearlyTrends } = detail;

  const subfieldBars = field.subfields.slice(0, 8).map((sf) => ({
    label: sf.name,
    value: sf.count,
  }));

  return (
    <div className="space-y-8">
      <nav className="flex items-center gap-2 text-xs text-[var(--text2)]">
        <Link href="/fields" className="hover:text-[var(--blue)] hover:underline">
          Research Fields
        </Link>
        <span>/</span>
        <span className="text-[var(--text)] font-medium">{field.name}</span>
      </nav>

      <div
        className="rise-item flex flex-col md:flex-row md:items-end justify-between gap-4"
        style={{ "--i": 0 } as React.CSSProperties}
      >
        <div>
          <div className="mono-label text-[var(--amber)]">Domain: {field.domain}</div>
          <h1 className="text-[clamp(28px,4vw,44px)] font-light tracking-[-0.04em] leading-tight text-[var(--text)] mt-1">
            {field.name}
          </h1>
          <p className="text-sm text-[var(--text2)] mt-1">
            <strong className="font-mono text-[var(--text)]">
              {formatNumber(field.researcher_count)}
            </strong>{" "}
            indexed researchers · Average h-index{" "}
            <strong className="font-mono text-[var(--text)]">
              {field.avg_h_index}
            </strong>{" "}
            · {formatCompactNumber(field.total_citations)} total citations
          </p>
        </div>
        <Link
          href={`/directory?field=${field.slug}`}
          className="irei-btn px-5 py-2.5 text-xs shrink-0"
        >
          Filter in Full Directory →
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="irei-card rise-item p-5" style={{ "--i": 1 } as React.CSSProperties}>
          <div className="mono-label">Researchers</div>
          <div className="mt-1 text-4xl font-light text-[var(--text)]">
            <CountUp value={field.researcher_count} />
          </div>
        </div>
        <div className="irei-card rise-item p-5" style={{ "--i": 2 } as React.CSSProperties}>
          <div className="mono-label">Total Citations</div>
          <div className="mt-1 text-4xl font-light text-[var(--text)]">
            <CountUp value={field.total_citations} compact />
          </div>
        </div>
        <div className="irei-card rise-item p-5" style={{ "--i": 3 } as React.CSSProperties}>
          <div className="mono-label">Total Works</div>
          <div className="mt-1 text-4xl font-light text-[var(--text)]">
            <CountUp value={field.total_works} compact />
          </div>
        </div>
      </div>

      <PrototypeBanner
        dataSource={meta.data_source}
        lastUpdated={meta.last_updated}
        message={`Field ranks reflect within-field normalization across the current ${meta.data_source} prototype sample${
          field.researcher_count < 3 ? " (cohort n < 3 unranked)" : ""
        }.`}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="irei-card p-6 space-y-4">
          <h2 className="text-base font-semibold text-[var(--text)]">
            Sub-Field Distribution
          </h2>
          <HorizontalBarChart items={subfieldBars} valueLabel="researchers" />
        </div>

        <div className="irei-card p-6 space-y-4">
          <h2 className="text-base font-semibold text-[var(--text)]">
            Cohort Output Over Time
          </h2>
          <YearlyTrendChart data={yearlyTrends} />
        </div>
      </div>

      {/* Field Researchers Table */}
      <div className="irei-card overflow-hidden">
        <div className="border-b border-[var(--border)] px-5 py-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--text)]">
            Researchers in {field.name}
          </h2>
          <span className="mono-label text-[11px]">
            Showing top {Math.min(researchers.length, 50)} of {researchers.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="irei-table w-full min-w-[720px] text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-2)] mono-label text-[10.5px]">
                <th className="py-3 px-4">Field Rank</th>
                <th className="py-3 px-4">Researcher</th>
                <th className="py-3 px-4">Institution</th>
                <th className="py-3 px-4">Sub-Field</th>
                <th className="py-3 px-4 text-right">h-index</th>
                <th className="py-3 px-4 text-right">Citations</th>
                <th className="py-3 px-4 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] text-sm">
              {researchers.slice(0, 50).map((r) => (
                <tr key={r.id}>
                  <td
                    className={`py-3 px-4 font-mono text-xs font-semibold ${
                      r.field_rank !== null && r.field_rank <= 3
                        ? "text-[var(--amber)]"
                        : "text-[var(--blue)]"
                    }`}
                  >
                    {r.field_rank !== null ? `#${r.field_rank}` : "—"}
                  </td>
                  <td className="py-3 px-4">
                    <ResearcherSheetButton slug={r.slug}>
                      <span className="font-medium text-[var(--text)] hover:text-[var(--blue)] hover:underline">
                        {r.full_name}
                      </span>
                    </ResearcherSheetButton>
                  </td>
                  <td className="py-3 px-4 text-xs text-[var(--text2)]">
                    <InstitutionSheetButton slug={r.institution_slug}>
                      <span className="hover:text-[var(--blue)] hover:underline">
                        {r.institution_name}
                      </span>
                    </InstitutionSheetButton>
                  </td>
                  <td className="py-3 px-4 text-xs text-[var(--text2)]">
                    {r.primary_subfield}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-medium text-[var(--text)]">
                    {r.h_index}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[var(--text2)]">
                    {formatCompactNumber(r.cited_by_count)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[var(--blue)]">
                    {r.preliminary_score !== null
                      ? r.preliminary_score.toFixed(1)
                      : "n<3"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function FieldDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-[var(--text2)]">
          Loading field analytics...
        </div>
      }
    >
      <FieldDetailContent params={params} />
    </Suspense>
  );
}
