"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Building2,
  MapPin,
  RotateCcw,
  Users,
  X,
} from "lucide-react";
import { CountUp } from "@/components/MotionPrimitives";
import { useLandscapeSync } from "@/components/LandscapeSyncContext";
import {
  classifyValue,
  computeSteppedClasses,
  INDIA_MAP_GEOMETRY,
  MAP_NEUTRAL_GREY,
  resolveMapRegionName,
  type LandscapeMapResearcherRecord,
} from "@/lib/data/india-state-map";
import { formatCompactNumber, formatNumber } from "@/lib/utils";

type MapMetric = "researchers" | "institutions" | "citations";
type AnimationPhase = "idle" | "reset" | "animating" | "settled";

interface RegionAggregate {
  name: string;
  code: string;
  dataStateNames: string[];
  researchers: number;
  institutions: number;
  citations: number;
  records: LandscapeMapResearcherRecord[];
}

interface UnmappedRegionSummary {
  dataState: string;
  researchers: number;
  institutions: number;
  citations: number;
}

const METRIC_LABELS: Record<MapMetric, string> = {
  researchers: "Researchers",
  institutions: "Institutions",
  citations: "Cohort citations",
};

const TINY_UT_MARKER_AREA_THRESHOLD = 65;
const LABEL_MIN_AREA = 1500;
const LABEL_COUNT = 9;

function formatShortCitations(val: number): string {
  if (val >= 100000) return `${Math.round(val / 1000)}K`;
  if (val >= 10000) return `${(val / 1000).toFixed(1)}K`;
  if (val >= 1000) return `${(val / 1000).toFixed(1)}K`;
  return String(val);
}

function formatRangeValue(val: number, metric: MapMetric): string {
  if (metric === "citations") return formatShortCitations(val);
  return formatNumber(val);
}

