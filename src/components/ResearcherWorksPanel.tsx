"use client";

import { useEffect, useState } from "react";
import { ExternalLink, BookOpenCheck, Loader2 } from "lucide-react";
import type { ResearcherWork } from "@/lib/types";
import { formatNumber } from "@/lib/utils";

export function ResearcherWorksPanel({
  researcherId,
  initialWorks,
  dataSource = "OpenAlex",
}: {
  researcherId: string;
  initialWorks: ResearcherWork[];
  dataSource?: string;
}) {
  const isScopus = dataSource === "Scopus";
  const [works, setWorks] = useState<ResearcherWork[]>(initialWorks);
  const [loading, setLoading] = useState(!isScopus && initialWorks.length === 0);
  const [sourceNote, setSourceNote] = useState(
    initialWorks.length > 0
      ? `Preloaded ${dataSource} Snapshot`
      : isScopus
        ? "Scopus Snapshot"
        : "Fetching live works..."
  );

  useEffect(() => {
    if (initialWorks.length > 0 || isScopus) return;
    let active = true;
    fetch(`/api/researchers/${encodeURIComponent(researcherId)}/works`)
      .then((res) => res.json())
      .then((data: { works?: ResearcherWork[]; source?: string }) => {
        if (!active) return;
        setWorks(data.works || []);
        setSourceNote(
          data.source === "scopus_snapshot"
            ? "Scopus API Snapshot"
            : data.source === "openalex_live"
              ? "Retrieved live from OpenAlex Works API"
              : `${dataSource} Snapshot`
        );
      })
      .catch(() => {
        if (active) setSourceNote("Unable to load additional works");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [researcherId, initialWorks, isScopus, dataSource]);

  return (
    <div className="irei-card p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div>
          <h2 className="text-base font-semibold text-[var(--text)]">
            Top Cited Publications
          </h2>
          <p className="text-xs text-[var(--text2)] mt-0.5">{sourceNote}</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--blue-l)] bg-[var(--blue-xl)] px-3 py-1 font-mono text-[11px] text-[var(--blue-d)]">
          <BookOpenCheck className="h-3.5 w-3.5" />
          {isScopus ? "Scopus Indexed Works" : "OpenAlex Works"}
        </span>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-8 justify-center text-sm text-[var(--text2)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>Retrieving indexed publications...</span>
        </div>
      ) : works.length === 0 ? (
        <div className="py-6 text-center text-sm text-[var(--text2)]">
          No representative publications loaded for this profile.
        </div>
      ) : (
        <div className="divide-y divide-[var(--border)]">
          {works.map((w) => (
            <div
              key={w.scopus_eid || w.openalex_id || w.title}
              className="py-3.5 space-y-1.5"
            >
              <div className="flex items-start justify-between gap-4">
                <h3 className="text-sm font-medium text-[var(--text)] leading-snug">
                  {w.title}
                </h3>
                <span className="shrink-0 rounded-full border border-[var(--blue-l)] bg-[var(--blue-xl)] px-2.5 py-0.5 font-mono text-xs font-medium text-[var(--blue-d)] tabular-nums">
                  {formatNumber(w.cited_by_count)} cites
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text2)]">
                <span>{w.venue}</span>
                {w.document_type && (
                  <span className="rounded-full bg-[var(--bg-2)] border border-[var(--border)] px-2 py-0.5 text-[10.5px] text-[var(--text2)]">
                    {w.document_type}
                  </span>
                )}
                {w.publication_year && (
                  <span className="font-mono text-[var(--text)]">{w.publication_year}</span>
                )}
                {w.open_access && (
                  <span className="rounded-full bg-[var(--green-l)] border border-[var(--green)]/25 px-2 py-0.5 text-[10.5px] font-medium text-[var(--green)]">
                    Open Access
                  </span>
                )}
                {w.scopus_eid && (
                  <span className="font-mono text-[11px] text-[var(--text2)]">
                    {w.scopus_eid}
                  </span>
                )}
                {w.doi && (
                  <a
                    href={w.doi}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--blue)] hover:underline"
                  >
                    DOI <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              {w.affiliations && w.affiliations.length > 0 && (
                <div className="text-[11px] text-[var(--text2)]">
                  Publication affiliations:{" "}
                  {w.affiliations
                    .map((a) =>
                      [a.institution_name, a.city, a.country]
                        .filter(Boolean)
                        .join(", ")
                    )
                    .join(" · ")}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
