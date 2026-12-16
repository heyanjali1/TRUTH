"use client";

import Link from "next/link";
import { AnimatedBar, useProfileSheet } from "@/components/MotionPrimitives";
import { formatCompactNumber, formatNumber } from "@/lib/utils";

export interface InstitutionRowItem {
  id: string;
  slug: string;
  name: string;
  type: string;
  city: string;
  state: string;
  country?: string;
  country_code: string;
  indexed_researchers_count: number;
  cohort_citations_sum: number;
  cohort_works_sum?: number;
  cited_by_count: number | null;
  works_count: number | null;
  h_index: number | null;
  top_fields: string[];
}

export function InstitutionsTableClient({
  items,
  maxCitations,
}: {
  items: InstitutionRowItem[];
  maxCitations: number;
}) {
  const { openInstitutionSheet } = useProfileSheet();

  return (
    <div className="overflow-x-auto">
      <table className="irei-table w-full min-w-[780px] text-left border-collapse">
        <thead>
          <tr className="border-b border-[var(--border)] bg-[var(--bg-2)] mono-label text-[10.5px]">
            <th className="py-3.5 px-4">Institution</th>
            <th className="py-3.5 px-4">Location &amp; Type</th>
            <th className="py-3.5 px-4 text-right">Scientists</th>
            <th className="py-3.5 px-4 text-right">Works</th>
            <th className="py-3.5 px-4 text-right">Top / Inst h</th>
            <th className="py-3.5 px-4 w-56">Citations</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)] text-sm">
          {items.length === 0 ? (
            <tr>
              <td colSpan={6} className="py-12 text-center text-[var(--text2)]">
                No institutions matched your search or filter selection.
              </td>
            </tr>
          ) : (
            items.map((inst, idx) => {
              const cites = inst.cited_by_count ?? inst.cohort_citations_sum;
              const works = inst.works_count ?? inst.cohort_works_sum ?? 0;
              return (
                <tr
                  key={inst.id}
                  onClick={() => openInstitutionSheet(inst.slug)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openInstitutionSheet(inst.slug);
                    }
                  }}
                  tabIndex={0}
                  className="rise-item cursor-pointer focus-visible:bg-[var(--blue-xl)]"
                  style={{ "--i": Math.min(idx, 24) } as React.CSSProperties}
                >
                  <td className="py-3.5 px-4">
                    <Link
                      href={`/institutions/${inst.slug}`}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openInstitutionSheet(inst.slug);
                      }}
                      className="font-medium text-[var(--text)] hover:text-[var(--blue)] hover:underline"
                    >
                      {inst.name}
                    </Link>
                    {inst.top_fields.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {inst.top_fields.slice(0, 2).map((f) => (
                          <span
                            key={f}
                            className="rounded-full bg-[var(--blue-xl)] border border-[var(--blue-l)] px-2 py-0.5 text-[10px] text-[var(--blue-d)]"
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-[var(--text2)]">
                    <div>
                      {inst.city}, {inst.state}
                    </div>
                    <div className="text-[11px] text-[var(--text2)]">{inst.type}</div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono font-medium text-[var(--blue)]">
                    {formatNumber(inst.indexed_researchers_count)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-[var(--text2)]">
                    {formatCompactNumber(works)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono text-[var(--text2)]">
                    {inst.h_index !== null ? formatNumber(inst.h_index) : "—"}
                  </td>
                  <td className="py-3.5 px-4">
                    <AnimatedBar value={cites} max={maxCitations} />
                    <div className="mt-1 text-right font-mono text-[11px] text-[var(--text2)]">
                      {formatNumber(cites)}
                    </div>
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