export function LandscapeIndiaSvgFallback({
  records,
  fields,
  totalNationalCohortResearchers,
}: {
  records: LandscapeMapResearcherRecord[];
  fields: string[];
  totalNationalCohortResearchers: number;
}) {
  const {
    hoveredMapRegion,
    setHoveredMapRegion,
    selectedMapRegion,
    setSelectedMapRegion,
  } = useLandscapeSync();

  const [metric, setMetric] = useState<MapMetric>("researchers");
  const [selectedField, setSelectedField] = useState<string>("all");
  const [animPhase, setAnimPhase] = useState<AnimationPhase>("idle");
  const [stepCReady, setStepCReady] = useState(false);
  const [countRunKey, setCountRunKey] = useState(0);
  const [top5RunKey, setTop5RunKey] = useState(0);
  const [top5DelayBase, setTop5DelayBase] = useState(1.4);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(
    null
  );

  const cardRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const hasAutoPlayedRef = useRef(false);

  const clearScheduledTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const playSequence = useCallback(() => {
    clearScheduledTimers();
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      setAnimPhase("settled");
      setStepCReady(true);
      setCountRunKey((k) => k + 1);
      setTop5RunKey((k) => k + 1);
      return;
    }

    // Snap back cleanly without transition on mounted paths, then animate on next frame
    setAnimPhase("reset");
    setStepCReady(false);

    const raf1 = requestAnimationFrame(() => {
      const raf2 = requestAnimationFrame(() => {
        setAnimPhase("animating");
        setTop5DelayBase(1.4);
        setTop5RunKey((k) => k + 1);
        const stepCTimer = window.setTimeout(() => {
          setStepCReady(true);
          setCountRunKey((k) => k + 1);
        }, 1400);
        const settleTimer = window.setTimeout(() => {
          setAnimPhase("settled");
        }, 2050);
        timersRef.current.push(stepCTimer, settleTimer);
      });
      timersRef.current.push(raf2 as unknown as number);
    });
    timersRef.current.push(raf1 as unknown as number);
  }, [clearScheduledTimers]);

  // Trigger Step A -> B -> C once when the card enters the viewport AND data is ready
  useEffect(() => {
    const el = cardRef.current;
    if (!el || hasAutoPlayedRef.current) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced || records.length === 0) {
      const raf = requestAnimationFrame(() => {
        hasAutoPlayedRef.current = true;
        setAnimPhase("settled");
        setStepCReady(true);
      });
      return () => cancelAnimationFrame(raf);
    }

    const triggerOnce = () => {
      if (hasAutoPlayedRef.current) return;
      hasAutoPlayedRef.current = true;
      obs.disconnect();
      window.removeEventListener("scroll", checkViewport);
      window.removeEventListener("resize", checkViewport);
      playSequence();
    };

    const checkViewport = () => {
      if (hasAutoPlayedRef.current) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight;
      const visiblePx = Math.min(rect.bottom, vh) - Math.max(rect.top, 0);
      if (visiblePx >= 48) {
        triggerOnce();
      }
    };

    const obs = new IntersectionObserver(
      (entries) => {
        if (
          entries.some(
            (e) => e.isIntersecting && (e.intersectionRatio >= 0.05 || e.boundingClientRect.top < window.innerHeight - 40)
          )
        ) {
          triggerOnce();
        }
      },
      { threshold: [0.05, 0.15, 0.3] }
    );
    obs.observe(el);
    window.addEventListener("scroll", checkViewport, { passive: true });
    window.addEventListener("resize", checkViewport, { passive: true });

    const initialRaf = requestAnimationFrame(checkViewport);

    return () => {
      cancelAnimationFrame(initialRaf);
      obs.disconnect();
      window.removeEventListener("scroll", checkViewport);
      window.removeEventListener("resize", checkViewport);
    };
  }, [records.length, playSequence]);

  useEffect(() => clearScheduledTimers, [clearScheduledTimers]);

  // Close selected panel on Escape
  useEffect(() => {
    if (!selectedMapRegion) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSelectedMapRegion(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedMapRegion, setSelectedMapRegion]);

  // Filter records by selected broad field
  const filteredRecords = useMemo(() => {
    if (selectedField === "all") return records;
    return records.filter((r) => r.primary_field === selectedField);
  }, [records, selectedField]);

  // Aggregate metrics cleanly from real records into the 36 official map regions
  const { regionMap, unmappedRows, mappedTotals, allIndiaTotals } = useMemo(() => {
    const byRegion = new Map<
      string,
      {
        name: string;
        code: string;
        dataStates: Map<string, number>;
        institutions: Set<string>;
        citations: number;
        records: LandscapeMapResearcherRecord[];
      }
    >();

    for (const reg of INDIA_MAP_GEOMETRY.regions) {
      byRegion.set(reg.name, {
        name: reg.name,
        code: reg.code,
        dataStates: new Map(),
        institutions: new Set(),
        citations: 0,
        records: [],
      });
    }

    const unmapped = new Map<
      string,
      { researchers: number; institutions: Set<string>; citations: number }
    >();
    const allInsts = new Set<string>();
    const mappedInsts = new Set<string>();
    let allCitations = 0;
    let mappedResearchers = 0;
    let mappedCitations = 0;

    for (const r of filteredRecords) {
      allInsts.add(r.institution_id);
      allCitations += r.cited_by_count;
      const mapName = resolveMapRegionName(r.state);
      const bucket = mapName ? byRegion.get(mapName) : undefined;
      if (bucket) {
        mappedResearchers += 1;
        mappedCitations += r.cited_by_count;
        mappedInsts.add(r.institution_id);
        bucket.institutions.add(r.institution_id);
        bucket.citations += r.cited_by_count;
        bucket.records.push(r);
        bucket.dataStates.set(
          r.state,
          (bucket.dataStates.get(r.state) ?? 0) + 1
        );
      } else {
        const key = r.state || "Unspecified";
        const u = unmapped.get(key) || {
          researchers: 0,
          institutions: new Set<string>(),
          citations: 0,
        };
        u.researchers += 1;
        u.institutions.add(r.institution_id);
        u.citations += r.cited_by_count;
        unmapped.set(key, u);
      }
    }

    const aggMap = new Map<string, RegionAggregate>();
    for (const [k, v] of byRegion.entries()) {
      const sortedDataStates = Array.from(v.dataStates.entries())
        .sort((a, b) => b[1] - a[1])
        .map((e) => e[0]);
      aggMap.set(k, {
        name: v.name,
        code: v.code,
        dataStateNames: sortedDataStates,
        researchers: v.records.length,
        institutions: v.institutions.size,
        citations: v.citations,
        records: v.records,
      });
    }

    const unmappedList: UnmappedRegionSummary[] = Array.from(
      unmapped.entries()
    ).map(([dataState, u]) => ({
      dataState,
      researchers: u.researchers,
      institutions: u.institutions.size,
      citations: u.citations,
    }));

    return {
      regionMap: aggMap,
      unmappedRows: unmappedList,
      mappedTotals: {
        researchers: mappedResearchers,
        institutions: mappedInsts.size,
        citations: mappedCitations,
      },
      allIndiaTotals: {
        researchers: filteredRecords.length,
        institutions: allInsts.size,
        citations: allCitations,
      },
    };
  }, [filteredRecords]);

  // 5-class quantile scale, fill stagger order (lowest -> highest), Top 5, and labelled large states
  const { steppedClasses, maxVal, orderMap, top5Regions, labelledRegionSet } =
    useMemo(() => {
      const entries: Array<{
        name: string;
        val: number;
        resCount: number;
        area: number;
      }> = [];

      for (const reg of INDIA_MAP_GEOMETRY.regions) {
        const agg = regionMap.get(reg.name);
        const val = agg
          ? metric === "researchers"
            ? agg.researchers
            : metric === "institutions"
              ? agg.institutions
              : agg.citations
          : 0;
        entries.push({
          name: reg.name,
          val,
          resCount: agg?.researchers ?? 0,
          area: reg.area,
        });
      }

      const classes = computeSteppedClasses(entries.map((e) => e.val));
      const maxV = entries.reduce((acc, e) => Math.max(acc, e.val), 0);

      // Step B stagger order: lowest value -> highest value across all 36 states
      const sortedAsc = [...entries].sort(
        (a, b) => a.val - b.val || a.name.localeCompare(b.name)
      );
      const oMap = new Map<string, number>();
      sortedAsc.forEach((item, idx) => oMap.set(item.name, idx));

      const top5 = [...entries]
        .filter((e) => e.val > 0)
        .sort((a, b) => b.val - a.val || a.name.localeCompare(b.name))
        .slice(0, 5);

      // Top 9 largest-metric states among large geographic states (hidden on mobile)
      const labelWinners = [...entries]
        .filter((e) => e.val > 0 && e.area >= LABEL_MIN_AREA)
        .sort((a, b) => b.val - a.val || a.area - b.area)
        .slice(0, LABEL_COUNT)
        .map((e) => e.name);

      return {
        steppedClasses: classes,
        maxVal: maxV,
        orderMap: oMap,
        top5Regions: top5,
        labelledRegionSet: new Set(labelWinners),
      };
    }, [regionMap, metric]);

  function getRegionMetricValue(agg: RegionAggregate | undefined): number {
    if (!agg) return 0;
    if (metric === "researchers") return agg.researchers;
    if (metric === "institutions") return agg.institutions;
    return agg.citations;
  }

  function formatMetricValue(val: number, currentMetric: MapMetric): string {
    if (currentMetric === "citations") return formatShortCitations(val);
    return formatNumber(val);
  }

  function handleMetricChange(nextMetric: MapMetric) {
    if (nextMetric === metric) return;
    setMetric(nextMetric);
    if (animPhase === "settled") {
      setTop5DelayBase(0);
      setTop5RunKey((k) => k + 1);
    }
  }

  function handleFieldChange(nextField: string) {
    if (nextField === selectedField) return;
    setSelectedField(nextField);
    if (animPhase === "settled") {
      setTop5DelayBase(0);
      setTop5RunKey((k) => k + 1);
    }
  }

  // Selected state profile breakdown
  const selectedProfile = useMemo(() => {
    if (!selectedMapRegion) return null;
    const agg = regionMap.get(selectedMapRegion);
    if (!agg) return null;

    const instMap = new Map<
      string,
      { name: string; slug: string; count: number; citations: number }
    >();
    const fieldMap = new Map<string, number>();

    for (const r of agg.records) {
      const instEntry = instMap.get(r.institution_id) || {
        name: r.institution_name,
        slug: r.institution_slug,
        count: 0,
        citations: 0,
      };
      instEntry.count += 1;
      instEntry.citations += r.cited_by_count;
      instMap.set(r.institution_id, instEntry);

      fieldMap.set(r.primary_field, (fieldMap.get(r.primary_field) ?? 0) + 1);
    }

    const topInsts = Array.from(instMap.values())
      .sort((a, b) => b.count - a.count || b.citations - a.citations)
      .slice(0, 5);

    const topResearchers = [...agg.records]
      .sort(
        (a, b) =>
          (b.preliminary_score ?? -1) - (a.preliminary_score ?? -1) ||
          (a.overall_rank ?? 999999) - (b.overall_rank ?? 999999) ||
          b.h_index - a.h_index
      )
      .slice(0, 5);

    const topFields = Array.from(fieldMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    const primaryDataState = agg.dataStateNames[0] ?? agg.name;
    const indiaSharePct =
      allIndiaTotals.researchers > 0
        ? (agg.researchers / allIndiaTotals.researchers) * 100
        : 0;
    const totalSharePct =
      totalNationalCohortResearchers > 0
        ? (agg.researchers / totalNationalCohortResearchers) * 100
        : 0;

    return {
      agg,
      topInsts,
      topResearchers,
      topFields,
      primaryDataState,
      indiaSharePct,
      totalSharePct,
    };
  }, [
    selectedMapRegion,
    regionMap,
    allIndiaTotals.researchers,
    totalNationalCohortResearchers,
  ]);

  const hoveredAgg = hoveredMapRegion ? regionMap.get(hoveredMapRegion) : null;
  const hoveredGeometry = hoveredMapRegion
    ? INDIA_MAP_GEOMETRY.regions.find((r) => r.name === hoveredMapRegion)
    : null;
  const selectedGeometry = selectedMapRegion
    ? INDIA_MAP_GEOMETRY.regions.find((r) => r.name === selectedMapRegion)
    : null;

  function handlePointerMoveInStage(e: React.PointerEvent<HTMLDivElement>) {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const x = Math.min(
      Math.max(e.clientX - rect.left + 12, 8),
      Math.max(8, rect.width - 216)
    );
    const y = Math.min(
      Math.max(e.clientY - rect.top - 12, 8),
      Math.max(8, rect.height - 108)
    );
    setTooltipPos({ x, y });
  }

  const stageClass =
    animPhase === "reset"
      ? "irei-map-reset"
      : animPhase === "animating"
        ? "map-go"
        : animPhase === "settled"
          ? "map-go irei-map-settled"
          : "";

  return (
    <section
      ref={cardRef}
      aria-label="Research Map of India (interactive enhancement of State & Union Territory Breakdown table)"
      className={`irei-card p-6 space-y-5 ${stageClass}`}
    >
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">
              Research Map of India
            </h2>
            <p className="text-xs text-[var(--text2)]">
              Click a state or union territory to see its research profile
            </p>
          </div>
          <button
            type="button"
            onClick={playSequence}
            className="irei-btn-ghost inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium cursor-pointer shrink-0 lg:hidden"
            title="Replay map animation"
          >
            <RotateCcw className="h-3 w-3" />
            Replay
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0">
          {/* Metric Toggle Pills (scrollable sideways on mobile) */}
          <div
            role="group"
            aria-label="Map choropleth metric"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full"
          >
            {(["researchers", "institutions", "citations"] as MapMetric[]).map(
              (m) => {
                const isOn = metric === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleMetricChange(m)}
                    aria-pressed={isOn}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isOn
                        ? "bg-[var(--blue)] text-[var(--white)] font-semibold"
                        : "border border-[var(--border-strong)] bg-[var(--white)] text-[var(--text2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                    }`}
                  >
                    {METRIC_LABELS[m]}
                  </button>
                );
              }
            )}
          </div>

          {/* Field Filter Dropdown */}
          <select
            aria-label="Filter map by research field"
            value={selectedField}
            onChange={(e) => handleFieldChange(e.target.value)}
            className="irei-select px-3.5 py-1.5 text-xs font-medium min-w-[170px] max-w-full sm:max-w-[230px]"
          >
            <option value="all">All fields</option>
            {fields.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={playSequence}
            className="irei-btn-ghost hidden lg:inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium cursor-pointer shrink-0"
            title="Replay map draw and fill animation"
          >
            <RotateCcw className="h-3 w-3" />
            Replay
          </button>
        </div>
      </div>

      {/* Interactive Map + Side/Bottom Profile Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div
          ref={stageRef}
          onPointerMove={handlePointerMoveInStage}
          onPointerLeave={() => {
            setHoveredMapRegion(null);
            setTooltipPos(null);
          }}
          className={`relative rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-3 sm:p-4 overflow-hidden ${
            selectedProfile ? "lg:col-span-7" : "lg:col-span-8 lg:col-start-3"
          }`}
        >
          <svg
            viewBox={INDIA_MAP_GEOMETRY.viewBox}
            className="w-full h-auto max-h-[540px] mx-auto block select-none"
            role="img"
            aria-label={`Stepped choropleth map of India by ${METRIC_LABELS[metric]}${
              selectedField !== "all" ? ` in ${selectedField}` : ""
            }`}
          >
            <defs>
              <pattern
                id="irei-no-data-hatch"
                width="6"
                height="6"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect width="6" height="6" fill="#e7e9ec" />
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="6"
                  stroke="#8b9099"
                  strokeOpacity={0.35}
                  strokeWidth="1.4"
                />
              </pattern>
            </defs>

            {/* Base Choropleth Paths (always stably mounted, styled inline for CSS fill transition) */}
            {INDIA_MAP_GEOMETRY.regions.map((region, idx) => {
              const agg = regionMap.get(region.name);
              const resCount = agg?.researchers ?? 0;
              const metricVal = getRegionMetricValue(agg);
              const cls =
                resCount > 0 ? classifyValue(metricVal, steppedClasses) : null;
              const fillHex = cls ? cls.fill : MAP_NEUTRAL_GREY;
              const order = orderMap.get(region.name) ?? 0;
              const isSelected = selectedMapRegion === region.name;
              const isHovered = hoveredMapRegion === region.name;
              const showMarker = region.area < TINY_UT_MARKER_AREA_THRESHOLD;

              const ariaDesc =
                resCount === 0
                  ? `${region.name}: No indexed researchers`
                  : `${region.name}: ${formatNumber(agg?.researchers ?? 0)} researchers, ${formatNumber(
                      agg?.institutions ?? 0
                    )} institutions, ${formatNumber(agg?.citations ?? 0)} citations`;

              return (
                <g
                  key={region.name}
                  tabIndex={0}
                  role="button"
                  aria-label={ariaDesc}
                  aria-pressed={isSelected}
                  onMouseEnter={() => setHoveredMapRegion(region.name)}
                  onMouseLeave={() =>
                    setHoveredMapRegion((prev) =>
                      prev === region.name ? null : prev
                    )
                  }
                  onFocus={() => setHoveredMapRegion(region.name)}
                  onBlur={() =>
                    setHoveredMapRegion((prev) =>
                      prev === region.name ? null : prev
                    )
                  }
                  onClick={() =>
                    setSelectedMapRegion(isSelected ? null : region.name)
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedMapRegion(isSelected ? null : region.name);
                    } else if (e.key === "Escape" && isSelected) {
                      e.preventDefault();
                      setSelectedMapRegion(null);
                    }
                  }}
                  className={`irei-map-region ${isHovered ? "is-hovered" : ""}`}
                  style={
                    {
                      "--draw-delay": `${(idx * 0.011).toFixed(3)}s`,
                      "--fill-delay": `${(0.5 + order * 0.023).toFixed(3)}s`,
                    } as React.CSSProperties
                  }
                >
                  {/* Stationary transparent hit target prevents hover edge flicker */}
                  <path
                    d={region.d}
                    style={{ fill: "transparent", stroke: "transparent", strokeWidth: 4 }}
                  />
                  {showMarker && (
                    <circle
                      cx={region.cx}
                      cy={region.cy}
                      r={9}
                      style={{ fill: "transparent" }}
                    />
                  )}
                  <path
                    d={region.d}
                    pathLength={1}
                    strokeLinejoin="round"
                    className="irei-map-path"
                    style={{ fill: fillHex }}
                  />
                  {resCount === 0 && (
                    <path
                      d={region.d}
                      className="irei-map-hatch"
                      style={{ fill: "url(#irei-no-data-hatch)" }}
                    />
                  )}
                  {showMarker && (
                    <circle
                      cx={region.cx}
                      cy={region.cy}
                      r={isSelected || isHovered ? 5.2 : 4.2}
                      className="irei-map-marker"
                      style={{
                        fill:
                          resCount === 0 ? "url(#irei-no-data-hatch)" : fillHex,
                        stroke: isSelected
                          ? "var(--orange)"
                          : resCount === 0
                            ? "#555a60"
                            : "#003a6e",
                        strokeWidth: isSelected ? 2.2 : 1.1,
                      }}
                    />
                  )}
                </g>
              );
            })}

            {/* Crisp Highlight Overlays rendered above neighbour white borders */}
            {hoveredGeometry && hoveredGeometry.name !== selectedMapRegion && (
              <path
                d={hoveredGeometry.d}
                className="irei-map-overlay-hover"
              />
            )}
            {selectedGeometry && (
              <path
                key={`sel-${selectedGeometry.name}`}
                d={selectedGeometry.d}
                className="irei-map-overlay-selected"
              />
            )}

            {/* Value Labels on top 9 largest states by metric (hidden on mobile) */}
            <g className="hidden md:block" pointerEvents="none">
              {INDIA_MAP_GEOMETRY.regions
                .filter((r) => labelledRegionSet.has(r.name))
                .map((region) => {
                  const agg = regionMap.get(region.name);
                  const val = getRegionMetricValue(agg);
                  const cls = classifyValue(val, steppedClasses);
                  if (!cls || val <= 0) return null;
                  const isSelected = selectedMapRegion === region.name;
                  const isHovered = hoveredMapRegion === region.name;
                  return (
                    <text
                      key={`lbl-${region.name}`}
                      x={region.cx}
                      y={region.cy + 3}
                      textAnchor="middle"
                      className="irei-map-value-label font-mono text-[9.5px] font-semibold"
                      style={{
                        fill: cls.darkText ? "#1b1d1f" : "#ffffff",
                        transform:
                          isSelected || isHovered ? "translateY(-2px)" : "none",
                      }}
                    >
                      {formatMetricValue(val, metric)}
                    </text>
                  );
                })}
            </g>
          </svg>

          {/* Desktop Hover Tooltip (non-interactive overlay, zero layout shift) */}
          {hoveredAgg && tooltipPos && (
            <div
              className="hidden sm:block pointer-events-none absolute z-20 w-[205px] rounded-xl border border-[var(--border-strong)] bg-[var(--white)] p-2.5 shadow-md text-xs"
              style={{
                left: `${tooltipPos.x}px`,
                top: `${tooltipPos.y}px`,
              }}
            >
              <div className="font-semibold text-[var(--text)] truncate">
                {hoveredAgg.name}
              </div>
              {hoveredAgg.researchers === 0 ? (
                <div className="text-[11px] text-[var(--text2)] mt-0.5">
                  No indexed researchers
                </div>
              ) : (
                <div className="mt-1 space-y-0.5 font-mono text-[11px] text-[var(--text2)]">
                  <div className="flex justify-between gap-2">
                    <span>Researchers</span>
                    <strong className="text-[var(--text)]">
                      {formatNumber(hoveredAgg.researchers)}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Institutions</span>
                    <strong className="text-[var(--text)]">
                      {formatNumber(hoveredAgg.institutions)}
                    </strong>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span>Citations</span>
                    <strong className="text-[var(--text)]">
                      {formatCompactNumber(hoveredAgg.citations)}
                    </strong>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Selected State Profile Panel (beside map on desktop, below on mobile) */}
        {selectedProfile && (
          <aside
            key={`${selectedProfile.agg.name}-${selectedField}`}
            aria-label={`${selectedProfile.agg.name} research profile`}
            className="irei-map-panel lg:col-span-5 rounded-2xl border border-[var(--orange)]/35 bg-[var(--white)] p-5 space-y-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
              <div className="min-w-0">
                <div className="mono-label text-[10px] text-[var(--orange)]">
                  State / UT Profile
                  {selectedField !== "all" ? ` · ${selectedField}` : ""}
                </div>
                <h3 className="text-xl font-light tracking-tight text-[var(--text)] mt-0.5">
                  {selectedProfile.agg.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMapRegion(null)}
                aria-label="Close state profile panel"
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-2)] px-2.5 py-1 text-xs text-[var(--text2)] hover:border-[var(--blue)] hover:text-[var(--blue)] cursor-pointer shrink-0"
              >
                <X className="h-3.5 w-3.5" /> Close
              </button>
            </div>

            {selectedProfile.agg.researchers === 0 ? (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-2)] p-4 text-xs text-[var(--text2)] space-y-2">
                <div className="font-semibold text-[var(--text)]">
                  No indexed researchers
                </div>
                <p>
                  No researchers in the current
                  {selectedField !== "all" ? ` ${selectedField}` : ""} India
                  cohort map to {selectedProfile.agg.name}.
                </p>
                {selectedField !== "all" && (
                  <button
                    type="button"
                    onClick={() => handleFieldChange("all")}
                    className="text-[var(--blue)] font-medium hover:underline cursor-pointer"
                  >
                    Reset field filter to All fields
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* State KPIs (count up when selected) */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-2)] p-3">
                    <div className="mono-label text-[9.5px] flex items-center gap-1">
                      <Users className="h-3 w-3 text-[var(--blue)]" /> Scholars
                    </div>
                    <div className="mt-1 text-xl font-light text-[var(--text)] font-mono">
                      <CountUp value={selectedProfile.agg.researchers} />
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-2)] p-3">
                    <div className="mono-label text-[9.5px] flex items-center gap-1">
                      <Building2 className="h-3 w-3 text-[var(--blue)]" /> Insts.
                    </div>
                    <div className="mt-1 text-xl font-light text-[var(--text)] font-mono">
                      <CountUp value={selectedProfile.agg.institutions} />
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-2)] p-3">
                    <div className="mono-label text-[9.5px]">Citations</div>
                    <div className="mt-1 text-xl font-light text-[var(--text)] font-mono">
                      <CountUp value={selectedProfile.agg.citations} compact />
                    </div>
                  </div>
                </div>

                {/* National Cohort Share */}
                <div className="rounded-xl border border-[var(--blue-l)] bg-[var(--blue-xl)] px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[var(--text2)] flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[var(--blue)] shrink-0" />
                    Share of India cohort
                  </span>
                  <strong className="font-mono text-[var(--blue-d)]">
                    {selectedProfile.indiaSharePct.toFixed(1)}%
                    {selectedField === "all" &&
                      totalNationalCohortResearchers !==
                        allIndiaTotals.researchers && (
                        <span className="font-normal text-[var(--text2)] ml-1.5">
                          ({selectedProfile.totalSharePct.toFixed(1)}% of{" "}
                          {formatNumber(totalNationalCohortResearchers)} total)
                        </span>
                      )}
                  </strong>
                </div>

                {/* Top 3 Fields */}
                <div className="space-y-1.5">
                  <div className="mono-label text-[10px]">Top Research Fields</div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedProfile.topFields.map((f) => (
                      <span
                        key={f.name}
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--blue-xl)] border border-[var(--blue-l)] px-2.5 py-0.5 text-[11px] text-[var(--blue-d)]"
                      >
                        <span className="truncate max-w-[175px]">{f.name}</span>
                        <strong className="font-mono">{f.count}</strong>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Top 5 Institutions */}
                <div className="space-y-1.5">
                  <div className="mono-label text-[10px]">
                    Top Institutions in {selectedProfile.agg.name}
                  </div>
                  <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-xl overflow-hidden">
                    {selectedProfile.topInsts.map((inst) => (
                      <Link
                        key={inst.slug}
                        href={`/institutions/${inst.slug}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[var(--blue-xl)] transition-colors"
                      >
                        <span className="font-medium text-[var(--text)] truncate">
                          {inst.name}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--blue)] shrink-0">
                          {inst.count}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>

                {/* Top 5 Researchers by existing score */}
                <div className="space-y-1.5">
                  <div className="mono-label text-[10px]">
                    Top Researchers by Score
                  </div>
                  <div className="divide-y divide-[var(--border)] border border-[var(--border)] rounded-xl overflow-hidden">
                    {selectedProfile.topResearchers.map((r) => (
                      <Link
                        key={r.id}
                        href={`/researchers/${r.slug}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[var(--blue-xl)] transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-[var(--text)] truncate">
                            {r.full_name}
                          </div>
                          <div className="text-[11px] text-[var(--text2)] truncate">
                            {r.institution_name}
                          </div>
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-[var(--blue-d)] shrink-0">
                          {r.preliminary_score !== null
                            ? r.preliminary_score.toFixed(1)
                            : `h:${r.h_index}`}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>

                <Link
                  href={`/directory?state=${encodeURIComponent(
                    selectedProfile.primaryDataState
                  )}`}
                  className="irei-btn w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs"
                >
                  View in Scientists directory
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </>
            )}
          </aside>
        )}
      </div>

      {/* Bottom Strip: 5-Class Swatch Legend + Top 5 States Beside Legend */}
      <div className="border-t border-[var(--border)] pt-5 grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
        {/* Stepped Legend + Summary Totals */}
        <div className="irei-map-legend space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="mono-label text-[10.5px]">
                {METRIC_LABELS[metric]} (5-Class Quantile Scale)
              </span>
              <span className="font-mono text-[11px] text-[var(--text2)]">
                {steppedClasses.length > 0
                  ? `${steppedClasses.length} classes`
                  : "No matching records"}
              </span>
            </div>

            {/* 5 Class Swatches + No Data Swatch */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              <div className="space-y-1">
                <div
                  className="h-3.5 w-full rounded-md border border-[var(--border-strong)]"
                  style={{
                    backgroundColor: MAP_NEUTRAL_GREY,
                    backgroundImage:
                      "repeating-linear-gradient(45deg, transparent, transparent 3px, rgba(139, 144, 153, 0.35) 3px, rgba(139, 144, 153, 0.35) 4.5px)",
                  }}
                  aria-hidden="true"
                />
                <div className="font-mono text-[10.5px] text-[var(--text2)] leading-tight text-center">
                  No data
                </div>
              </div>
              {steppedClasses.map((cls) => {
                const rangeLabel =
                  cls.min === cls.max
                    ? formatRangeValue(cls.min, metric)
                    : `${formatRangeValue(cls.min, metric)}–${formatRangeValue(
                        cls.max,
                        metric
                      )}`;
                return (
                  <div key={cls.index} className="space-y-1">
                    <div
                      className="h-3.5 w-full rounded-md border border-[var(--border-strong)] transition-colors duration-500"
                      style={{ backgroundColor: cls.fill }}
                      aria-hidden="true"
                    />
                    <div className="font-mono text-[10.5px] text-[var(--text)] leading-tight text-center whitespace-nowrap">
                      {rangeLabel}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-2)] p-3">
              <div className="mono-label text-[9.5px]">India Cohort</div>
              <div className="mt-1 text-xl font-light text-[var(--text)]">
                {stepCReady ? (
                  <CountUp
                    key={`res-${countRunKey}-${selectedField}`}
                    value={allIndiaTotals.researchers}
                  />
                ) : (
                  0
                )}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-2)] p-3">
              <div className="mono-label text-[9.5px]">Institutions</div>
              <div className="mt-1 text-xl font-light text-[var(--text)]">
                {stepCReady ? (
                  <CountUp
                    key={`inst-${countRunKey}-${selectedField}`}
                    value={allIndiaTotals.institutions}
                  />
                ) : (
                  0
                )}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-2)] p-3">
              <div className="mono-label text-[9.5px]">Citations</div>
              <div className="mt-1 text-xl font-light text-[var(--text)]">
                {stepCReady ? (
                  <CountUp
                    key={`cit-${countRunKey}-${selectedField}`}
                    value={allIndiaTotals.citations}
                    compact
                  />
                ) : (
                  0
                )}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[var(--text2)] leading-relaxed">
            Mapped states sum to{" "}
            <strong className="font-mono text-[var(--text)]">
              {formatNumber(mappedTotals.researchers)}
            </strong>{" "}
            researchers across India
            {unmappedRows.length > 0 && (
              <>
                {" "}
                (+{" "}
                <strong className="font-mono text-[var(--text)]">
                  {unmappedRows
                    .map((u) => `${formatNumber(u.researchers)} ${u.dataState}`)
                    .join(", ")}
                </strong>
                {" = "}
                <strong className="font-mono text-[var(--text)]">
                  {formatNumber(allIndiaTotals.researchers)}
                </strong>{" "}
                in the India state table below)
              </>
            )}
            . Boundary source: {INDIA_MAP_GEOMETRY.source}.
          </p>
        </div>

        {/* Top 5 States Ranked List Beside Legend */}
        <div className="space-y-2.5">
          <div className="mono-label text-[10.5px]">
            Top 5 states by {METRIC_LABELS[metric]}
            {selectedField !== "all" ? ` (${selectedField})` : ""}
          </div>
          {top5Regions.length === 0 ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-2)] p-4 text-xs text-[var(--text2)]">
              No states have indexed researchers in this field.
            </div>
          ) : (
            <div className="space-y-2">
              {top5Regions.map((item, idx) => {
                const pct = maxVal > 0 ? Math.max((item.val / maxVal) * 100, 4) : 0;
                const isSelected = selectedMapRegion === item.name;
                return (
                  <button
                    key={`${top5RunKey}-${item.name}`}
                    type="button"
                    onMouseEnter={() => setHoveredMapRegion(item.name)}
                    onMouseLeave={() =>
                      setHoveredMapRegion((prev) =>
                        prev === item.name ? null : prev
                      )
                    }
                    onClick={() =>
                      setSelectedMapRegion(isSelected ? null : item.name)
                    }
                    style={
                      {
                        "--row-delay": `${(top5DelayBase + idx * 0.08).toFixed(3)}s`,
                      } as React.CSSProperties
                    }
                    className={`irei-map-top5-row w-full text-left rounded-xl border px-3 py-2 cursor-pointer ${
                      isSelected
                        ? "border-[var(--orange)] bg-[var(--amber-l)]"
                        : "border-[var(--border)] bg-[var(--white)] hover:bg-[var(--blue-xl)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs mb-1">
                      <span className="font-medium text-[var(--text)] truncate">
                        <span className="font-mono text-[var(--blue)] mr-1.5">
                          #{idx + 1}
                        </span>
                        {item.name}
                      </span>
                      <span className="font-mono font-semibold text-[var(--text)] shrink-0">
                        {formatMetricValue(item.val, metric)}
                      </span>
                    </div>
                    <div className="irei-bar">
                      <i
                        style={
                          {
                            "--w":
                              animPhase === "animating" || animPhase === "settled"
                                ? `${pct.toFixed(1)}%`
                                : "0%",
                            transitionDelay:
                              animPhase === "animating"
                                ? `${(1.42 + idx * 0.085).toFixed(3)}s`
                                : "0s",
                          } as React.CSSProperties
                        }
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
