import React, { Suspense } from "react";
import type { Metadata } from "next";
import { Award, ShieldCheck, Sparkles, TrendingUp, Layers } from "lucide-react";
import {
  derivePreliminaryRecognitions,
  loadDataset,
} from "@/lib/data/repository";
import { PrototypeBanner } from "@/components/PrototypeBanner";
import { ResearcherSheetButton } from "@/components/MotionPrimitives";

export const metadata: Metadata = {
  title: "Recognition Programme",
  description:
    "Merit-based, non-purchasable recognition framework celebrating research excellence across India.",
};

function getCategoryMeta(isScopus: boolean) {
  return [
    {
      name: "Career-Long Excellence",
      icon: Award,
      description:
        "Honours Indian researchers with sustained multi-decade scholarly impact, high h-index consistency, and foundational contributions to their discipline.",
    },
    {
      name: "Annual Momentum",
      icon: TrendingUp,
      description: isScopus
        ? "Recognizes active scholars demonstrating standout publication productivity across the trailing 5 complete calendar years (2021–2025) in Scopus."
        : "Recognizes active scholars demonstrating exceptional citation velocity and research influence over the trailing 5-year evaluation window.",
    },
    {
      name: "Field Excellence",
      icon: Layers,
      description: isScopus
        ? "Highlights top-performing researchers normalized within each ASJC-mapped Scopus field cohort (minimum cohort size n ≥ 3) for equitable comparison."
        : "Highlights top-performing researchers normalized within each specific OpenAlex discipline so specialized fields receive equitable recognition.",
    },
    {
      name: "Emerging Excellence",
      icon: Sparkles,
      description: isScopus
        ? "Identifies rising investigators with moderate career output volume (15–200 Scopus works) paired with standout citations per publication."
        : "Identifies rising investigators with moderate career output volume paired with standout 2-year mean citedness per publication.",
    },
  ] as const;
}

async function RecognitionContent() {
  const data = await loadDataset();
  const categories = getCategoryMeta(data.meta.data_source === "Scopus");
  const nominations = derivePreliminaryRecognitions(data.researchers);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div
        className="rise-item flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[var(--border)] pb-6"
        style={{ "--i": 0 } as React.CSSProperties}
      >
        <div className="space-y-2 max-w-3xl">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--green-l)] border border-[var(--green)]/30 px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-[var(--green)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Merit-Only Charter · Recognition Cannot Be Purchased
          </div>
          <h1 className="text-[clamp(28px,4vw,44px)] font-light tracking-[-0.04em] leading-tight text-[var(--text)]">
            India Research Excellence Recognition Programme
          </h1>
          <p className="text-sm sm:text-base text-[var(--text2)] leading-relaxed">
            Designed for universities, national institutes, and public research
            bodies to celebrate verified scholarly achievement. Eligibility is
            determined exclusively through auditable bibliometric indicators and
            independent peer review.
          </p>
        </div>
      </div>

      <div className="rise-item" style={{ "--i": 1 } as React.CSSProperties}>
        <PrototypeBanner
          dataSource={data.meta.data_source}
          lastUpdated={data.meta.last_updated}
          title="Preliminary Candidate Preview (Cycle 2026)"
          message={`Candidates listed below are algorithmically surfaced from our ${data.meta.data_source} prototype cohort strictly to illustrate how the recognition categories operate. No official awards have been conferred.`}
        />
      </div>

      {/* Programme Pillars */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {categories.map((cat, idx) => {
          const Icon = cat.icon;
          return (
            <div
              key={cat.name}
              className="irei-card rise-item p-5 space-y-3"
              style={{ "--i": idx + 2 } as React.CSSProperties}
            >
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--blue-xl)] border border-[var(--blue-l)] text-[var(--blue)]">
                <Icon className="h-5 w-5" />
              </div>
              <h2 className="text-base font-semibold text-[var(--text)]">
                {cat.name}
              </h2>
              <p className="text-xs text-[var(--text2)] leading-relaxed">
                {cat.description}
              </p>
            </div>
          );
        })}
      </section>

      {/* Governance Safeguards */}
      <section className="irei-card p-6 sm:p-8 bg-gradient-to-br from-[var(--blue-xl)] to-[var(--white)]">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="space-y-1.5">
            <div className="mono-label text-[10.5px] text-[var(--amber)]">
              Integrity Rule 01
            </div>
            <h3 className="font-semibold text-base text-[var(--text)]">
              Zero Pay-to-Play Policy
            </h3>
            <p className="text-xs text-[var(--text2)] leading-relaxed">
              Individual awards, directory inclusion, and rankings can never be
              sponsored, bought, or influenced by commercial fees.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="mono-label text-[10.5px] text-[var(--amber)]">
              Integrity Rule 02
            </div>
            <h3 className="font-semibold text-base text-[var(--text)]">
              Institutional Data Transparency
            </h3>
            <p className="text-xs text-[var(--text2)] leading-relaxed">
              Every recognition rationale cites reproducible metrics and exact
              source snapshots so universities can audit nominations independently.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="mono-label text-[10.5px] text-[var(--amber)]">
              Integrity Rule 03
            </div>
            <h3 className="font-semibold text-base text-[var(--text)]">
              Admin &amp; Committee Governance
            </h3>
            <p className="text-xs text-[var(--text2)] leading-relaxed">
              Shortlists and status updates are managed exclusively inside the
              authenticated Admin Governance Portal with audit logging.
            </p>
          </div>
        </div>
      </section>

      {/* Preliminary Candidate Lists */}
      <section className="space-y-8">
        {categories.map((cat) => {
          const catItems = nominations.filter((n) => n.category === cat.name);
          return (
            <div key={cat.name} className="space-y-3">
              <h2 className="text-xl font-light tracking-tight text-[var(--text)]">
                {cat.name} — Preliminary Prototype Candidates
              </h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {catItems.map((item) => {
                  const res = data.researchers.find(
                    (r) => r.id === item.researcher_id
                  );
                  return (
                    <ResearcherSheetButton
                      key={item.id}
                      slug={res ? res.slug : item.researcher_id}
                      className="irei-card irei-card-interactive p-5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="rounded-full bg-[var(--amber-l)] border border-[var(--amber)]/30 px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-[var(--amber)]">
                          {item.status} · {item.cycle_year}
                        </span>
                        <span className="text-[var(--text2)] truncate">
                          {item.field}
                        </span>
                      </div>
                      <div>
                        <div className="text-base font-semibold text-[var(--text)]">
                          {item.researcher_name}
                        </div>
                        <div className="text-xs text-[var(--text2)] truncate">
                          {item.institution_name}
                        </div>
                      </div>
                      <p className="text-xs text-[var(--text2)] leading-relaxed border-t border-[var(--border)] pt-2">
                        {item.rationale}
                      </p>
                    </ResearcherSheetButton>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}

export default function RecognitionPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-[var(--text2)]">
          Loading recognition programme...
        </div>
      }
    >
      <RecognitionContent />
    </Suspense>
  );
}
