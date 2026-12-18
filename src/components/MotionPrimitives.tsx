"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { ArrowUpRight, Building2, ExternalLink, MapPin, X } from "lucide-react";
import { ProfileSheetSkeleton } from "@/components/Skeletons";
import type { Institution, Researcher } from "@/lib/types";
import { formatCompactNumber, formatNumber } from "@/lib/utils";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/* ---------------- CountUp ---------------- */
export function CountUp({
  value,
  compact = false,
  decimals = 0,
  suffix = "",
  className = "",
  duration = 1100,
  playOnce = false,
}: {
  value: number;
  compact?: boolean;
  decimals?: number;
  suffix?: string;
  className?: string;
  duration?: number;
  playOnce?: boolean;
}) {
  const [display, setDisplay] = useState<number>(value);
  const playedRef = useRef(false);

  useEffect(() => {
    if (playOnce && playedRef.current) {
      return;
    }
    playedRef.current = true;
    if (prefersReducedMotion()) {
      const raf = requestAnimationFrame(() => setDisplay(value));
      return () => cancelAnimationFrame(raf);
    }
    let raf = 0;
    const start = performance.now();
    const safeDuration = Math.max(100, duration);
    const step = (now: number) => {
      const p = Math.min((now - start) / safeDuration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(value * eased);
      if (p < 1) {
        raf = requestAnimationFrame(step);
      } else {
        setDisplay(value);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, playOnce]);

  const formatted = compact
    ? formatCompactNumber(display)
    : decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString("en-IN");

  return (
    <span className={`tabular-nums ${className}`}>
      {formatted}
      {suffix}
    </span>
  );
}

/* ---------------- AnimatedBar ---------------- */
export function AnimatedBar({
  value,
  max,
  className = "",
}: {
  value: number;
  max: number;
  className?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className={`irei-bar ${className}`}>
      <i style={{ "--w": `${pct.toFixed(2)}%` } as React.CSSProperties} />
    </div>
  );
}

/* ---------------- AnimatedLineChart ---------------- */
export interface LinePoint {
  label: string | number;
  value: number;
}

export function AnimatedLineChart({
  points,
  width = 560,
  height = 170,
  ariaLabel = "Trend chart",
  valueUnit = "",
  variant = "dark",
}: {
  points: LinePoint[];
  width?: number;
  height?: number;
  ariaLabel?: string;
  valueUnit?: string;
  variant?: "dark" | "paper";
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!points.length) {
    return (
      <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] text-xs text-[var(--text2)]">
        Not available in current dataset
      </div>
    );
  }

  const mx = Math.max(...points.map((p) => p.value), 1) * 1.1;
  const coords = points.map((p, i) => {
    const x =
      points.length === 1
        ? width / 2
        : 12 + (i * (width - 24)) / (points.length - 1);
    const y = height - 12 - (p.value / mx) * (height - 24);
    return [x, y] as const;
  });

  const pathD = coords
    .map((q, i) => `${i === 0 ? "M" : "L"}${q[0].toFixed(1)} ${q[1].toFixed(1)}`)
    .join("");
  const areaD = `${pathD}L${coords[coords.length - 1][0].toFixed(1)} ${height}L${coords[0][0].toFixed(1)} ${height}Z`;

  const dotColor = variant === "paper" ? "#0067c0" : "#004c8c";

  return (
    <div className="relative">
      {hoverIdx !== null && points[hoverIdx] && (
        <div className="pointer-events-none absolute top-0 right-0 z-10">
          <span className="inline-block rounded-full border border-[var(--border-strong)] bg-[var(--white)] px-2.5 py-0.5 font-mono text-[10.5px] text-[var(--text)] shadow-sm whitespace-nowrap">
            {points[hoverIdx].label}: {formatNumber(points[hoverIdx].value)}
            {valueUnit ? ` ${valueUnit}` : ""}
          </span>
        </div>
      )}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto"
        role="img"
        aria-label={ariaLabel}
      >
        <path className="irei-area" d={areaD} />
        <path className="irei-draw" pathLength={1} d={pathD} />
        {coords.map((q, i) => (
          <circle
            key={`${points[i].label}-${i}`}
            cx={Number(q[0].toFixed(2))}
            cy={Number(q[1].toFixed(2))}
            r={hoverIdx === i ? 5.5 : 3.2}
            fill={dotColor}
            className="irei-svg-dot cursor-pointer"
            onMouseEnter={() => setHoverIdx(i)}
            onMouseLeave={() => setHoverIdx(null)}
          />
        ))}
      </svg>
    </div>
  );
}

/* ---------------- AnimatedColumnsChart ---------------- */
export function AnimatedColumnsChart({
  points,
  ariaLabel = "Column chart",
}: {
  points: LinePoint[];
  ariaLabel?: string;
}) {
  if (!points.length) {
    return (
      <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] text-xs text-[var(--text2)]">
        Not available in current dataset
      </div>
    );
  }
  const maxVal = Math.max(...points.map((p) => p.value), 1);

  return (
    <div className="irei-cols" role="img" aria-label={ariaLabel}>
      {points.map((p) => {
        const pct = Math.max(3, (p.value / maxVal) * 85);
        return (
          <div key={String(p.label)} title={`${p.label}: ${formatNumber(p.value)}`}>
            <span className="font-mono text-[10px] text-[var(--text2)] truncate max-w-full">
              {formatCompactNumber(p.value)}
            </span>
            <i style={{ "--h": `${pct.toFixed(1)}%` } as React.CSSProperties} />
            <span className="font-mono text-[10px] text-[var(--text2)]">
              {String(p.label).slice(-2)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- AnimatedDonutChart ---------------- */
export interface DonutPart {
  label: string;
  value: number;
}

const DONUT_COLORS = [
  "#0067c0",
  "#c25410",
  "#137333",
  "#8f6906",
  "#b8332a",
  "#004c8c",
];

export function AnimatedDonutChart({
  parts,
  ariaLabel = "Distribution donut chart",
  size = 152,
}: {
  parts: DonutPart[];
  ariaLabel?: string;
  size?: number;
}) {
  const top = parts.slice(0, 6);
  const rest = parts.slice(6).reduce((acc, p) => acc + p.value, 0);
  const normalized = rest > 0 ? [...top.slice(0, 5), { label: "Other fields", value: rest }] : top;
  const total = Math.max(
    normalized.reduce((acc, p) => acc + p.value, 0),
    1
  );

  const segments = normalized.reduce<
    Array<{ label: string; value: number; pct: number; dashOffset: number; color: string }>
  >((acc, p, idx) => {
    const pct = (p.value / total) * 100;
    const prevEnd = acc.length > 0 ? acc[acc.length - 1].pct - acc[acc.length - 1].dashOffset : 0;
    acc.push({
      label: p.label,
      value: p.value,
      pct,
      dashOffset: -prevEnd,
      color: DONUT_COLORS[idx % DONUT_COLORS.length],
    });
    return acc;
  }, []);

  return (
    <div className="flex flex-wrap items-center gap-5">
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        role="img"
        aria-label={ariaLabel}
        className="shrink-0"
      >
        <circle
          cx="18"
          cy="18"
          r="15.9155"
          fill="none"
          stroke="#e7e9ec"
          strokeWidth="5"
        />
        {segments.map((seg) => (
          <circle
            key={seg.label}
            className="irei-seg"
            cx="18"
            cy="18"
            r="15.9155"
            stroke={seg.color}
            style={{
              "--p": seg.pct.toFixed(2),
              strokeDashoffset: seg.dashOffset.toFixed(2),
            } as React.CSSProperties}
            transform="rotate(-90 18 18)"
          />
        ))}
      </svg>

      <div className="space-y-1.5 min-w-0 flex-1">
        {normalized.map((p, idx) => {
          const pct = Math.round((p.value / total) * 100);
          return (
            <div key={p.label} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate text-[var(--text2)]">
                <span
                  className="mr-1.5 inline-block"
                  style={{ color: DONUT_COLORS[idx % DONUT_COLORS.length] }}
                >
                  ●
                </span>
                {p.label}
              </span>
              <strong className="font-mono text-[var(--text)] shrink-0">{pct}%</strong>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- PageMotionShell ---------------- */
function RouteMotionObserver({
  mainRef,
}: {
  mainRef: React.RefObject<HTMLElement | null>;
}) {
  const pathname = usePathname();

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    if (prefersReducedMotion()) {
      el.classList.remove("out", "rise");
      el.classList.add("go");
      return;
    }
    el.classList.remove("rise", "go");
    el.classList.add("out");
    const t1 = setTimeout(() => {
      el.classList.remove("out");
      el.classList.add("rise", "go");
    }, 90);
    const t2 = setTimeout(() => {
      el.classList.remove("rise");
    }, 1800);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [pathname, mainRef]);

  return null;
}

export function PageMotionShell({ children }: { children: React.ReactNode }) {
  const mainRef = useRef<HTMLElement | null>(null);

  return (
    <main
      ref={mainRef}
      className="irei-main rise go flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-7 pb-16"
    >
      <React.Suspense fallback={null}>
        <RouteMotionObserver mainRef={mainRef} />
      </React.Suspense>
      {children}
    </main>
  );
}

/* ---------------- Slide-In Profile Sheet (#sheet) ---------------- */
type SheetPayload =
  | {
      type: "researcher";
      dataSource: string;
      researcher: Researcher;
    }
  | {
      type: "institution";
      dataSource: string;
      institution: Institution;
      researchers: Array<{
        id: string;
        slug: string;
        full_name: string;
        scopus_author_id: string | null;
        primary_field: string;
        h_index: number;
        cited_by_count: number;
        works_count: number;
        overall_rank: number | null;
      }>;
      fieldBreakdown: Array<{ name: string; count: number; citations: number }>;
      yearlyTrends: Array<{ year: number; works: number; citations: number | null }>;
    };

interface ProfileSheetContextValue {
  openResearcherSheet: (slugOrId: string) => void;
  openInstitutionSheet: (slugOrId: string) => void;
  closeSheet: () => void;
}

const ProfileSheetContext = createContext<ProfileSheetContextValue>({
  openResearcherSheet: () => {},
  openInstitutionSheet: () => {},
  closeSheet: () => {},
});

export function useProfileSheet() {
  return useContext(ProfileSheetContext);
}

export function ProfileSheetProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [payload, setPayload] = useState<SheetPayload | null>(null);
  const [sheetGo, setSheetGo] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const closeSheet = useCallback(() => {
    setOpen(false);
    setSheetGo(false);
  }, []);

  const fetchSheet = useCallback(async (type: "researcher" | "institution", id: string) => {
    setOpen(true);
    setLoading(true);
    setError("");
    setSheetGo(false);
    try {
      const res = await fetch(
        `/api/profiles?type=${type}&id=${encodeURIComponent(id)}`
      );
      if (!res.ok) {
        setError("Unable to load profile details.");
        setPayload(null);
        return;
      }
      const json = (await res.json()) as SheetPayload;
      setPayload(json);
      setTimeout(() => setSheetGo(true), 50);
    } catch {
      setError("Network error while loading profile.");
      setPayload(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const openResearcherSheet = useCallback(
    (id: string) => {
      void fetchSheet("researcher", id);
    },
    [fetchSheet]
  );

  const openInstitutionSheet = useCallback(
    (id: string) => {
      void fetchSheet("institution", id);
    },
    [fetchSheet]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) {
        closeSheet();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, closeSheet]);

  useEffect(() => {
    if (open) {
      closeBtnRef.current?.focus();
    }
  }, [open]);

  return (
    <ProfileSheetContext.Provider
      value={{ openResearcherSheet, openInstitutionSheet, closeSheet }}
    >
      {children}

      <div
        className={`irei-sheet-backdrop ${open ? "open" : ""}`}
        onClick={closeSheet}
        aria-hidden="true"
      />

      <aside
        className={`irei-sheet ${open ? "open" : ""} ${sheetGo ? "go" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={
          payload?.type === "institution" ? "Institution profile" : "Scientist profile"
        }
      >
        <div className="flex items-center justify-between gap-3">
          <button
            ref={closeBtnRef}
            type="button"
            onClick={closeSheet}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-2)] px-3 py-1 text-xs text-[var(--text2)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" /> Close
          </button>

          {payload?.type === "researcher" && (
            <Link
              href={`/researchers/${payload.researcher.slug}`}
              onClick={closeSheet}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--blue)] hover:underline"
            >
              Full profile page <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          )}
          {payload?.type === "institution" && (
            <Link
              href={`/institutions/${payload.institution.slug}`}
              onClick={closeSheet}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--blue)] hover:underline"
            >
              Full institution page <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>

        {loading && <ProfileSheetSkeleton />}

        {!loading && error && (
          <div className="mt-6 rounded-xl border border-[var(--amber)]/30 bg-[var(--amber-l)] p-4 text-xs text-[var(--amber)]">
            {error}
          </div>
        )}

        {!loading && payload?.type === "researcher" && (
          <div key={payload.researcher.id} className="mt-5 space-y-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-2xl font-light tracking-tight text-[var(--text)]">
                  {payload.researcher.full_name}
                </h2>
                {payload.researcher.field_rank !== null ? (
                  <span
                    data-sheet-field-rank
                    className="inline-flex items-center rounded-full bg-[var(--blue-xl)] border border-[var(--blue-l)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--blue-d)] whitespace-nowrap"
                  >
                    Field rank #{payload.researcher.field_rank} of {payload.researcher.field_total}
                  </span>
                ) : (
                  <span
                    data-sheet-field-rank
                    className="inline-flex items-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-2)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--text2)] whitespace-nowrap"
                  >
                    Field rank n={payload.researcher.field_total}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => openInstitutionSheet(payload.researcher.institution_slug)}
                className="mt-1 inline-flex items-center gap-1.5 text-left text-sm text-[var(--blue)] hover:underline cursor-pointer"
              >
                <Building2 className="h-3.5 w-3.5 shrink-0" />
                {payload.researcher.current_affiliation?.institution_name ||
                  payload.researcher.institution_name}
              </button>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--text2)]">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3" />
                  {payload.researcher.city}, {payload.researcher.state}
                </span>
                {payload.researcher.scopus_author_id && (
                  <a
                    href={`https://www.scopus.com/authid/detail.uri?authorId=${payload.researcher.scopus_author_id}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--blue)] hover:underline"
                  >
                    · AU-ID:{payload.researcher.scopus_author_id}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className="inline-block rounded-full bg-[var(--blue-xl)] border border-[var(--blue-l)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--blue-d)]">
                  {payload.researcher.primary_field}
                </span>
                {payload.researcher.affiliation_verification_status === "unverified" ? (
                  <span className="inline-block rounded-full border border-[var(--amber)]/30 bg-[var(--amber-l)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--amber)]">
                    Affiliation Not Verified
                  </span>
                ) : (
                  <span className="inline-block rounded-full border border-[var(--green)]/25 bg-[var(--green-l)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--green)]">
                    Scopus Current Verified
                  </span>
                )}
              </div>
            </div>

            <p className="text-xs text-[var(--text2)] leading-relaxed">
              Preliminary Cohort Rank{" "}
              <strong className="text-[var(--text)]">
                {payload.researcher.overall_rank !== null
                  ? `#${payload.researcher.overall_rank}`
                  : "Unranked (n < 3)"}
              </strong>{" "}
              · Field Rank{" "}
              <strong className="text-[var(--text)]">
                {payload.researcher.field_rank !== null
                  ? `#${payload.researcher.field_rank} of ${payload.researcher.field_total}`
                  : `n=${payload.researcher.field_total}`}
              </strong>{" "}
              in {payload.researcher.primary_field}.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div className="irei-card p-3.5">
                <div className="mono-label">h-index</div>
                <div className="mt-1 text-3xl font-light text-[var(--text)]">
                  <CountUp value={payload.researcher.h_index} duration={520} playOnce />
                </div>
              </div>
              <div className="irei-card p-3.5">
                <div className="mono-label">Citations</div>
                <div className="mt-1 text-3xl font-light text-[var(--text)]">
                  <CountUp value={payload.researcher.cited_by_count} duration={520} playOnce />
                </div>
              </div>
              <div className="irei-card p-3.5">
                <div className="mono-label">Works</div>
                <div className="mt-1 text-3xl font-light text-[var(--text)]">
                  <CountUp value={payload.researcher.works_count} duration={520} playOnce />
                </div>
              </div>
              <div className="irei-card p-3.5">
                <div className="mono-label">i10-index</div>
                <div className="mt-1 text-3xl font-light text-[var(--text)]">
                  <CountUp value={payload.researcher.i10_index} duration={520} playOnce />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--text)]">
                  Publications per year
                </h3>
                <span className="font-mono text-[10px] text-[var(--text2)]">
                  REAL COUNTS
                </span>
              </div>
              <AnimatedLineChart
                points={payload.researcher.counts_by_year.map((c) => ({
                  label: c.year,
                  value: c.works_count,
                }))}
                width={400}
                height={145}
                valueUnit="works"
                ariaLabel={`Publications per year for ${payload.researcher.full_name}`}
              />
              {!payload.researcher.counts_by_year.some(
                (c) => c.cited_by_count !== null
              ) && (
                <div className="text-[11px] text-[var(--text2)]">
                  Annual citation breakdown: Not available in current dataset (Citation Overview restricted).
                </div>
              )}
            </div>

            {payload.researcher.historical_affiliations &&
              payload.researcher.historical_affiliations.length > 0 && (
                <div className="space-y-2 border-t border-[var(--border)] pt-4">
                  <div className="mono-label">Previous affiliations</div>
                  <div className="space-y-1.5">
                    {payload.researcher.historical_affiliations
                      .slice(0, 4)
                      .map((h, i) => (
                        <div
                          key={`${h.institution_name}-${i}`}
                          className="flex items-center justify-between gap-2 text-xs text-[var(--text2)]"
                        >
                          <span className="truncate">{h.institution_name}</span>
                          {h.period && (
                            <span className="font-mono text-[11px] shrink-0">
                              {h.period}
                            </span>
                          )}
                        </div>
                      ))}
                  </div>
                </div>
              )}

            {payload.researcher.scopus_author_id && (
              <a
                href={`https://www.scopus.com/authid/detail.uri?authorId=${payload.researcher.scopus_author_id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-[var(--blue)] hover:underline"
              >
                Verify on Scopus <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        )}

        {!loading && payload?.type === "institution" && (
          <div className="mt-5 space-y-5">
            <div>
              <h2 className="text-2xl font-light tracking-tight text-[var(--text)]">
                {payload.institution.name}
              </h2>
              <p className="mt-1 text-xs text-[var(--text2)]">
                {payload.institution.city}, {payload.institution.state} ·{" "}
                {payload.institution.type}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="irei-card p-3.5">
                <div className="mono-label">Scientists</div>
                <div className="mt-1 text-3xl font-light text-[var(--text)]">
                  <CountUp value={payload.institution.indexed_researchers_count} />
                </div>
              </div>
              <div className="irei-card p-3.5">
                <div className="mono-label">Cohort Citations</div>
                <div className="mt-1 text-3xl font-light text-[var(--text)]">
                  <CountUp
                    value={
                      payload.institution.cited_by_count ??
                      payload.institution.cohort_citations_sum
                    }
                    compact
                  />
                </div>
              </div>
              <div className="irei-card p-3.5">
                <div className="mono-label">Cohort Works</div>
                <div className="mt-1 text-3xl font-light text-[var(--text)]">
                  <CountUp
                    value={
                      payload.institution.works_count ??
                      payload.institution.cohort_works_sum ??
                      0
                    }
                    compact
                  />
                </div>
              </div>
              <div className="irei-card p-3.5">
                <div className="mono-label">Top h-index</div>
                <div className="mt-1 text-3xl font-light text-[var(--text)]">
                  <CountUp
                    value={
                      payload.researchers.length
                        ? Math.max(...payload.researchers.map((r) => r.h_index))
                        : 0
                    }
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="mono-label">
                Indexed Scientists ({payload.researchers.length})
              </div>
              {payload.researchers.length === 0 ? (
                <p className="text-xs text-[var(--text2)]">
                  No researchers currently map to this institution as their primary Scopus affiliation.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {payload.researchers.slice(0, 15).map((r, idx) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => openResearcherSheet(r.slug)}
                      className="irei-row w-full grid grid-cols-[28px_1fr_76px] items-center gap-2 py-2.5 text-left cursor-pointer"
                    >
                      <span
                        className={`font-light text-lg ${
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
                          {r.primary_field}
                        </div>
                      </div>
                      <div className="text-right font-mono text-xs text-[var(--text)]">
                        h:{r.h_index}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </aside>
    </ProfileSheetContext.Provider>
  );
}

/* ---------------- Click Triggers for Server Pages ---------------- */
export function ResearcherSheetButton({
  slug,
  children,
  className = "",
}: {
  slug: string;
  children: React.ReactNode;
  className?: string;
}) {
  const { openResearcherSheet } = useProfileSheet();
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => openResearcherSheet(slug)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openResearcherSheet(slug);
        }
      }}
      className={`cursor-pointer ${className}`}
    >
      {children}
    </div>
  );
}

export function InstitutionSheetButton({
  slug,
  children,
  className = "",
}: {
  slug: string;
  children: React.ReactNode;
  className?: string;
}) {
  const { openInstitutionSheet } = useProfileSheet();
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => openInstitutionSheet(slug)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openInstitutionSheet(slug);
        }
      }}
      className={`cursor-pointer ${className}`}
    >
      {children}
    </div>
  );
}
