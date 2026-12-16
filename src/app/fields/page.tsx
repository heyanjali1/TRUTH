import Link from "next/link";
import React, { Suspense } from "react";
import type { Metadata } from "next";
import { getFieldsSummary } from "@/lib/data/repository";
import { PrototypeBanner } from "@/components/PrototypeBanner";
import { AnimatedBar, CountUp } from "@/components/MotionPrimitives";
import { formatCompactNumber, formatNumber } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Research Fields & Sub-Fields",
  description:
    "Explore broad research fields, sub-fields, and disciplinary strength across Indian institutions.",
};

async function FieldsContent() {
  const { meta, fields } = await getFieldsSummary();

  const domains = Array.from(new Set(fields.map((f) => f.domain)));
  const maxCitations = Math.max(...fields.map((f) => f.total_citations), 1);

  return (
    <div className="space-y-8">
      <div className="rise-item" style={{ "--i": 0 } as React.CSSProperties}>
        <div className="mono-label text-[var(--amber)]">
          {meta.data_source === "Scopus"
            ? "Scopus ASJC Subject Classification"
            : "OpenAlex Subject Taxonomy"}
        </div>
        <h1 className="text-[clamp(28px,4vw,44px)] font-light tracking-[-0.04em] leading-tight text-[var(--text)] mt-1">
          Research Fields &amp; Sub-Fields Explorer
        </h1>
        <p className="text-sm text-[var(--text2)] mt-1 max-w-3xl">
          Inspect{" "}
          <strong className="font-mono text-[var(--text)]">{fields.length}</strong>{" "}
          broad research fields and their constituent sub-fields represented in
          the India Research Excellence Index prototype.
        </p>
      </div>

      <div className="rise-item" style={{ "--i": 1 } as React.CSSProperties}>
        <PrototypeBanner
          dataSource={meta.data_source}
          lastUpdated={meta.last_updated}
          message={
            meta.data_source === "Scopus"
              ? "Each researcher is mapped from Scopus Serial Title ASJC subject classifications to the closest broad field and sub-field."
              : "Each researcher is mapped to their primary OpenAlex Domain, Field, and Sub-Field based on publication topic distribution."
          }
        />
      </div>

      {domains.map((domain) => {
        const domainFields = fields.filter((f) => f.domain === domain);
        return (
          <section key={domain} className="space-y-4">
            <div className="border-b border-[var(--border)] pb-2 flex items-center justify-between">
              <h2 className="text-xl font-light tracking-tight text-[var(--text)]">
                {domain}
              </h2>
              <span className="mono-label text-[11px]">
                {domainFields.length} fields
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {domainFields.map((f, idx) => (
                <Link
                  key={f.slug}
                  href={`/fields/${f.slug}`}
                  className="irei-card irei-card-interactive rise-item p-5 flex flex-col justify-between space-y-4"
                  style={{ "--i": Math.min(idx, 12) } as React.CSSProperties}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-semibold text-[var(--text)]">
                        {f.name}
                      </h3>
                      <span className="rounded-full bg-[var(--blue-xl)] border border-[var(--blue-l)] px-2.5 py-0.5 font-mono text-xs font-medium text-[var(--blue-d)] shrink-0">
                        {f.researcher_count}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {f.subfields.slice(0, 3).map((sf) => (
                        <span
                          key={sf.slug}
                          className="rounded-full bg-[var(--blue-xl)] border border-[var(--blue-l)] px-2.5 py-0.5 text-[11px] text-[var(--blue-d)]"
                        >
                          {sf.name} ({sf.count})
                        </span>
                      ))}
                      {f.subfields.length > 3 && (
                        <span className="text-[11px] text-[var(--text2)] self-center">
                          +{f.subfields.length - 3} more
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-[var(--border)] pt-3">
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="mono-label text-[10px]">Citations</span>
                        <span className="text-2xl font-light text-[var(--text)]">
                          <CountUp value={f.total_citations} compact />
                        </span>
                      </div>
                      <AnimatedBar
                        value={f.total_citations}
                        max={maxCitations}
                        className="mt-1.5"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <div className="text-[var(--text2)]">Avg h-index</div>
                        <div className="font-mono font-medium text-[var(--text)]">
                          {f.avg_h_index}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[var(--text2)]">Works</div>
                        <div className="font-mono font-medium text-[var(--text)]">
                          {formatCompactNumber(f.total_works)}
                        </div>
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        );
      })}

      <div className="mono-label text-[11px] text-right">
        Total cohort records classified: {formatNumber(meta.counts.researchers)}
      </div>
    </div>
  );
}

export default function FieldsPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-sm text-[var(--text2)]">
          Loading research fields...
        </div>
      }
    >
      <FieldsContent />
    </Suspense>
  );
}
