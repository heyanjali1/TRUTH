"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ExternalLink } from "lucide-react";
import { AnimatedBar, useProfileSheet } from "@/components/MotionPrimitives";
import { formatCompactNumber, formatNumber } from "@/lib/utils";

export interface RankingRowItem {
  id: string;
  slug: string;
  full_name: string;
  scopus_author_id: string | null;
  institution_name: string;
  institution_slug: string;
  state: string;
  primary_field: string;
  primary_subfield: string;
  h_index: number;
  cited_by_count: number;
  recent_5yr_citations: number | null;
  recent_5yr_works: number;
  works_count: number;
  citations_per_publication: number | null;
  preliminary_score: number | null;
  overall_rank: number | null;
  field_rank: number | null;
  field_total: number;
  annual_momentum_rank: number;
  data_source: string;
}

interface ExitingRowSnap {
  key: string;
  topInWrap: number;
  height: number;
  rank: number | null;
  item: RankingRowItem;
}

interface RowGeoSnap {
  docTop: number;
  topInWrap: number;
  height: number;
  rank: number | null;
  item: RankingRowItem;
}

export function RankingsTableClient({
  items,
  category,
  activeSort,
  baseParams,
}: {
  items: RankingRowItem[];
  category: "career" | "annual";
  activeSort: string;
  baseParams: Record<string, string | undefined>;
}) {
  const router = useRouter();
  const { openResearcherSheet, openInstitutionSheet } = useProfileSheet();
  const tableWrapRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map());
  const prevSnapRef = useRef<{
    itemsKey: string;
    rows: Map<string, RowGeoSnap>;
  }>({ itemsKey: "", rows: new Map() });
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cleanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef = useRef<number | null>(null);
  const [exitingRows, setExitingRows] = useState<ExitingRowSnap[]>([]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
      if (cleanTimerRef.current) clearTimeout(cleanTimerRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  useLayoutEffect(() => {
    const itemsKey = `${category}::${activeSort}::${items.map((r) => r.id).join("|")}`;
    if (prevSnapRef.current.itemsKey === itemsKey) return;

    const wrap = tableWrapRef.current;
    const wrapRect = wrap?.getBoundingClientRect();
    const scrollY = window.scrollY;
    const vh = window.innerHeight;

    const nextGeo = new Map<string, RowGeoSnap>();
    const visibleEls = new Map<string, HTMLTableRowElement>();

    items.forEach((r) => {
      const el = rowRefs.current.get(r.id);
      if (!el) return;
      // Temporarily clear any lingering inline transform/transition before measuring final position
      el.style.transition = "none";
      el.style.transform = "";
      const rect = el.getBoundingClientRect();
      const rank = category === "annual" ? r.annual_momentum_rank : r.overall_rank;
      nextGeo.set(r.id, {
        docTop: rect.top + scrollY,
        topInWrap: wrapRect ? rect.top - wrapRect.top : el.offsetTop,
        height: rect.height,
        rank,
        item: r,
      });
      if (rect.bottom >= -120 && rect.top <= vh + 120) {
        visibleEls.set(r.id, el);
      }
    });

    const prev = prevSnapRef.current;
    prevSnapRef.current = { itemsKey, rows: nextGeo };

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!prev.itemsKey || reducedMotion) {
      return;
    }

    if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    if (cleanTimerRef.current) clearTimeout(cleanTimerRef.current);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    const nextIds = new Set(items.map((r) => r.id));
    const leaving: ExitingRowSnap[] = [];
    prev.rows.forEach((snap, id) => {
      if (!nextIds.has(id)) {
        leaving.push({
          key: `${id}-${Date.now()}`,
          topInWrap: snap.topInWrap,
          height: snap.height,
          rank: snap.rank,
          item: snap.item,
        });
      }
    });

    const toPlay: Array<{ el: HTMLTableRowElement; isEnter: boolean }> = [];

    items.forEach((r) => {
      const el = visibleEls.get(r.id);
      const geo = nextGeo.get(r.id);
      if (!el || !geo) return;

      const old = prev.rows.get(r.id);
      if (old) {
        const dy = old.docTop - geo.docTop;
        if (Math.abs(dy) >= 1) {
          el.style.animation = "none";
          el.style.transition = "none";
          el.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
          toPlay.push({ el, isEnter: false });
        }
      } else {
        el.style.animation = "none";
        el.style.transition = "none";
        el.style.opacity = "0";
        el.style.transform = "translate3d(0, 10px, 0)";
        toPlay.push({ el, isEnter: true });
      }
    });

    if (toPlay.length > 0 && wrap) {
      void wrap.offsetHeight;
    }

    rafRef.current = requestAnimationFrame(() => {
      if (leaving.length > 0) {
        setExitingRows(leaving.slice(0, 25));
        exitTimerRef.current = setTimeout(() => {
          setExitingRows([]);
        }, 380);
      } else {
        setExitingRows([]);
      }

      for (const { el, isEnter } of toPlay) {
        el.style.transition = isEnter
          ? "transform 0.45s ease-in-out, opacity 0.4s ease-out"
          : "transform 0.45s ease-in-out";
        el.style.transform = "translate3d(0, 0, 0)";
        if (isEnter) {
          el.style.opacity = "1";
        }
      }

      cleanTimerRef.current = setTimeout(() => {
        for (const { el } of toPlay) {
          el.style.transition = "";
          el.style.transform = "";
          el.style.opacity = "";
          el.style.animation = "";
        }
      }, 480);
    });
  }, [items, category, activeSort]);

  function selectSort(sortKey: string) {
    const sp = new URLSearchParams();
    Object.entries(baseParams).forEach(([k, v]) => {
      if (v && v !== "all") sp.set(k, v);
    });
    sp.set("sort", sortKey);
    router.push(`/rankings?${sp.toString()}`);
  }

  function setRowRef(id: string, node: HTMLTableRowElement | null) {
    if (node) rowRefs.current.set(id, node);
    else rowRefs.current.delete(id);
  }

  const metricForBar = (r: RankingRowItem) => {
    switch (activeSort) {
      case "h_index":
        return r.h_index;
      case "citations":
        return r.cited_by_count;
      case "works":
        return r.works_count;
      case "recent_works":
        return r.recent_5yr_works;
      case "recent_citations":
        return r.data_source === "Scopus"
          ? r.recent_5yr_works
          : (r.recent_5yr_citations ?? 0);
      case "cpp":
        return r.citations_per_publication ?? 0;
      case "score":
      default:
        return r.preliminary_score ?? 0;
    }
  };

  const maxBarVal = Math.max(...items.map(metricForBar), 1);

  const sortButtons = [
    { key: "score", label: "Preliminary Score" },
    { key: "h_index", label: "h-index" },
    { key: "citations", label: "Citations" },
    {
      key: items[0]?.data_source === "Scopus" ? "recent_works" : "recent_citations",
      label:
        items[0]?.data_source === "Scopus"
          ? "2021–2025 Works"
          : "5Y Citations",
    },
    { key: "works", label: "Publications" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 px-4 pt-4">
        <span className="mono-label text-[10px] mr-1">Sort by:</span>
        {sortButtons.map((btn) => {
          const isOn = activeSort === btn.key;
          return (
            <button
              key={btn.key}
              type="button"
              onClick={() => selectSort(btn.key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                isOn
                  ? "bg-[var(--blue)] text-[var(--white)] font-semibold"
                  : "border border-[var(--border-strong)] bg-[var(--white)] text-[var(--text2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
              }`}
            >
              {btn.label}
            </button>
          );
        })}
      </div>

      <div ref={tableWrapRef} className="relative overflow-x-auto">
        {exitingRows.length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 overflow-hidden min-w-[900px]"
          >
            {exitingRows.map((ex) => (
              <div
                key={ex.key}
                className="irei-row-exit absolute inset-x-0 flex items-center justify-between gap-4 border-b border-[var(--border)] bg-[var(--white)]/92 px-4 text-sm"
                style={{ top: `${ex.topInWrap}px`, height: `${ex.height}px` }}
              >
                <div className="flex items-center gap-4 min-w-0">
                  <span className="font-mono text-xs font-bold text-[var(--blue)] shrink-0">
                    {ex.rank !== null ? `#${ex.rank}` : "—"}
                  </span>
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--text)] truncate">
                      {ex.item.full_name}
                    </div>
                    <div className="text-[11px] text-[var(--text2)] truncate">
                      {ex.item.institution_name} · {ex.item.primary_field}
                    </div>
                  </div>
                </div>
                <span className="font-mono text-xs text-[var(--amber)] shrink-0">
                  {ex.item.preliminary_score !== null
                    ? ex.item.preliminary_score.toFixed(1)
                    : "n<3"}
                </span>
              </div>
            ))}
          </div>
        )}
        <table className="irei-table w-full min-w-[900px] text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--bg-2)] mono-label text-[10.5px]">
              <th className="py-3.5 px-4">
                {category === "annual" ? "5Y Rank" : "Proto Rank"}
              </th>
              <th className="py-3.5 px-4">Field Rank</th>
              <th className="py-3.5 px-4">Researcher</th>
              <th className="py-3.5 px-4">Institution</th>
              <th className="py-3.5 px-4">Research Field</th>
              <th className="py-3.5 px-4 text-right">h-index</th>
              <th className="py-3.5 px-4 text-right">
                {category === "annual"
                  ? items[0]?.data_source === "Scopus"
                    ? "2021–2025 Works"
                    : "5Y Citations"
                  : "Total Citations"}
              </th>
              <th className="py-3.5 px-4 text-right">Cites/Paper</th>
              <th className="py-3.5 px-4 w-36">Relative Bar</th>
              <th className="py-3.5 px-4 text-right">Score</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)] text-sm">
            {items.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-12 text-center text-[var(--text2)]">
                  No ranked profiles match your current filter selection.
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
                    ref={(node) => setRowRef(r.id, node)}
                    data-rank-row={r.id}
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
                      className={`py-3.5 px-4 font-mono text-xs font-bold ${
                        isTop3 ? "text-[var(--amber)]" : "text-[var(--blue)]"
                      }`}
                    >
                      {displayRank !== null ? `#${displayRank}` : "—"}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-[var(--text2)] whitespace-nowrap">
                      {r.field_rank !== null
                        ? `#${r.field_rank} / ${r.field_total}`
                        : `Unranked (n=${r.field_total})`}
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
                      <div className="flex items-center gap-1.5 text-[11px] text-[var(--text2)] font-mono">
                        {r.scopus_author_id && (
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
                        )}
                        {r.scopus_author_id && <span>·</span>}
                        <span>{r.state}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openInstitutionSheet(r.institution_slug);
                        }}
                        className="text-left text-xs font-medium text-[var(--text)] hover:text-[var(--blue)] hover:underline block max-w-[220px] truncate cursor-pointer"
                      >
                        {r.institution_name}
                      </button>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-xs font-medium text-[var(--text)]">
                        {r.primary_field}
                      </div>
                      <div className="text-[11px] text-[var(--text2)] max-w-[180px] truncate">
                        {r.primary_subfield}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-medium text-[var(--text)] tabular-nums">
                      {r.h_index}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-[var(--text2)] tabular-nums">
                      {category === "annual" && r.data_source === "Scopus"
                        ? formatNumber(r.recent_5yr_works)
                        : formatCompactNumber(
                            category === "annual"
                              ? r.recent_5yr_citations
                              : r.cited_by_count
                          )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-[var(--text2)] tabular-nums">
                      {r.citations_per_publication !== null
                        ? r.citations_per_publication.toFixed(1)
                        : "—"}
                    </td>
                    <td className="py-3.5 px-4">
                      <AnimatedBar value={metricForBar(r)} max={maxBarVal} />
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <span className="inline-block rounded-full border border-[var(--amber)]/30 bg-[var(--amber-l)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--amber)] tabular-nums">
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
    </div>
  );
}
