"use client";

import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { useProfileSheet } from "@/components/MotionPrimitives";
import { formatCompactNumber, formatNumber } from "@/lib/utils";

export interface DirectoryRowItem {
  id: string;
  slug: string;
  full_name: string;
  scopus_author_id: string | null;
  openalex_id: string | null;
  orcid: string | null;
  institution_name: string;
  institution_slug: string;
  city: string;
  state: string;
  primary_field: string;
  primary_subfield: string;
  h_index: number;
  cited_by_count: number;
  recent_5yr_citations: number | null;
  recent_pubyear_citations?: number | null;
  works_count: number;
  recent_5yr_works: number;
  preliminary_score: number | null;
  overall_rank: number | null;
  annual_momentum_rank: number;
  data_source: string;
  affiliation_verification_status?: "verified" | "unverified";
}

export function DirectoryTableClient({
  items,
  category,
}: {
  items: DirectoryRowItem[];
  category: "career" | "annual";
}) {
  const { openResearcherSheet, openInstitutionSheet } = useProfileSheet();

  return (
    <div className="overflow-x-auto">
      <table className="irei-table w-full min-w-[820px] text-left border-collapse">
        <thead>
          <tr className="border-b border-[var(--border)] bg-[var(--bg-2)] mono-label text-[10.5px]">
            <th className="py-3.5 px-4">Proto Rank</th>
            <th className="py-3.5 px-4">Researcher</th>
            <th className="py-3.5 px-4">Institution &amp; State</th>
            <th className="py-3.5 px-4">Field &amp; Sub-Field</th>
            <th className="py-3.5 px-4 text-right">h-index</th>
            <th className="py-3.5 px-4 text-right">Citations</th>
            <th className="py-3.5 px-4 text-right">Works</th>
            <th className="py-3.5 px-4 text-right">Score</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)] text-sm">
          {items.length === 0 ? (
            <tr>
              <td colSpan={8} className="py-12 text-center text-[var(--text2)]">
                No researchers matched your current search or filters. Try clearing filters.
              </td>
            </tr>
          ) : (
            items.map((r, idx) => {
              const displayRank =
                category === "annual" ? r.annual_momentum_rank : r.overall_rank;
              const isTop3 = displayRank !== null && displayRank <= 3;

              return (
                <tr
                  key={r.id}
                  onClick={() => openResearcherSheet(r.slug)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openResearcherSheet(r.slug);
                    }
                  }}
                  tabIndex={0}
                  className="rise-item cursor-pointer focus-visible:bg-[var(--blue-xl)]"
                  style={{ "--i": idx } as React.CSSProperties}
                >
                  <td
                    className={`py-3.5 px-4 font-mono text-xs font-semibold whitespace-nowrap ${
                      isTop3 ? "text-[var(--amber)]" : "text-[var(--blue)]"
                    }`}
                  >
                    {displayRank !== null ? `#${displayRank}` : "—"}
                  </td>
                  <td className="py-3.5 px-4">
                    <Link
                      href={`/researchers/${r.slug}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openResearcherSheet(r.slug);
                      }}
                      className="font-medium text-[var(--text)] hover:text-[var(--blue)] hover:underline"
                    >
                      {r.full_name}
                    </Link>
                    <div className="flex items-center gap-2 mt-0.5 text-[11px] text-[var(--text2)] font-mono">
                      {r.scopus_author_id ? (
                        <a
                          href={`https://www.scopus.com/authid/detail.uri?authorId=${r.scopus_author_id}`}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title="Open original Scopus Author Profile"
                          className="inline-flex items-center gap-1 text-[var(--blue)] hover:text-[var(--blue-d)] hover:underline"
                        >
                          AU-ID:{r.scopus_author_id}
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      ) : (
                        <span>{r.openalex_id}</span>
                      )}
                      {r.orcid && <span>· ORCID</span>}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openInstitutionSheet(r.institution_slug);
                      }}
                      className="text-left text-[var(--text)] hover:text-[var(--blue)] hover:underline font-medium block max-w-[260px] truncate cursor-pointer"
                    >
                      {r.institution_name}
                    </button>
                    <div className="text-xs text-[var(--text2)]">
                      {r.city}, {r.state}
                    </div>
                    {r.affiliation_verification_status === "unverified" && (
                      <div className="text-[10px] font-mono text-[var(--amber)]">
                        Current affiliation: Not verified
                      </div>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="text-xs font-medium text-[var(--text)]">
                      {r.primary_field}
                    </div>
                    <div className="text-xs text-[var(--text2)] max-w-[220px] truncate">
                      {r.primary_subfield}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono font-medium text-[var(--text)] tabular-nums">
                    {r.h_index}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-[var(--text2)] tabular-nums">
                    {formatCompactNumber(
                      category === "annual"
                        ? r.recent_5yr_citations ??
                            r.recent_pubyear_citations ??
                            r.cited_by_count
                        : r.cited_by_count
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-[var(--text2)] tabular-nums">
                    {formatNumber(
                      category === "annual" && r.data_source === "Scopus"
                        ? r.recent_5yr_works
                        : r.works_count
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <span className="inline-block rounded-full border border-[var(--blue-l)] bg-[var(--blue-xl)] px-2.5 py-0.5 font-mono text-xs font-medium text-[var(--blue-d)] tabular-nums">
                      {r.preliminary_score !== null
                        ? r.preliminary_score.toFixed(1)
                        : "n<3"}
                    </span>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
