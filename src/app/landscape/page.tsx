import Link from "next/link";
import React, { Suspense } from "react";
import type { Metadata } from "next";
import { getLandscapeAnalytics } from "@/lib/data/repository";
import { HorizontalBarChart } from "@/components/Charts";
import {
  AnimatedColumnsChart,
  AnimatedDonutChart,
  AnimatedLineChart,
  CountUp,
} from "@/components/MotionPrimitives";
import { PrototypeBanner } from "@/components/PrototypeBanner";
import { LandscapeIndiaMap } from "@/components/LandscapeIndiaMap";
import { LandscapeStateSyncProvider } from "@/components/LandscapeSyncContext";
import {
  SyncedStateBarChart,
  SyncedStateTableBody,
} from "@/components/LandscapeStateSyncSections";
import { formatNumber } from "@/lib/utils";

export const metadata: Metadata = {
  title: "India Research Landscape",
  description:
    "Analytical overview of Indian research output across states, institutions, and research fields.",
};

async function LandscapeContent() {
  const analytics = await getLandscapeAnalytics();
  const {
    meta,
    byState,
    byField,
    topInstitutions,
    yearlyTrends,
    scoreBrackets,
    mapRecords,
  } = analytics;

  const hasYearlyCitations = yearlyTrends.some((y) => y.citations !== null);

  return (
    <LandscapeStateSyncProvider>
      <div className="space-y-8">
      <div className="rise-item" style={{ "--i": 0 } as React.CSSProperties}>
        <div className="mono-label text-[var(--amber)]">National Cohort Analytics</div>
        <h1 className="text-[clamp(28px,4vw,44px)] font-light tracking-[-0.04em] leading-tight text-[var(--text)] mt-1">
          India Research Landscape
        </h1>
        <p className="text-sm text-[var(--text2)] mt-1 max-w-3xl">
          Macro-level distribution of{" "}
          <strong className="font-mono text-[var(--text)]">
            {formatNumber(meta.counts.researchers)}
          </strong>{" "}
          indexed researchers across{" "}
          <strong className="font-mono text-[var(--text)]">
            {formatNumber(meta.counts.institutions)}
          </strong>{" "}
          institutions,{" "}
          <strong className="font-mono text-[var(--text)]">
            {meta.counts.states}
          </strong>{" "}
          Indian states/UTs, and{" "}
          <strong className="font-mono text-[var(--text)]">
            {meta.counts.fields}
          </strong>{" "}
          research fields.
        </p>
      </div>

      <div className="rise-item" style={{ "--i": 1 } as React.CSSProperties}>
        <PrototypeBanner
          dataSource={meta.data_source}
          lastUpdated={meta.last_updated}
          title="Coverage & Sampling Limitation"
          message={`This landscape view reflects our sampled ${meta.data_source} pilot cohort (${formatNumber(
            meta.counts.researchers
          )} researchers across ${formatNumber(
            meta.counts.institutions
          )} institutions). It demonstrates multi-dimensional analytical capabilities and does not represent an exhaustive national census.`}
        />
      </div>

      {/* Yearly Output & Citations */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="irei-card rise-item p-6 space-y-4" style={{ "--i": 2 } as React.CSSProperties}>
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">
              Publications per year (2016–Present)
            </h2>
            <p className="text-xs text-[var(--text2)]">
              Real aggregated annual output across indexed researchers
            </p>
          </div>
          <AnimatedColumnsChart
            points={yearlyTrends.map((y) => ({ label: y.year, value: y.works }))}
            ariaLabel="Publications per year across cohort"
          />
        </div>

        <div className="irei-card rise-item p-6 space-y-4" style={{ "--i": 3 } as React.CSSProperties}>
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">
              Citations per year
            </h2>
            <p className="text-xs text-[var(--text2)]">
              {hasYearlyCitations
                ? "Aggregated annual citations received"
                : "Annual citation time series availability"}
            </p>
          </div>
          {hasYearlyCitations ? (
            <AnimatedLineChart
              points={yearlyTrends.map((y) => ({
                label: y.year,
                value: y.citations ?? 0,
              }))}
              valueUnit="citations"
              ariaLabel="Citations per year across cohort"
            />
          ) : (
            <div className="flex h-[165px] flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-2)] px-6 text-center">
              <div className="font-mono text-xs text-[var(--amber)]">
                Not available in current dataset
              </div>
              <p className="mt-1.5 text-xs text-[var(--text2)] max-w-sm">
                Scopus Citation Overview API is restricted (HTTP 403) on the current
                developer key, so annual citation counts are omitted rather than
                interpolated.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Share of Citations Donut */}
      <div className="irei-card rise-item p-6 space-y-4" style={{ "--i": 4 } as React.CSSProperties}>
        <div>
          <h2 className="text-base font-semibold text-[var(--text)]">
            Share of citations by field
          </h2>
          <p className="text-xs text-[var(--text2)]">
            Distribution of cumulative cohort citations across primary{" "}
            {meta.data_source === "Scopus" ? "Scopus ASJC" : "OpenAlex"} fields
          </p>
        </div>
        <AnimatedDonutChart
          parts={[...byField]
            .sort((a, b) => b.total_citations - a.total_citations)
            .map((f) => ({ label: f.name, value: f.total_citations }))}
          ariaLabel="Share of citations by field"
        />
      </div>

      {/* Interactive Research Map of India */}
      <LandscapeIndiaMap
        records={mapRecords}
        fields={byField.map((f) => f.name)}
        totalNationalCohortResearchers={meta.counts.researchers}
      />

      {/* Top Charts: States & Fields */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="irei-card p-6 space-y-4">
          <div className="border-b border-[var(--border)] pb-3">
            <h2 className="text-base font-semibold text-[var(--text)]">
              Researchers by State / Union Territory
            </h2>
            <p className="text-xs text-[var(--text2)]">
              Top Indian states represented in current cohort
            </p>
          </div>
          <SyncedStateBarChart
            items={byState.slice(0, 10).map((s) => ({
              label: s.state,
              sublabel: `${s.institutions} inst.`,
              value: s.researchers,
            }))}
            valueLabel="researchers"
          />
        </div>

        <div className="irei-card p-6 space-y-4">
          <div className="border-b border-[var(--border)] pb-3">
            <h2 className="text-base font-semibold text-[var(--text)]">
              Researchers by Broad Field
            </h2>
            <p className="text-xs text-[var(--text2)]">
              Primary {meta.data_source === "Scopus" ? "Scopus ASJC" : "OpenAlex"} discipline counts
            </p>
          </div>
          <HorizontalBarChart
            items={byField.slice(0, 10).map((f) => ({
              label: f.name,
              sublabel: `avg h: ${f.avg_h_index}`,
              value: f.researcher_count,
            }))}
            valueLabel="researchers"
          />
        </div>
      </div>

      {/* Top Institutions & Score Brackets */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 irei-card p-6 space-y-4">
          <div className="border-b border-[var(--border)] pb-3 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--text)]">
                Top Institutions in Prototype Cohort
              </h2>
              <p className="text-xs text-[var(--text2)]">
                By verified current researchers count
              </p>
            </div>
            <Link
              href="/institutions"
              className="text-xs font-medium text-[var(--blue)] hover:underline"
            >
              View all →
            </Link>
          </div>
          <HorizontalBarChart
            items={topInstitutions.slice(0, 10).map((i) => ({
              label: i.name,
              sublabel: i.state,
              value: i.indexed_researchers_count,
            }))}
            valueLabel="researchers"
          />
        </div>

        <div className="lg:col-span-5 irei-card p-6 space-y-4">
          <div className="border-b border-[var(--border)] pb-3">
            <h2 className="text-base font-semibold text-[var(--text)]">
              Preliminary Score Distribution
            </h2>
            <p className="text-xs text-[var(--text2)]">
              Field-normalized 0–100 score tiers across cohort
            </p>
          </div>
          <HorizontalBarChart
            items={scoreBrackets.map((b) => ({
              label: b.label,
              value: b.count,
            }))}
            valueLabel="researchers"
          />
          <div className="pt-2 border-t border-[var(--border)] flex items-baseline justify-between">
            <span className="mono-label text-[10px]">Total Indexed</span>
            <span className="text-2xl font-light text-[var(--text)]">
              <CountUp value={meta.counts.researchers} />
            </span>
          </div>
        </div>
      </div>

      {/* State Table */}
      <div className="irei-card overflow-hidden">
        <div className="border-b border-[var(--border)] px-5 py-4">
          <h2 className="text-base font-semibold text-[var(--text)]">
            State &amp; Union Territory Breakdown
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="irei-table w-full min-w-[600px] text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-2)] mono-label text-[10.5px]">
                <th className="py-3 px-4">State / UT</th>
                <th className="py-3 px-4 text-right">Institutions</th>
                <th className="py-3 px-4 text-right">Indexed Researchers</th>
                <th className="py-3 px-4 text-right">Cohort Citations</th>
                <th className="py-3 px-4 text-right">Explore</th>
              </tr>
            </thead>
            <SyncedStateTableBody rows={byState} />
          </table>
        </div>
      </div>
    </div>
    </LandscapeStateSyncProvider>
  );
}

export default function LandscapePage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-[var(--text2)]">
          Loading landscape analytics...
        </div>
      }
    >
      <LandscapeContent />
    </Suspense>
  );
}
