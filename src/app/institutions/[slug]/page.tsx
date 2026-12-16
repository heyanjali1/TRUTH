import Link from "next/link";
import { notFound } from "next/navigation";
import React, { Suspense } from "react";
import { Building2, ExternalLink, Globe, MapPin, ShieldCheck } from "lucide-react";
import { getInstitutionBySlugOrId } from "@/lib/data/repository";
import { HorizontalBarChart, YearlyTrendChart } from "@/components/Charts";
import { PrototypeBanner } from "@/components/PrototypeBanner";
import { CountUp, ResearcherSheetButton } from "@/components/MotionPrimitives";
import { formatDate, formatNumber, formatCompactNumber } from "@/lib/utils";

async function InstitutionProfileContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await getInstitutionBySlugOrId(slug);
  if (!data) notFound();

  const { meta, institution: inst, researchers, fieldBreakdown, yearlyTrends } =
    data;

  const orcidLinked = researchers.filter((r) => Boolean(r.orcid)).length;
  const fieldBars = fieldBreakdown.slice(0, 8).map((f) => ({
    label: f.name,
    value: f.count,
  }));

  const countryDisplay =
    inst.country || (inst.country_code === "IN" ? "India" : inst.country_code);
  const cohortWorksTotal =
    inst.works_count ??
    inst.cohort_works_sum ??
    researchers.reduce((acc, r) => acc + r.works_count, 0);

  return (
    <div className="space-y-8">
      <nav className="flex items-center gap-2 text-xs text-[var(--text2)]">
        <Link
          href="/institutions"
          className="hover:text-[var(--blue)] hover:underline"
        >
          Institutions
        </Link>
        <span>/</span>
        <span className="text-[var(--text)] font-medium">{inst.name}</span>
      </nav>

      {/* Header */}
      <section
        className="irei-card rise-item p-6 sm:p-8"
        style={{ "--i": 0 } as React.CSSProperties}
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--blue-xl)] border border-[var(--blue-l)] px-3 py-0.5 text-xs font-medium text-[var(--blue-d)]">
                <Building2 className="h-3.5 w-3.5" />
                {inst.type}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-2)] border border-[var(--border)] px-3 py-0.5 text-xs text-[var(--text2)]">
                <MapPin className="h-3.5 w-3.5" />
                {inst.city}, {inst.state}
                {countryDisplay !== inst.state ? `, ${countryDisplay}` : ""}
              </span>
            </div>

            <h1 className="text-[clamp(26px,4vw,42px)] font-light tracking-[-0.04em] leading-tight text-[var(--text)]">
              {inst.name}
            </h1>

            {inst.aliases.length > 0 && (
              <p className="text-xs text-[var(--text2)]">
                Also known as: {inst.aliases.join(" · ")}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-4 text-xs space-y-2 lg:min-w-[290px]">
            <div className="mono-label text-[10.5px]">Institutional Identifiers</div>
            {inst.scopus_affiliation_id && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[var(--text2)]">Scopus Affiliation ID</span>
                <a
                  href={`https://www.scopus.com/affil/profile.uri?afid=${inst.scopus_affiliation_id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono font-semibold text-[var(--blue)] hover:underline"
                >
                  {inst.scopus_affiliation_id} <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}
            {inst.openalex_id && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[var(--text2)]">OpenAlex ID</span>
                <a
                  href={`https://openalex.org/${inst.openalex_id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono font-semibold text-[var(--blue)] hover:underline"
                >
                  {inst.openalex_id} <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}
            {inst.ror_id && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[var(--text2)]">ROR ID</span>
                <span className="font-mono text-[var(--text)]">{inst.ror_id}</span>
              </div>
            )}
            {inst.homepage_url && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[var(--text2)]">Website</span>
                <a
                  href={inst.homepage_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[var(--blue)] hover:underline truncate max-w-[170px]"
                >
                  <Globe className="h-3 w-3 shrink-0" />
                  Official Site
                </a>
              </div>
            )}
            <div className="border-t border-[var(--border)] pt-2 text-[11px] text-[var(--text2)] flex justify-between">
              <span>Source: {inst.data_source}</span>
              <span>{formatDate(inst.last_updated)}</span>
            </div>
          </div>
        </div>
      </section>

      <PrototypeBanner
        dataSource={meta.data_source}
        lastUpdated={meta.last_updated}
        message={
          meta.data_source === "Scopus"
            ? `Showing ${researchers.length} Scopus-matched researchers currently affiliated with ${inst.name}. Institution-wide Scopus totals are unavailable, so cohort aggregates are shown.`
            : `Showing ${researchers.length} sampled researchers affiliated with ${inst.name} alongside institutional-level OpenAlex indicators.`
        }
      />

      {/* KPI Strip */}
      <section className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="irei-card rise-item p-4" style={{ "--i": 1 } as React.CSSProperties}>
          <div className="mono-label text-[10px]">Cohort Scientists</div>
          <div className="mt-1.5 text-3xl font-light text-[var(--text)]">
            <CountUp value={inst.indexed_researchers_count} />
          </div>
        </div>
        <div className="irei-card rise-item p-4" style={{ "--i": 2 } as React.CSSProperties}>
          <div className="mono-label text-[10px]">
            {inst.h_index !== null ? "Inst. h-index" : "Avg h-index"}
          </div>
          <div className="mt-1.5 text-3xl font-light text-[var(--text)]">
            {inst.h_index !== null ? (
              <CountUp value={inst.h_index} />
            ) : researchers.length ? (
              <CountUp
                value={
                  researchers.reduce((acc, r) => acc + r.h_index, 0) /
                  researchers.length
                }
                decimals={1}
              />
            ) : (
              "—"
            )}
          </div>
        </div>
        <div className="irei-card rise-item p-4" style={{ "--i": 3 } as React.CSSProperties}>
          <div className="mono-label text-[10px]">
            {inst.cited_by_count !== null ? "Inst. Citations" : "Cohort Citations"}
          </div>
          <div className="mt-1.5 text-3xl font-light text-[var(--text)]">
            <CountUp value={inst.cited_by_count ?? inst.cohort_citations_sum} compact />
          </div>
        </div>
        <div className="irei-card rise-item p-4" style={{ "--i": 4 } as React.CSSProperties}>
          <div className="mono-label text-[10px]">
            {inst.works_count !== null ? "Inst. Works" : "Cohort Works"}
          </div>
          <div className="mt-1.5 text-3xl font-light text-[var(--text)]">
            <CountUp value={cohortWorksTotal} compact />
          </div>
        </div>
        <div className="irei-card rise-item p-4" style={{ "--i": 5 } as React.CSSProperties}>
          <div className="mono-label text-[10px]">
            {inst.two_yr_mean_citedness !== null ? "2Y Citedness" : "Affiliation API"}
          </div>
          <div className="mt-1.5 text-2xl font-light text-[var(--text2)]">
            {inst.two_yr_mean_citedness !== null
              ? inst.two_yr_mean_citedness.toFixed(2)
              : "N/A"}
          </div>
        </div>
        <div className="irei-card rise-item p-4" style={{ "--i": 6 } as React.CSSProperties}>
          <div className="mono-label text-[10px]">ORCID Coverage</div>
          <div className="mt-1.5 text-3xl font-light text-[var(--green)]">
            {researchers.length
              ? `${Math.round((orcidLinked / researchers.length) * 100)}%`
              : "—"}
          </div>
        </div>
      </section>

      {/* Analytics Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="irei-card p-6 space-y-4">
          <h2 className="text-base font-semibold text-[var(--text)]">
            Researcher Distribution by Field
          </h2>
          {fieldBars.length === 0 ? (
            <p className="text-xs text-[var(--text2)]">No active cohort researchers mapped.</p>
          ) : (
            <HorizontalBarChart items={fieldBars} valueLabel="researchers" />
          )}
        </div>

        <div className="irei-card p-6 space-y-4">
          <h2 className="text-base font-semibold text-[var(--text)]">
            Indexed Cohort Output Trend
          </h2>
          <YearlyTrendChart data={yearlyTrends} />
        </div>
      </div>

      {/* Data Quality Box */}
      <div className="irei-card p-5 flex items-start gap-3">
        <ShieldCheck className="h-5 w-5 text-[var(--green)] shrink-0 mt-0.5" />
        <div className="text-xs text-[var(--text2)] space-y-1">
          <div className="font-semibold text-[var(--text)]">
            Institutional Data Quality &amp; Provenance
          </div>
          <p>
            {meta.data_source === "Scopus"
              ? `Institution matched via Scopus Author Retrieval current affiliation IDs (${
                  inst.scopus_affiliation_id || "cohort-standardized"
                }).`
              : `Canonical name standardized via OpenAlex & ROR (${
                  inst.ror_id || "ROR pending"
                }).`}{" "}
            {orcidLinked} of {researchers.length} indexed researchers at this
            institution carry verified ORCID identifiers.
          </p>
        </div>
      </div>

      {/* Researcher Roster */}
      <div className="irei-card overflow-hidden">
        <div className="border-b border-[var(--border)] px-5 py-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-[var(--text)]">
            Indexed Researchers at {inst.name}
          </h2>
          <Link
            href={`/directory?institution=${inst.slug}`}
            className="text-xs font-medium text-[var(--blue)] hover:underline"
          >
            Open in Directory →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="irei-table w-full min-w-[700px] text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-2)] mono-label text-[10.5px]">
                <th className="py-3 px-4">Proto Rank</th>
                <th className="py-3 px-4">Researcher</th>
                <th className="py-3 px-4">Primary Field</th>
                <th className="py-3 px-4 text-right">h-index</th>
                <th className="py-3 px-4 text-right">Citations</th>
                <th className="py-3 px-4 text-right">Works</th>
                <th className="py-3 px-4 text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] text-sm">
              {researchers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-xs text-[var(--text2)]">
                    No researchers in this cohort currently list this institution as
                    their primary Scopus affiliation (previously associated
                    researchers have updated current affiliations elsewhere).
                  </td>
                </tr>
              ) : (
                researchers.map((r) => (
                  <tr key={r.id}>
                    <td
                      className={`py-3 px-4 font-mono text-xs font-semibold ${
                        r.overall_rank !== null && r.overall_rank <= 3
                          ? "text-[var(--amber)]"
                          : "text-[var(--blue)]"
                      }`}
                    >
                      {r.overall_rank !== null ? `#${r.overall_rank}` : "—"}
                    </td>
                    <td className="py-3 px-4">
                      <ResearcherSheetButton slug={r.slug}>
                        <span className="font-medium text-[var(--text)] hover:text-[var(--blue)] hover:underline">
                          {r.full_name}
                        </span>
                      </ResearcherSheetButton>
                    </td>
                    <td className="py-3 px-4 text-xs text-[var(--text)]">
                      {r.primary_field}
                      <span className="block text-[11px] text-[var(--text2)]">
                        {r.primary_subfield}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-medium text-[var(--text)]">
                      {r.h_index}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[var(--text2)]">
                      {formatCompactNumber(r.cited_by_count)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[var(--text2)]">
                      {formatNumber(r.works_count)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[var(--blue)]">
                      {r.preliminary_score !== null
                        ? r.preliminary_score.toFixed(1)
                        : "n<3"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function InstitutionProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-[var(--text2)]">
          Loading institution profile...
        </div>
      }
    >
      <InstitutionProfileContent params={params} />
    </Suspense>
  );
}
