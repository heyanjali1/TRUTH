import Link from "next/link";
import React, { Suspense } from "react";
import { ArrowRight, Award, Database, FileCheck2, ShieldCheck } from "lucide-react";
import { loadDataset } from "@/lib/data/repository";
import { HeroBook } from "@/components/HeroBook";
import { HeroSearch } from "@/components/HeroSearch";
import { PrototypeBanner } from "@/components/PrototypeBanner";
import { HorizontalBarChart } from "@/components/Charts";
import {
  AnimatedDonutChart,
  AnimatedLineChart,
  CountUp,
  InstitutionSheetButton,
  ResearcherSheetButton,
} from "@/components/MotionPrimitives";
import { formatCompactNumber, formatDate, formatNumber } from "@/lib/utils";

async function HomeContent() {
  const data = await loadDataset();
  const { meta, researchers, institutions, fields } = data;

  const totalCitations = researchers.reduce((acc, r) => acc + r.cited_by_count, 0);
  const totalWorks = researchers.reduce((acc, r) => acc + r.works_count, 0);
  const orcidCount = researchers.filter((r) => Boolean(r.orcid)).length;

  const top5Citations = [...researchers]
    .sort((a, b) => b.cited_by_count - a.cited_by_count)
    .slice(0, 5)
    .reduce((acc, r) => acc + r.cited_by_count, 0);
  const top5SharePct =
    totalCitations > 0 ? Math.round((top5Citations / totalCitations) * 100) : 0;

  // Real aggregated yearly publication counts from researcher records (2016-2025)
  const yearTotals = new Map<number, number>();
  for (const r of researchers) {
    for (const cy of r.counts_by_year) {
      if (cy.year >= 2016 && cy.year <= 2025) {
        yearTotals.set(cy.year, (yearTotals.get(cy.year) || 0) + cy.works_count);
      }
    }
  }
  const yearlyWorks = Array.from(yearTotals.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, works]) => ({ label: year, value: works }));

  const fieldsByCitations = [...fields].sort(
    (a, b) => b.total_citations - a.total_citations
  );
  const leadingField = fieldsByCitations[0];

  const institutionsByCitations = [...institutions].sort(
    (a, b) =>
      (b.cited_by_count ?? b.cohort_citations_sum) -
      (a.cited_by_count ?? a.cohort_citations_sum)
  );
  const leadingInstitution = institutionsByCitations[0];

  const topByHIndex = [...researchers]
    .sort((a, b) => b.h_index - a.h_index || b.cited_by_count - a.cited_by_count)
    .slice(0, 8);

  const topInstitutions = institutions.slice(0, 8);
  const topFields = fields.slice(0, 8);

  const stateCounts = new Map<string, number>();
  for (const r of researchers) {
    if ((r.country ?? "India") !== "India" || r.state === "Unspecified") continue;
    stateCounts.set(r.state, (stateCounts.get(r.state) || 0) + 1);
  }
  const topStates = Array.from(stateCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([state, count]) => ({ label: state, value: count }));

  return (
    <div className="space-y-6">
      {/* Hero with Line-by-Line Headline, 3D CSS Book & Live Floating Glass Cards */}
      <HeroBook
        researchersCount={meta.counts.researchers}
        totalCitations={totalCitations}
        top5SharePct={top5SharePct}
        yearlyWorks={yearlyWorks}
        topFields={fieldsByCitations.slice(0, 4).map((f) => ({
          name: f.name,
          citations: f.total_citations,
        }))}
      >
        <div className="space-y-2.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-2)] px-3 py-1 text-[11px] font-mono text-[var(--text2)]">
            <Database className="h-3.5 w-3.5 text-[var(--blue)]" />
            <span>
              {meta.data_source} · Updated {formatDate(meta.last_updated)}
            </span>
          </div>
          <div className="irei-truth-eyebrow">TRUTH</div>
        </div>

        <h1 className="text-[clamp(34px,4.6vw,60px)] font-light tracking-[-0.04em] leading-[1.06] text-[var(--text)]">
          <span className="sr-only">
            Tracking Research to Uphold Transparency &amp; Honesty
          </span>
          <span aria-hidden="true">
            <span className="irei-ln">
              <span style={{ "--l": 0 } as React.CSSProperties}>
                <span className="irei-acro" style={{ "--ac": 0 } as React.CSSProperties}>
                  T
                </span>
                racking{" "}
                <span className="irei-acro" style={{ "--ac": 1 } as React.CSSProperties}>
                  R
                </span>
                esearch
              </span>
            </span>
            <span className="irei-ln">
              <span style={{ "--l": 1 } as React.CSSProperties}>
                to{" "}
                <span className="irei-acro" style={{ "--ac": 2 } as React.CSSProperties}>
                  U
                </span>
                phold
              </span>
            </span>
            <span className="irei-ln">
              <span style={{ "--l": 2 } as React.CSSProperties}>
                <span className="irei-acro" style={{ "--ac": 3 } as React.CSSProperties}>
                  T
                </span>
                ransparency &amp;{" "}
                <span className="irei-acro" style={{ "--ac": 4 } as React.CSSProperties}>
                  H
                </span>
                onesty
              </span>
            </span>
          </span>
        </h1>

        <p className="text-sm sm:text-base text-[var(--text2)] leading-relaxed max-w-[480px]">
          Search scientists by name, institution, field, or Scopus Author ID.
          Every figure is computed from the {formatNumber(meta.counts.researchers)}{" "}
          verified records in this index.
        </p>

        <HeroSearch />

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[var(--text2)] pt-1">
          <Link href="/rankings" className="text-[var(--blue)] hover:underline">
            Preliminary Rankings →
          </Link>
          <Link href="/institutions" className="text-[var(--blue)] hover:underline">
            Institutions Directory →
          </Link>
          <Link href="/landscape" className="text-[var(--blue)] hover:underline">
            India Landscape →
          </Link>
          <span className="font-mono text-[11px] text-[var(--text2)]">
            ORCID linked: {formatNumber(orcidCount)}
          </span>
        </div>
      </HeroBook>

      {/* Prototype Honesty Notice */}
      <div className="rise-item" style={{ "--i": 1 } as React.CSSProperties}>
        <PrototypeBanner
          dataSource={meta.data_source}
          lastUpdated={meta.last_updated}
          title="Prototype Scope & Data Transparency"
          message={
            meta.data_source === "Scopus"
              ? `Researcher and publication data sourced from Scopus APIs across ${formatNumber(
                  meta.counts.researchers
                )} researchers and ${formatNumber(
                  meta.counts.institutions
                )} institutions (${
                  meta.affiliation_sync?.original_institutions_preserved ?? 685
                } original institutions preserved). Collection date: ${
                  meta.collection_date || formatDate(meta.last_updated)
                }.`
              : `Statistics on this page reflect the actual ${formatNumber(
                  meta.counts.researchers
                )} researchers across ${meta.counts.institutions} Indian institutions ingested from OpenAlex for this working prototype.`
          }
        />
      </div>

      {/* 4 KPI Count-Up Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="irei-card rise-item p-5" style={{ "--i": 2 } as React.CSSProperties}>
          <div className="mono-label">Scientists</div>
          <div className="mt-1.5 text-[42px] font-light tracking-[-0.04em] leading-none text-[var(--text)]">
            <CountUp value={meta.counts.researchers} />
          </div>
          <div className="mt-2 text-xs text-[var(--text2)]">
            {formatNumber(meta.counts.fields)} fields · {meta.counts.states} Indian states/UTs
          </div>
        </div>

        <div className="irei-card rise-item p-5" style={{ "--i": 3 } as React.CSSProperties}>
          <div className="mono-label">Citations</div>
          <div className="mt-1.5 text-[42px] font-light tracking-[-0.04em] leading-none text-[var(--text)]">
            <CountUp value={totalCitations} />
          </div>
          <div className="mt-2 text-xs text-[var(--text2)]">
            Top 5 share: {top5SharePct}% of cohort citations
          </div>
        </div>

        <div className="irei-card rise-item p-5" style={{ "--i": 4 } as React.CSSProperties}>
          <div className="mono-label">Institutions</div>
          <div className="mt-1.5 text-[42px] font-light tracking-[-0.04em] leading-none text-[var(--text)]">
            <CountUp value={meta.counts.institutions} />
          </div>
          <div className="mt-2 text-xs text-[var(--text2)]">
            Current verified institutional mappings
          </div>
        </div>

        <div className="irei-card rise-item p-5" style={{ "--i": 5 } as React.CSSProperties}>
          <div className="mono-label">Publications</div>
          <div className="mt-1.5 text-[42px] font-light tracking-[-0.04em] leading-none text-[var(--text)]">
            <CountUp value={totalWorks} />
          </div>
          <div className="mt-2 text-xs text-[var(--text2)]">
            Indexed scholarly works in cohort
          </div>
        </div>
      </section>

      {/* Main Charts Row: Publications per Year + Citations by Field Donut */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div
          className="irei-card rise-item p-6 lg:col-span-7 space-y-4"
          style={{ "--i": 6 } as React.CSSProperties}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--text)]">
                Publications per year
              </h2>
              <p className="text-xs text-[var(--text2)]">
                Aggregated real publication counts across all{" "}
                {formatNumber(meta.counts.researchers)} indexed researchers
              </p>
            </div>
            <span className="mono-label text-[10px]">2016–2025</span>
          </div>
          <AnimatedLineChart
            points={yearlyWorks}
            valueUnit="works"
            ariaLabel="Aggregated publications per year across cohort"
          />
        </div>

        <div
          className="irei-card rise-item p-6 lg:col-span-5 space-y-4"
          style={{ "--i": 7 } as React.CSSProperties}
        >
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">
              Citations by field
            </h2>
            <p className="text-xs text-[var(--text2)]">
              Share of total cohort citations across leading ASJC fields
            </p>
          </div>
          <AnimatedDonutChart
            parts={fieldsByCitations.map((f) => ({
              label: f.name,
              value: f.total_citations,
            }))}
            ariaLabel="Citations share by research field"
          />
        </div>
      </section>

      {/* Leading Field & Leading Institution Cards */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {leadingField && (
          <Link
            href={`/fields/${leadingField.slug}`}
            className="irei-card irei-card-interactive rise-item p-6 block"
            style={{ "--i": 8 } as React.CSSProperties}
          >
            <div className="mono-label">Leading field by citations</div>
            <div className="mt-2 text-2xl sm:text-3xl font-light tracking-tight text-[var(--text)]">
              {leadingField.name}
            </div>
            <p className="mt-1.5 text-sm text-[var(--text2)]">
              {formatNumber(leadingField.total_citations)} citations across{" "}
              {formatNumber(leadingField.researcher_count)} scientists
            </p>
          </Link>
        )}

        {leadingInstitution && (
          <InstitutionSheetButton
            slug={leadingInstitution.slug}
            className="irei-card irei-card-interactive rise-item p-6"
          >
            <div className="mono-label">Leading institution by citations</div>
            <div className="mt-2 text-2xl sm:text-3xl font-light tracking-tight text-[var(--text)]">
              {leadingInstitution.name}
            </div>
            <p className="mt-1.5 text-sm text-[var(--text2)]">
              {formatNumber(
                leadingInstitution.cited_by_count ??
                  leadingInstitution.cohort_citations_sum
              )}{" "}
              citations across{" "}
              {formatNumber(leadingInstitution.indexed_researchers_count)} scientists
            </p>
          </InstitutionSheetButton>
        )}
      </section>

      {/* Top by h-index (Click row to open Slide-in Sheet) */}
      <section
        className="irei-card rise-item p-6 space-y-4"
        style={{ "--i": 9 } as React.CSSProperties}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">
              Top scientists by h-index
            </h2>
            <p className="text-xs text-[var(--text2)]">
              Select any scientist to open their live profile panel
            </p>
          </div>
          <Link
            href="/directory"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--blue)] hover:underline"
          >
            Browse full directory <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="divide-y divide-[var(--border)]">
          {topByHIndex.map((r, idx) => (
            <ResearcherSheetButton
              key={r.id}
              slug={r.slug}
              className="irei-row grid grid-cols-[34px_1fr_90px] items-center gap-3 py-3"
            >
              <span
                className={`text-xl font-light ${
                  idx < 3 ? "text-[var(--amber)]" : "text-[var(--text2)]"
                }`}
              >
                {idx + 1}
              </span>
              <div className="min-w-0">
                <div className="irei-row-name text-sm font-medium text-[var(--text)] truncate">
                  {r.full_name}
                </div>
                <div className="text-xs text-[var(--text2)] truncate">
                  {r.institution_name} · {r.primary_field}
                </div>
              </div>
              <div className="text-right font-mono text-sm font-medium text-[var(--text)]">
                h:{r.h_index}
              </div>
            </ResearcherSheetButton>
          ))}
        </div>
      </section>

      {/* Field Explorer & Institution Explorer */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="irei-card p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--text)]">
                Research Field Explorer
              </h2>
              <p className="text-xs text-[var(--text2)]">
                {meta.data_source === "Scopus"
                  ? "Scopus ASJC subject classification"
                  : "OpenAlex field taxonomy"}
              </p>
            </div>
            <Link
              href="/fields"
              className="text-xs font-medium text-[var(--blue)] hover:underline"
            >
              All {fields.length} fields →
            </Link>
          </div>

          <div className="divide-y divide-[var(--border)]">
            {topFields.map((f) => (
              <Link
                key={f.slug}
                href={`/fields/${f.slug}`}
                className="irei-row flex items-center justify-between py-2.5 px-1"
              >
                <div className="min-w-0">
                  <div className="irei-row-name text-sm font-medium text-[var(--text)] truncate">
                    {f.name}
                  </div>
                  <div className="text-xs text-[var(--text2)]">{f.domain}</div>
                </div>
                <div className="flex items-center gap-3 shrink-0 text-xs font-mono tabular-nums">
                  <span className="text-[var(--text2)]">avg h: {f.avg_h_index}</span>
                  <span className="rounded-full bg-[var(--blue-xl)] border border-[var(--blue-l)] px-2.5 py-0.5 text-[var(--blue-d)]">
                    {f.researcher_count}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div className="irei-card p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--text)]">
                Institution Explorer
              </h2>
              <p className="text-xs text-[var(--text2)]">
                Leading institutions by verified current researchers
              </p>
            </div>
            <Link
              href="/institutions"
              className="text-xs font-medium text-[var(--blue)] hover:underline"
            >
              All {formatNumber(institutions.length)} →
            </Link>
          </div>

          <div className="divide-y divide-[var(--border)]">
            {topInstitutions.map((inst) => (
              <InstitutionSheetButton
                key={inst.id}
                slug={inst.slug}
                className="irei-row flex items-center justify-between py-2.5 px-1"
              >
                <div className="min-w-0 pr-3">
                  <div className="irei-row-name text-sm font-medium text-[var(--text)] truncate">
                    {inst.name}
                  </div>
                  <div className="text-xs text-[var(--text2)] truncate">
                    {inst.city}, {inst.state} · {inst.type}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-xs font-medium text-[var(--blue)]">
                    {inst.indexed_researchers_count} researchers
                  </div>
                  <div className="font-mono text-[11px] text-[var(--text2)]">
                    {formatCompactNumber(
                      inst.cited_by_count ?? inst.cohort_citations_sum
                    )}{" "}
                    cites
                  </div>
                </div>
              </InstitutionSheetButton>
            ))}
          </div>
        </div>
      </section>

      {/* State Footprint + Methodology & Recognition */}
      <section className="irei-card p-6 grid grid-cols-1 gap-8 lg:grid-cols-12 items-center">
        <div className="lg:col-span-5 space-y-3">
          <div className="mono-label">Geographic Footprint</div>
          <h2 className="text-2xl font-light tracking-tight text-[var(--text)]">
            India Research Landscape
          </h2>
          <p className="text-sm text-[var(--text2)] leading-relaxed">
            Explore how indexed researchers, citation impact, and institutional
            strengths distribute across Indian states and disciplines.
          </p>
          <Link
            href="/landscape"
            className="irei-btn inline-flex items-center gap-2 px-5 py-2.5 text-xs"
          >
            Open Landscape Analytics <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="lg:col-span-7">
          <HorizontalBarChart items={topStates} valueLabel="researchers" />
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="irei-card p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--blue-xl)] border border-[var(--blue-l)] text-[var(--blue)]">
              <FileCheck2 className="h-5 w-5" />
            </div>
            <h3 className="text-lg font-semibold text-[var(--text)]">
              Transparent Ranking Methodology
            </h3>
            <p className="text-sm text-[var(--text2)] leading-relaxed">
              Field-normalized composite scoring across h-index, log citations,
              5-year output velocity, and capped citations per paper — with every
              limitation disclosed openly.
            </p>
          </div>
          <Link
            href="/methodology"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--blue)] hover:underline"
          >
            Inspect ranking formula &amp; disclaimers <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="irei-card p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--amber-l)] border border-[var(--amber)]/25 text-[var(--amber)]">
              <Award className="h-5 w-5" />
            </div>
            <h3 className="text-lg font-semibold text-[var(--text)]">
              Merit-Only Recognition Programme
            </h3>
            <p className="text-sm text-[var(--text2)] leading-relaxed">
              Non-commercial recognition across Career-Long, Annual Momentum,
              Field Excellence, and Emerging Research categories.
            </p>
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <Link
              href="/recognition"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--blue)] hover:underline"
            >
              Explore recognition categories <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--green)]/30 bg-[var(--green-l)] px-2.5 py-1 text-[11px] font-medium text-[var(--green)]">
              <ShieldCheck className="h-3.5 w-3.5" /> Non-Commercial Award
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="py-16 text-sm text-[var(--text2)]">
          Loading India Research Excellence Index...
        </div>
      }
    >
      <HomeContent />
    </Suspense>
  );
}
