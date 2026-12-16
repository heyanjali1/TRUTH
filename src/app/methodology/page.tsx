import React, { Suspense } from "react";
import type { Metadata } from "next";
import { AlertTriangle, CheckCircle2, Database, Scale } from "lucide-react";
import { getSnapshotMeta } from "@/lib/data/repository";
import { formatDate, formatNumber } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Methodology & Standards",
  description:
    "Data sources, preliminary ranking formula, field classification, eligibility, and known limitations.",
};

async function MethodologyContent() {
  const meta = await getSnapshotMeta();
  const isScopus = meta.data_source === "Scopus";
  const collectionDate = meta.collection_date || formatDate(meta.last_updated);

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div
        className="rise-item space-y-3 border-b border-[var(--border)] pb-6"
        style={{ "--i": 0 } as React.CSSProperties}
      >
        <div className="mono-label text-[var(--amber)]">
          Methodology Version: {meta.methodology_version}
        </div>
        <h1 className="text-[clamp(28px,4vw,44px)] font-light tracking-[-0.04em] leading-tight text-[var(--text)]">
          Ranking Methodology, Data Provenance &amp; Limitations
        </h1>
        <p className="text-sm sm:text-base text-[var(--text2)] leading-relaxed">
          {isScopus
            ? `Researcher and publication data sourced from Scopus APIs. Metrics reflect the data accessible through the API credentials used for this prototype. Collection date: ${collectionDate}.`
            : "The India Research Excellence Index is built on transparent, auditable bibliometric workflows. Every indicator shown in this prototype is traceable to actual source records, with clear disclosure of preliminary assumptions and data boundaries."}
        </p>
      </div>

      {/* Explicit Disclaimer */}
      <div
        className="rise-item rounded-[18px] border border-[var(--amber)]/30 bg-[var(--amber-l)] p-5 flex items-start gap-3"
        style={{ "--i": 1 } as React.CSSProperties}
      >
        <AlertTriangle className="h-5 w-5 text-[var(--amber)] shrink-0 mt-0.5" />
        <div className="text-sm space-y-1">
          <div className="font-semibold text-[var(--amber)]">
            {isScopus
              ? "Preliminary Scopus-Based Researcher Rankings Disclaimer"
              : "Preliminary Prototype Ranking Disclaimer"}
          </div>
          <p className="text-xs sm:text-sm text-[var(--text2)] leading-relaxed">
            Rankings and percentiles displayed on this prototype are{" "}
            <strong className="text-[var(--text)]">preliminary</strong> and computed strictly within the pilot
            cohort ({formatNumber(meta.counts.researchers)} researchers across{" "}
            {formatNumber(meta.counts.institutions)} institutions). They are{" "}
            <strong className="text-[var(--text)]">not</strong> an official Scopus ranking,{" "}
            <strong className="text-[var(--text)]">not</strong> the Stanford/Elsevier World&apos;s Top 2%
            Scientists list, and <strong className="text-[var(--text)]">not</strong> a national census.
          </p>
        </div>
      </div>

      {/* 1. Data Sources */}
      <section
        className="irei-card rise-item p-6 space-y-4"
        style={{ "--i": 2 } as React.CSSProperties}
      >
        <div className="flex items-center gap-2 text-[var(--blue)]">
          <Database className="h-5 w-5" />
          <h2 className="text-lg font-semibold text-[var(--text)]">
            1. Data Sources &amp; Modular Provider Architecture
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-sm">
          {isScopus ? (
            <>
              <div className="rounded-2xl border border-[var(--green)]/25 bg-[var(--green-l)] p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--text)]">
                    Active Source: Elsevier Scopus APIs
                  </span>
                  <span className="rounded-full bg-[var(--white)] border border-[var(--green)]/30 px-2.5 py-0.5 font-mono text-[10px] font-medium text-[var(--green)]">
                    Internal Prototype
                  </span>
                </div>
                <p className="text-xs text-[var(--text2)] leading-relaxed">
                  Uses accessible endpoints: <code>Scopus Search (STANDARD)</code>,{" "}
                  <code>Abstract Retrieval (META)</code>, <code>Serial Title (ISSN)</code>, and{" "}
                  <code>Author Retrieval (ENHANCED)</code> for verified current and historical
                  affiliations. Collection date: <strong className="font-mono text-[var(--text)]">{collectionDate}</strong>.
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--text)]">
                    Restricted Scopus Endpoints (403)
                  </span>
                  <span className="rounded-full bg-[var(--orange-l)] border border-[var(--orange)]/25 px-2.5 py-0.5 font-mono text-[10px] text-[var(--orange)]">
                    Inst. Token Required
                  </span>
                </div>
                <p className="text-xs text-[var(--text2)] leading-relaxed">
                  <code>Citation Overview</code> and institution-wide career totals remain
                  inaccessible with the current key. h-index is calculated from
                  retrieved Scopus publication citations, and annual citation
                  trends are marked unavailable rather than fabricated.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-2xl border border-[var(--green)]/25 bg-[var(--green-l)] p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text)]">
                    Active Primary Source: OpenAlex
                  </span>
                  <span className="rounded-full bg-[var(--white)] border border-[var(--green)]/30 px-2.5 py-0.5 font-mono text-[10px] text-[var(--green)]">
                    CC0 Open License
                  </span>
                </div>
                <p className="text-xs text-[var(--text2)] leading-relaxed">
                  Provides open, commercially usable metadata on Indian institutions
                  (ROR-linked), researcher profiles (ORCID-linked), works, citations,
                  h-index, i10-index, and 10-year yearly trends. Snapshot date:{" "}
                  <strong className="font-mono text-[var(--text)]">{formatDate(meta.last_updated)}</strong>.
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text)]">
                    Alternative Source: Elsevier Scopus
                  </span>
                  <span className="rounded-full bg-[var(--blue-xl)] border border-[var(--blue-l)] px-2.5 py-0.5 font-mono text-[10px] text-[var(--blue-d)]">
                    Switchable
                  </span>
                </div>
                <p className="text-xs text-[var(--text2)] leading-relaxed">
                  Set <code>RESEARCH_DATA_SOURCE=scopus</code> in <code>.env.local</code> to
                  switch the application to the Scopus prototype snapshot.
                </p>
              </div>
            </>
          )}
        </div>
      </section>

      {/* 2. Preliminary Composite Formula */}
      <section
        className="irei-card rise-item p-6 space-y-4"
        style={{ "--i": 3 } as React.CSSProperties}
      >
        <div className="flex items-center gap-2 text-[var(--blue)]">
          <Scale className="h-5 w-5" />
          <h2 className="text-lg font-semibold text-[var(--text)]">
            2. Preliminary Ranking Framework &amp; Candidate Metrics
          </h2>
        </div>
        <p className="text-sm text-[var(--text2)] leading-relaxed">
          Raw citation counts vary dramatically across disciplines. To prevent
          cross-discipline distortion, our preliminary engine computes percentile
          ranks{" "}
          <strong className="text-[var(--text)]">
            within each researcher&apos;s primary{" "}
            {isScopus ? "Scopus ASJC-mapped Field (min cohort n ≥ 3)" : "OpenAlex Field"}
          </strong>
          :
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-4">
            <div className="text-3xl font-light text-[var(--blue)]">
              {isScopus ? "45%" : "40%"}
            </div>
            <div className="text-sm font-semibold text-[var(--text)] mt-1">
              Within-Field {isScopus ? "Calculated Scopus " : ""}h-index Percentile
            </div>
            <p className="text-xs text-[var(--text2)] mt-1">
              Captures sustained publication productivity paired with citation
              consistency.
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-4">
            <div className="text-3xl font-light text-[var(--blue)]">35%</div>
            <div className="text-sm font-semibold text-[var(--text)] mt-1">
              Within-Field Log(Citations) Percentile
            </div>
            <p className="text-xs text-[var(--text2)] mt-1">
              Log transformation reduces extreme mega-collaboration skew while
              rewarding cumulative scholarly impact.
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-4">
            <div className="text-3xl font-light text-[var(--blue)]">
              {isScopus ? "10%" : "15%"}
            </div>
            <div className="text-sm font-semibold text-[var(--text)] mt-1">
              {isScopus
                ? "Recent 5-Year (2021–2025) Works Percentile"
                : "5-Year Citation Velocity Percentile"}
            </div>
            <p className="text-xs text-[var(--text2)] mt-1">
              {isScopus
                ? "Counts complete calendar years 2021–2025 from Scopus cover dates (annual citation velocity unavailable without Citation Overview)."
                : "Measures active contemporary research relevance over the trailing 5-year window."}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-4">
            <div className="text-3xl font-light text-[var(--blue)]">10%</div>
            <div className="text-sm font-semibold text-[var(--text)] mt-1">
              Capped Citations per Publication
            </div>
            <p className="text-xs text-[var(--text2)] mt-1">
              Rewards average paper quality, capped at 250 citations/paper to
              prevent single-paper outliers from dominating.
            </p>
          </div>
        </div>
      </section>

      {/* 3. Eligibility, Classification & Quality */}
      <section
        className="irei-card rise-item p-6 space-y-5 text-sm text-[var(--text2)]"
        style={{ "--i": 4 } as React.CSSProperties}
      >
        <h2 className="text-lg font-semibold text-[var(--text)]">
          3. Eligibility, Classification &amp; Data Quality Controls
        </h2>

        <div className="space-y-3">
          {isScopus ? (
            <>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-[var(--green)] mt-0.5 shrink-0" />
                <div>
                  <strong className="text-[var(--text)]">
                    Verified Current Affiliation Priority:
                  </strong>{" "}
                  Primary institutional affiliations prioritize Scopus Author Retrieval{" "}
                  <code>affiliation-current</code> over historical and publication-level
                  affiliations, while preserving <code>historical_affiliations</code> and{" "}
                  <code>publication_affiliations</code> separately.
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-[var(--green)] mt-0.5 shrink-0" />
                <div>
                  <strong className="text-[var(--text)]">ASJC Field Classification:</strong> Uses Elsevier All
                  Science Journal Classification (ASJC) codes retrieved from{" "}
                  <code>Serial Title</code> by journal ISSN, transparently mapped
                  to the platform&apos;s research fields (excluding generic{" "}
                  <code>MULT</code> when discipline-specific ASJC subjects exist).
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-[var(--green)] mt-0.5 shrink-0" />
                <div>
                  <strong className="text-[var(--text)]">Conservative Disambiguation:</strong> Uncertain given-name
                  matches, ambiguous multi-AU-ID results, and unresolvable external
                  affiliation IDs are retained and flagged for verification rather than deleted or guessed.
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-[var(--green)] mt-0.5 shrink-0" />
                <div>
                  <strong className="text-[var(--text)]">Indian Affiliation Eligibility:</strong> Researchers must
                  have an active Indian institution (<code>country_code = IN</code>)
                  as a primary <code>last_known_institution</code> in OpenAlex and
                  at least 16 indexed works to reduce early-career statistical noise.
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-[var(--green)] mt-0.5 shrink-0" />
                <div>
                  <strong className="text-[var(--text)]">Field Classification:</strong> Uses the OpenAlex 4-tier
                  taxonomy (Domain → Field → Sub-Field → Topic) derived from each
                  author&apos;s indexed publication corpus.
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-[var(--green)] mt-0.5 shrink-0" />
                <div>
                  <strong className="text-[var(--text)]">Conservative Disambiguation:</strong> Potential duplicate
                  profiles are flagged in the Admin Data Quality queue for human verification.
                </div>
              </div>
            </>
          )}
        </div>

        <div className="border-t border-[var(--border)] pt-4 text-xs text-[var(--text2)] space-y-1.5">
          <div className="font-semibold text-[var(--text)]">Known Prototype Limitations</div>
          {isScopus ? (
            <ul className="list-disc pl-5 space-y-1">
              <li>
                Internal management prototype cohort (
                <strong className="text-[var(--text)]">{meta.counts.researchers}</strong> verified Scopus
                researchers across <strong className="text-[var(--text)]">{meta.counts.institutions}</strong>{" "}
                institutions and <strong className="text-[var(--text)]">{meta.counts.fields}</strong>{" "}
                fields), not a complete national census of Scopus authors.
              </li>
              <li>
                <code>Citation Overview</code> (<code>403</code>) is inaccessible
                under the developer API key; annual citation time series remain
                unavailable rather than interpolated.
              </li>
              <li>
                Co-authorship fractionalization is not applied, authors exceeding
                the pagination cap are flagged as truncated, and field cohorts
                with fewer than <code>3</code> researchers are marked unranked.
              </li>
            </ul>
          ) : (
            <ul className="list-disc pl-5 space-y-1">
              <li>
                Self-citation filtering and co-authorship fractionalization are
                scheduled for future methodology updates.
              </li>
              <li>
                Current cohort samples top 45 Indian research institutions rather
                than all Indian institutions indexed in OpenAlex.
              </li>
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}

export default function MethodologyPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-[var(--text2)]">
          Loading methodology...
        </div>
      }
    >
      <MethodologyContent />
    </Suspense>
  );
}
