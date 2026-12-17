"use client";

import Link from "next/link";
import React, {
  Component,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowRight,
  Building2,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Users,
  X,
} from "lucide-react";
import { CountUp } from "@/components/MotionPrimitives";
import { useLandscapeSync } from "@/components/LandscapeSyncContext";
import { LandscapeIndiaSvgFallback } from "@/components/LandscapeIndiaSvgFallback";
import { lookupCitySvgCoords } from "@/lib/data/india-city-coords";
import {
  getIndiaDotGrid,
  getIndiaRegionPolygons,
  lookupStateAtPoint,
  strokeRegionOutline,
  type RegionPolygonEntry,
} from "@/lib/data/india-dot-grid";
import {
  classifyValue,
  computeSteppedClasses,
  INDIA_MAP_GEOMETRY,
  MAP_NEUTRAL_GREY,
  resolveMapRegionName,
  type LandscapeMapResearcherRecord,
  type SteppedClass,
} from "@/lib/data/india-state-map";
import { formatCompactNumber, formatNumber } from "@/lib/utils";

type MapMetric = "researchers" | "institutions" | "citations";

interface RegionAggregate {
  name: string;
  code: string;
  dataStateNames: string[];
  researchers: number;
  institutions: number;
  citations: number;
  records: LandscapeMapResearcherRecord[];
}

interface CityInstitutionEntry {
  id: string;
  name: string;
  slug: string;
  researchers: number;
  citations: number;
}

interface CityNodeAggregate {
  city: string;
  stateName: string | null;
  x: number;
  y: number;
  radius: number;
  researchers: number;
  citations: number;
  institutions: CityInstitutionEntry[];
  records: LandscapeMapResearcherRecord[];
}

interface UnmappedRegionSummary {
  dataState: string;
  researchers: number;
  institutions: number;
  citations: number;
}

interface StateSearchHit {
  kind: "state";
  regionName: string;
  researchers: number;
  institutions: number;
}

interface InstitutionSearchHit {
  kind: "institution";
  id: string;
  name: string;
  slug: string;
  city: string;
  regionName: string | null;
  researchers: number;
}

type SearchHit = StateSearchHit | InstitutionSearchHit;

class MapErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

const METRIC_LABELS: Record<MapMetric, string> = {
  researchers: "Researchers",
  institutions: "Institutions",
  citations: "Cohort citations",
};

// 5 distinct blue steps using existing blue tokens (no white / near-white step)
const LIGHT_BLUE_STEPS: Array<{ hex: string; rgb: [number, number, number] }> = [
  { hex: "#cde3f8", rgb: [205, 227, 248] }, // Distinct tinted --blue-l
  { hex: "#8ec1ee", rgb: [142, 193, 238] }, // Mid-light blue
  { hex: "#3d8fd6", rgb: [61, 143, 214] },  // Mid blue
  { hex: "#0067c0", rgb: [0, 103, 192] },   // --blue
  { hex: "#003a6e", rgb: [0, 58, 110] },    // --blue-darker
];

const NO_DATA_RGB: [number, number, number] = [231, 233, 236]; // --border (#e7e9ec)
const AMBER_SELECTED = "#c25410"; // --orange
const BLUE_DARKER = "#003a6e";

// Short readable display names for the 10 largest states by area
const TOP_STATE_LABEL_NAMES = new Set([
  "Rajasthan",
  "Madhya Pradesh",
  "Maharashtra",
  "Uttar Pradesh",
  "Gujarat",
  "Karnataka",
  "Andhra Pradesh",
  "Odisha",
  "Chhattisgarh",
  "Tamil Nadu",
]);

const LOGICAL_W = INDIA_MAP_GEOMETRY.width || 600;
const LOGICAL_H = INDIA_MAP_GEOMETRY.height || 660;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

function formatShortCitations(val: number): string {
  if (val >= 100000) return `${Math.round(val / 1000)}K`;
  if (val >= 1000) return `${(val / 1000).toFixed(1)}K`;
  return String(val);
}

function formatRangeValue(val: number, metric: MapMetric): string {
  if (metric === "citations") return formatShortCitations(val);
  return formatNumber(val);
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function easeOutCubic(t: number): number {
  const k = clamp(t, 0, 1);
  return 1 - (1 - k) * (1 - k) * (1 - k);
}

function lerpColor(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = clamp(t, 0, 1);
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

function getOrCreatePath2D(
  cache: Map<string, Path2D>,
  reg: RegionPolygonEntry
): Path2D | null {
  if (typeof Path2D === "undefined") return null;
  let p = cache.get(reg.name);
  if (!p) {
    p = new Path2D(reg.svgPath);
    cache.set(reg.name, p);
  }
  return p;
}

function fillRegionPolygon(
  ctx: CanvasRenderingContext2D,
  pathCache: Map<string, Path2D>,
  reg: RegionPolygonEntry
): void {
  const p = getOrCreatePath2D(pathCache, reg);
  if (p) {
    ctx.fill(p);
    return;
  }
  ctx.beginPath();
  for (const ring of reg.rings) {
    const pts = ring.points;
    if (pts.length < 4) continue;
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) {
      ctx.lineTo(pts[i], pts[i + 1]);
    }
    ctx.closePath();
  }
  ctx.fill();
}

function drawRegionProgressOutline(
  ctx: CanvasRenderingContext2D,
  reg: RegionPolygonEntry,
  progress: number
): void {
  const k = clamp(progress, 0, 1);
  ctx.beginPath();
  for (const ring of reg.rings) {
    const pts = ring.points;
    if (pts.length < 4) continue;
    const totalVerts = pts.length / 2;
    const limit = Math.max(2, Math.ceil(totalVerts * k));
    ctx.moveTo(pts[0], pts[1]);
    for (let v = 1; v < limit; v++) {
      ctx.lineTo(pts[v * 2], pts[v * 2 + 1]);
    }
    if (k >= 1) ctx.closePath();
  }
  ctx.stroke();
}

function clampPan(pan: { x: number; y: number }, zoom: number) {
  if (zoom <= 1) return { x: 0, y: 0 };
  const minX = LOGICAL_W * (1 - zoom);
  const minY = LOGICAL_H * (1 - zoom);
  return {
    x: clamp(pan.x, minX, 0),
    y: clamp(pan.y, minY, 0),
  };
}

function LightInteractiveIndiaMap({
  records,
  fields,
  totalNationalCohortResearchers,
  onCanvasFailure,
}: {
  records: LandscapeMapResearcherRecord[];
  fields: string[];
  totalNationalCohortResearchers: number;
  onCanvasFailure: () => void;
}) {
  const {
    hoveredMapRegion,
    setHoveredMapRegion,
    selectedMapRegion,
    setSelectedMapRegion,
  } = useLandscapeSync();

  const [metric, setMetric] = useState<MapMetric>("researchers");
  const [selectedField, setSelectedField] = useState<string>("all");
  const [compareStates, setCompareStates] = useState<string[]>([]);
  const [selectedCityName, setSelectedCityName] = useState<string | null>(null);
  const [hoveredCityName, setHoveredCityName] = useState<string | null>(null);
  const [highlightedInstitutionId, setHighlightedInstitutionId] = useState<
    string | null
  >(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);

  // Zoom & Pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const [isMobile, setIsMobile] = useState(false);
  const [prefersReduced, setPrefersReduced] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [step4Ready, setStep4Ready] = useState(false);
  const [countRunKey, setCountRunKey] = useState(0);
  const [replayNonce, setReplayNonce] = useState(0);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(
    null
  );

  const cardRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pathCacheRef = useRef<Map<string, Path2D>>(new Map());
  const hatchPatternRef = useRef<CanvasPattern | null>(null);

  const hasStartedLoadRef = useRef(false);
  const loadStartMsRef = useRef<number | null>(null);
  const transitionStartMsRef = useRef<number | null>(null);

  // Per-region fill color interpolation state for smooth 0.5s metric/field transitions
  const fillStateRef = useRef<
    Map<
      string,
      {
        curRgb: [number, number, number];
        fromRgb: [number, number, number];
        toRgb: [number, number, number];
        classIdx: number;
        hasData: boolean;
      }
    >
  >(new Map());

  // Pointer drag / pinch tracking refs
  const dragRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    moved: boolean;
  }>({
    active: false,
    startClientX: 0,
    startClientY: 0,
    startPanX: 0,
    startPanY: 0,
    moved: false,
  });
  const pinchDistRef = useRef<number | null>(null);

  useEffect(() => {
    const mobMq = window.matchMedia("(max-width: 767px)");
    const redMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      setIsMobile(mobMq.matches);
      setPrefersReduced(redMq.matches);
      if (redMq.matches) setStep4Ready(true);
    };
    const raf = requestAnimationFrame(sync);
    mobMq.addEventListener("change", sync);
    redMq.addEventListener("change", sync);
    return () => {
      cancelAnimationFrame(raf);
      mobMq.removeEventListener("change", sync);
      redMq.removeEventListener("change", sync);
    };
  }, []);

  const regionPolys = useMemo(() => getIndiaRegionPolygons(), []);
  const faintDotCache = useMemo(
    () => getIndiaDotGrid(isMobile ? "mobile" : "desktop"),
    [isMobile]
  );

  // Filter records by selected broad field
  const filteredRecords = useMemo(() => {
    if (selectedField === "all") return records;
    return records.filter((r) => r.primary_field === selectedField);
  }, [records, selectedField]);

  // Aggregate real data by geographic map region
  const { regionMap, unmappedRegions, activeFieldTotalResearchers } =
    useMemo(() => {
      const regMap = new Map<string, RegionAggregate>();
      for (const r of INDIA_MAP_GEOMETRY.regions) {
        regMap.set(r.name, {
          name: r.name,
          code: r.code,
          dataStateNames: [],
          researchers: 0,
          institutions: 0,
          citations: 0,
          records: [],
        });
      }

      const instSets = new Map<string, Set<string>>();
      const stateNameSets = new Map<string, Set<string>>();
      const unmappedAcc = new Map<
        string,
        { researchers: number; institutions: Set<string>; citations: number }
      >();

      for (const rec of filteredRecords) {
        const mappedName = resolveMapRegionName(rec.state);
        if (!mappedName) {
          const rawLabel = (rec.state || "Unspecified").trim() || "Unspecified";
          const cur = unmappedAcc.get(rawLabel) || {
            researchers: 0,
            institutions: new Set<string>(),
            citations: 0,
          };
          cur.researchers += 1;
          cur.institutions.add(rec.institution_id);
          cur.citations += rec.cited_by_count;
          unmappedAcc.set(rawLabel, cur);
          continue;
        }

        const bucket = regMap.get(mappedName);
        if (!bucket) continue;

        bucket.researchers += 1;
        bucket.citations += rec.cited_by_count;
        bucket.records.push(rec);

        const iset = instSets.get(mappedName) || new Set<string>();
        iset.add(rec.institution_id);
        instSets.set(mappedName, iset);

        const snSet = stateNameSets.get(mappedName) || new Set<string>();
        if (rec.state) snSet.add(rec.state);
        stateNameSets.set(mappedName, snSet);
      }

      for (const [name, bucket] of regMap.entries()) {
        bucket.institutions = instSets.get(name)?.size ?? 0;
        bucket.dataStateNames = Array.from(stateNameSets.get(name) ?? []);
      }

      const unmappedList: UnmappedRegionSummary[] = Array.from(
        unmappedAcc.entries()
      ).map(([dataState, v]) => ({
        dataState,
        researchers: v.researchers,
        institutions: v.institutions.size,
        citations: v.citations,
      }));

      return {
        regionMap: regMap,
        unmappedRegions: unmappedList,
        activeFieldTotalResearchers: filteredRecords.length,
      };
    }, [filteredRecords]);

  // Aggregate institution cities + collision-aware radii
  const { cityNodes, cityMap } = useMemo(() => {
    const acc = new Map<
      string,
      {
        city: string;
        stateCounts: Map<string, number>;
        coords: { x: number; y: number };
        researchers: number;
        citations: number;
        instMap: Map<string, CityInstitutionEntry>;
        records: LandscapeMapResearcherRecord[];
      }
    >();

    for (const rec of filteredRecords) {
      const cityLabel = (rec.city || "").trim();
      const coords = lookupCitySvgCoords(cityLabel);
      if (!coords) continue;

      const key = cityLabel.toLowerCase().replace(/\s+/g, " ");
      let entry = acc.get(key);
      if (!entry) {
        entry = {
          city: cityLabel,
          stateCounts: new Map<string, number>(),
          coords: { x: coords.x, y: coords.y },
          researchers: 0,
          citations: 0,
          instMap: new Map<string, CityInstitutionEntry>(),
          records: [],
        };
        acc.set(key, entry);
      }

      entry.researchers += 1;
      entry.citations += rec.cited_by_count;
      entry.records.push(rec);

      const mappedState = resolveMapRegionName(rec.state);
      if (mappedState) {
        entry.stateCounts.set(
          mappedState,
          (entry.stateCounts.get(mappedState) ?? 0) + 1
        );
      }

      const instEntry = entry.instMap.get(rec.institution_id) || {
        id: rec.institution_id,
        name: rec.institution_name,
        slug: rec.institution_slug,
        researchers: 0,
        citations: 0,
      };
      instEntry.researchers += 1;
      instEntry.citations += rec.cited_by_count;
      entry.instMap.set(rec.institution_id, instEntry);
    }

    const list: CityNodeAggregate[] = [];
    for (const item of acc.values()) {
      let dominantState: string | null = null;
      let maxCnt = -1;
      for (const [st, cnt] of item.stateCounts.entries()) {
        if (cnt > maxCnt) {
          maxCnt = cnt;
          dominantState = st;
        }
      }
      const insts = Array.from(item.instMap.values()).sort(
        (a, b) => b.researchers - a.researchers || b.citations - a.citations
      );
      list.push({
        city: item.city,
        stateName: dominantState,
        x: item.coords.x,
        y: item.coords.y,
        radius: clamp(2.2 + Math.sqrt(item.researchers) * 0.52, 2.2, 7.6),
        researchers: item.researchers,
        citations: item.citations,
        institutions: insts,
        records: [...item.records].sort(
          (a, b) =>
            (b.preliminary_score ?? 0) - (a.preliminary_score ?? 0) ||
            b.h_index - a.h_index
        ),
      });
    }

    // Reduce smaller colliding nodes so markers stay separated and legible
    list.sort((a, b) => b.researchers - a.researchers);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const minGap = a.radius + b.radius + 1.4;
        if (dist < minGap) {
          b.radius = Math.max(2.3, Math.min(b.radius, dist - a.radius - 0.9));
        }
      }
    }

    // Sort smallest -> largest for painter draw order (largest cities rendered last on top)
    list.sort((a, b) => a.researchers - b.researchers);

    const byName = new Map<string, CityNodeAggregate>();
    for (const node of list) {
      byName.set(node.city, node);
    }

    return { cityNodes: list, cityMap: byName };
  }, [filteredRecords]);

  // Cities ranked descending for top-8 + zoom-level label placement
  const citiesDesc = useMemo(
    () => [...cityNodes].sort((a, b) => b.researchers - a.researchers),
    [cityNodes]
  );

  const getRegionMetricValue = useCallback(
    (agg: RegionAggregate | undefined): number => {
      if (!agg) return 0;
      if (metric === "institutions") return agg.institutions;
      if (metric === "citations") return agg.citations;
      return agg.researchers;
    },
    [metric]
  );

  const steppedClasses = useMemo<SteppedClass[]>(() => {
    const vals: number[] = [];
    for (const agg of regionMap.values()) {
      if (agg.researchers > 0) {
        const v = getRegionMetricValue(agg);
        if (v > 0) vals.push(v);
      }
    }
    return computeSteppedClasses(vals);
  }, [regionMap, getRegionMetricValue]);

  // Smooth 0.5s fill interpolation whenever metric or field changes
  useEffect(() => {
    const now = performance.now();
    const map = fillStateRef.current;
    let changed = false;

    for (const reg of INDIA_MAP_GEOMETRY.regions) {
      const agg = regionMap.get(reg.name);
      const resCount = agg?.researchers ?? 0;
      const val = getRegionMetricValue(agg);
      const cls = resCount > 0 ? classifyValue(val, steppedClasses) : null;
      const stepIdx = cls ? clamp(cls.index, 0, 4) : -1;
      const toRgb = stepIdx >= 0 ? LIGHT_BLUE_STEPS[stepIdx].rgb : NO_DATA_RGB;

      const prev = map.get(reg.name);
      if (!prev) {
        map.set(reg.name, {
          curRgb: toRgb,
          fromRgb: toRgb,
          toRgb,
          classIdx: stepIdx,
          hasData: resCount > 0,
        });
      } else {
        if (
          prev.toRgb[0] !== toRgb[0] ||
          prev.toRgb[1] !== toRgb[1] ||
          prev.toRgb[2] !== toRgb[2] ||
          prev.classIdx !== stepIdx ||
          prev.hasData !== (resCount > 0)
        ) {
          changed = true;
        }
        prev.fromRgb = prev.curRgb;
        prev.toRgb = toRgb;
        prev.classIdx = stepIdx;
        prev.hasData = resCount > 0;
      }
    }

    if (changed) {
      transitionStartMsRef.current = prefersReduced ? null : now;
    }
  }, [regionMap, steppedClasses, getRegionMetricValue, prefersReduced]);

  const top5States = useMemo(() => {
    return Array.from(regionMap.values())
      .filter((r) => r.researchers > 0 && getRegionMetricValue(r) > 0)
      .sort((a, b) => getRegionMetricValue(b) - getRegionMetricValue(a))
      .slice(0, 5);
  }, [regionMap, getRegionMetricValue]);

  const searchHits = useMemo<SearchHit[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const hits: SearchHit[] = [];

    for (const reg of INDIA_MAP_GEOMETRY.regions) {
      if (reg.name.toLowerCase().includes(q)) {
        const agg = regionMap.get(reg.name);
        hits.push({
          kind: "state",
          regionName: reg.name,
          researchers: agg?.researchers ?? 0,
          institutions: agg?.institutions ?? 0,
        });
      }
    }

    const instAcc = new Map<string, InstitutionSearchHit>();
    for (const rec of filteredRecords) {
      if (
        rec.institution_name.toLowerCase().includes(q) ||
        rec.city.toLowerCase().includes(q)
      ) {
        const existing = instAcc.get(rec.institution_id);
        if (existing) {
          existing.researchers += 1;
        } else {
          instAcc.set(rec.institution_id, {
            kind: "institution",
            id: rec.institution_id,
            name: rec.institution_name,
            slug: rec.institution_slug,
            city: rec.city,
            regionName: resolveMapRegionName(rec.state),
            researchers: 1,
          });
        }
      }
    }

    const instHits = Array.from(instAcc.values())
      .sort((a, b) => b.researchers - a.researchers)
      .slice(0, 8);
    return [...hits.slice(0, 5), ...instHits].slice(0, 10);
  }, [searchQuery, regionMap, filteredRecords]);

  // Trigger ~2s load animation once card is near/in viewport
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      const raf = requestAnimationFrame(() => setIsVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsVisible(true);
        }
      },
      { threshold: 0.04, rootMargin: "100px 0px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const triggerReplay = useCallback(() => {
    if (prefersReduced) {
      loadStartMsRef.current = null;
      setStep4Ready(true);
      setCountRunKey((k) => k + 1);
      return;
    }
    hasStartedLoadRef.current = true;
    loadStartMsRef.current = performance.now();
    setStep4Ready(false);
    setReplayNonce((n) => n + 1);
  }, [prefersReduced]);

  useEffect(() => {
    if (!isVisible) return;
    if (prefersReduced) {
      const raf = requestAnimationFrame(() => setStep4Ready(true));
      return () => cancelAnimationFrame(raf);
    }
    if (!hasStartedLoadRef.current) {
      hasStartedLoadRef.current = true;
      loadStartMsRef.current = performance.now();
    }
    const elapsed = loadStartMsRef.current
      ? performance.now() - loadStartMsRef.current
      : 0;
    if (elapsed >= 1450) {
      const raf = requestAnimationFrame(() => {
        setStep4Ready(true);
        setCountRunKey((k) => k + 1);
      });
      return () => cancelAnimationFrame(raf);
    }
    const timer = window.setTimeout(() => {
      setStep4Ready(true);
      setCountRunKey((k) => k + 1);
    }, Math.max(0, 1450 - elapsed));
    return () => window.clearTimeout(timer);
  }, [isVisible, prefersReduced, replayNonce]);

  // Close search dropdown on outside click
  useEffect(() => {
    if (!searchOpen) return;
    const onDown = (e: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [searchOpen]);

  const effectiveSelectedStates = useMemo(() => {
    if (compareStates.length > 0) return compareStates;
    return selectedMapRegion ? [selectedMapRegion] : [];
  }, [compareStates, selectedMapRegion]);

  // Escape closes side panel / comparison / city
  useEffect(() => {
    if (effectiveSelectedStates.length === 0 && !selectedCityName) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setSelectedMapRegion(null);
        setCompareStates([]);
        setSelectedCityName(null);
        setHighlightedInstitutionId(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [effectiveSelectedStates.length, selectedCityName, setSelectedMapRegion]);

  // Wheel & pinch zoom handlers bound natively (passive: false)
  const zoomAtPoint = useCallback(
    (nextZoom: number, focalLogicalX = LOGICAL_W / 2, focalLogicalY = LOGICAL_H / 2) => {
      const clampedZ = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
      setZoom((prevZ) => {
        if (Math.abs(clampedZ - prevZ) < 0.001) return prevZ;
        setPan((prevPan) => {
          if (clampedZ <= 1) return { x: 0, y: 0 };
          const mapX = (focalLogicalX - prevPan.x) / prevZ;
          const mapY = (focalLogicalY - prevPan.y) / prevZ;
          const nextPan = {
            x: focalLogicalX - mapX * clampedZ,
            y: focalLogicalY - mapY * clampedZ,
          };
          return clampPan(nextPan, clampedZ);
        });
        return clampedZ;
      });
    },
    []
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onWheel = (e: WheelEvent) => {
      if (e.deltaY > 0 && zoom <= 1) return; // Allow normal scroll down when unzoomed
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const lx = ((e.clientX - rect.left) / rect.width) * LOGICAL_W;
      const ly = ((e.clientY - rect.top) / rect.height) * LOGICAL_H;
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      zoomAtPoint(zoom * factor, lx, ly);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchDistRef.current = Math.hypot(dx, dy);
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchDistRef.current !== null) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        const ratio = dist / Math.max(pinchDistRef.current, 1);
        pinchDistRef.current = dist;

        const rect = canvas.getBoundingClientRect();
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const lx = ((midX - rect.left) / rect.width) * LOGICAL_W;
        const ly = ((midY - rect.top) / rect.height) * LOGICAL_H;
        zoomAtPoint(zoom * ratio, lx, ly);
      }
    };

    const onTouchEnd = () => {
      pinchDistRef.current = null;
    };

    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("touchstart", onTouchStart, { passive: true });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd);
    return () => {
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchend", onTouchEnd);
    };
  }, [zoom, zoomAtPoint]);

  // Canvas 2D renderer
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) {
      onCanvasFailure();
      return;
    }

    // Build reusable diagonal hatch pattern for "No data" states
    if (!hatchPatternRef.current) {
      const tile = document.createElement("canvas");
      tile.width = 8;
      tile.height = 8;
      const tCtx = tile.getContext("2d");
      if (tCtx) {
        tCtx.fillStyle = MAP_NEUTRAL_GREY;
        tCtx.fillRect(0, 0, 8, 8);
        tCtx.strokeStyle = "rgba(139, 144, 153, 0.34)";
        tCtx.lineWidth = 1;
        tCtx.beginPath();
        tCtx.moveTo(-1, 7);
        tCtx.lineTo(7, -1);
        tCtx.moveTo(1, 9);
        tCtx.lineTo(9, 1);
        tCtx.stroke();
        hatchPatternRef.current = ctx.createPattern(tile, "repeat");
      }
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(LOGICAL_W * dpr);
    const targetH = Math.round(LOGICAL_H * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const selectedSet = new Set(effectiveSelectedStates);
    const pathCache = pathCacheRef.current;
    let rafId = 0;
    let mounted = true;

    const drawFrame = (now: number) => {
      if (!mounted || !ctx) return;

      const loadElapsed =
        prefersReduced || loadStartMsRef.current === null
          ? 2500
          : now - loadStartMsRef.current;
      const isLoading = !prefersReduced && loadElapsed < 2050;

      let transT = 1;
      if (transitionStartMsRef.current !== null && !prefersReduced) {
        transT = clamp((now - transitionStartMsRef.current) / 500, 0, 1);
        if (transT >= 1) transitionStartMsRef.current = null;
      }
      const transEase = easeOutCubic(transT);

      const fsMap = fillStateRef.current;
      for (const st of fsMap.values()) {
        st.curRgb = lerpColor(st.fromRgb, st.toRgb, transEase);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

      // Apply Pan + Zoom camera transform
      ctx.save();
      ctx.translate(pan.x, pan.y);
      ctx.scale(zoom, zoom);

      const invZ = 1 / zoom;

      // 1. Subtle outer boundary of India in --blue-darker at low opacity
      const outlineProgress = isLoading ? easeOutCubic(loadElapsed / 750) : 1;
      ctx.save();
      ctx.strokeStyle = "rgba(0, 58, 110, 0.32)";
      ctx.lineWidth = 2.6 * invZ;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      for (const reg of regionPolys) {
        if (isLoading) {
          drawRegionProgressOutline(ctx, reg, outlineProgress);
        } else {
          strokeRegionOutline(ctx, reg.name);
        }
      }
      ctx.restore();

      // 2. State fills (fade in lowest value class first 0.45s -> 1.35s) + 1px white borders
      for (const reg of regionPolys) {
        if (selectedSet.has(reg.name)) continue; // Drawn lifted below
        const st = fsMap.get(reg.name);
        if (!st) continue;

        let fillAlpha = 1;
        if (isLoading) {
          const delay = st.hasData ? 450 + Math.max(0, st.classIdx) * 125 : 420;
          fillAlpha = easeOutCubic((loadElapsed - delay) / 420);
        }

        if (fillAlpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = fillAlpha;
          if (!st.hasData && hatchPatternRef.current) {
            ctx.fillStyle = hatchPatternRef.current;
          } else {
            ctx.fillStyle = `rgb(${st.curRgb[0]}, ${st.curRgb[1]}, ${st.curRgb[2]})`;
          }
          fillRegionPolygon(ctx, pathCache, reg);
          ctx.restore();
        }

        ctx.save();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.94)";
        ctx.lineWidth = 1.0 * invZ;
        ctx.lineJoin = "round";
        strokeRegionOutline(ctx, reg.name);
        ctx.restore();
      }

      // 3. Very faint dot texture (< 8% opacity) clipped inside states only
      const dotOpacity = isLoading
        ? 0.06 * easeOutCubic((loadElapsed - 650) / 500)
        : 0.06;
      if (dotOpacity > 0.005) {
        ctx.fillStyle = `rgba(0, 58, 110, ${dotOpacity.toFixed(3)})`;
        const texR = (isMobile ? 1.15 : 0.9) * invZ;
        for (let i = 0; i < faintDotCache.dots.length; i++) {
          const d = faintDotCache.dots[i];
          ctx.beginPath();
          ctx.arc(d.x, d.y, texR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 4. Hovered state: darker 1.5px outline (no fill change)
      if (hoveredMapRegion && !selectedSet.has(hoveredMapRegion)) {
        ctx.save();
        ctx.strokeStyle = BLUE_DARKER;
        ctx.lineWidth = 1.6 * invZ;
        ctx.lineJoin = "round";
        strokeRegionOutline(ctx, hoveredMapRegion);
        ctx.restore();
      }

      // 5. Selected / Compared state(s): slight lift + crisp amber/orange outline
      for (const selName of effectiveSelectedStates) {
        const reg = regionPolys.find((r) => r.name === selName);
        const st = fsMap.get(selName);
        if (!reg || !st) continue;
        ctx.save();
        ctx.translate(0, -2.5 * invZ);
        ctx.shadowColor = "rgba(194, 84, 16, 0.25)";
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 3;
        if (!st.hasData && hatchPatternRef.current) {
          ctx.fillStyle = hatchPatternRef.current;
        } else {
          ctx.fillStyle = `rgb(${st.curRgb[0]}, ${st.curRgb[1]}, ${st.curRgb[2]})`;
        }
        fillRegionPolygon(ctx, pathCache, reg);
        ctx.shadowColor = "transparent";
        ctx.strokeStyle = AMBER_SELECTED;
        ctx.lineWidth = 2.4 * invZ;
        ctx.lineJoin = "round";
        strokeRegionOutline(ctx, selName);
        ctx.restore();
      }

      // Placed label bounding boxes (in logical canvas units) to prevent overlaps
      const placedBoxes: Array<{
        x1: number;
        y1: number;
        x2: number;
        y2: number;
      }> = [];
      const collidesWithBoxes = (
        x1: number,
        y1: number,
        x2: number,
        y2: number
      ) =>
        placedBoxes.some(
          (b) => !(x2 < b.x1 || x1 > b.x2 || y2 < b.y1 || y1 > b.y2)
        );

      // 6. Small state names for ~10 largest states on desktop (dark text + white halo)
      if (!isMobile) {
        const labelAlpha = isLoading
          ? easeOutCubic((loadElapsed - 950) / 450)
          : 1;
        if (labelAlpha > 0.02) {
          ctx.save();
          ctx.globalAlpha = labelAlpha;
          const fontSize = Math.max(8, 10 * invZ);
          ctx.font = `600 ${fontSize.toFixed(1)}px var(--font-sans), ui-sans-serif, system-ui, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.lineJoin = "round";

          for (const reg of regionPolys) {
            if (!TOP_STATE_LABEL_NAMES.has(reg.name)) continue;
            const yOff = selectedSet.has(reg.name) ? -2.5 * invZ : 0;
            const lx = reg.cx;
            const ly = reg.cy + yOff;
            const w = ctx.measureText(reg.name).width;
            const h = fontSize * 1.15;
            const x1 = lx - w / 2 - 2 * invZ;
            const x2 = lx + w / 2 + 2 * invZ;
            const y1 = ly - h / 2;
            const y2 = ly + h / 2;

            ctx.lineWidth = 3.2 * invZ;
            ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
            ctx.strokeText(reg.name, lx, ly);
            ctx.fillStyle = "#1b1d1f";
            ctx.fillText(reg.name, lx, ly);
            placedBoxes.push({ x1, y1, x2, y2 });
          }
          ctx.restore();
        }
      }

      // 7. City Nodes (solid blue-darker fill + 1.5px white ring + soft shadow, drop-in bounce)
      let nodeBaseAlpha = 1;
      let nodeDropY = 0;
      let nodeBounceScale = 1;
      if (isLoading) {
        const nt = clamp((loadElapsed - 1150) / 700, 0, 1);
        nodeBaseAlpha = easeOutCubic(nt * 1.35);
        nodeDropY = (1 - easeOutCubic(nt)) * -9 * invZ;
        nodeBounceScale = nt > 0 && nt < 1 ? 1 + 0.18 * Math.sin(Math.PI * nt) : 1;
      }

      if (nodeBaseAlpha > 0.01) {
        for (const node of cityNodes) {
          const isCitySelected = selectedCityName === node.city;
          const isCityHovered = hoveredCityName === node.city;
          const inSelectedState =
            node.stateName !== null && selectedSet.has(node.stateName);

          let alpha = nodeBaseAlpha;
          if (selectedCityName) {
            alpha *= isCitySelected ? 1 : 0.28;
          } else if (selectedSet.size > 0) {
            alpha *= inSelectedState ? 1 : 0.28;
          }

          const r =
            node.radius *
            invZ *
            nodeBounceScale *
            (isCityHovered || isCitySelected ? 1.28 : 1);
          const ny = node.y + nodeDropY;

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.shadowColor = "rgba(15, 23, 42, 0.28)";
          ctx.shadowBlur = 3.5;
          ctx.shadowOffsetY = 1.5;

          ctx.beginPath();
          ctx.arc(node.x, ny, r, 0, Math.PI * 2);
          ctx.fillStyle = isCitySelected ? AMBER_SELECTED : BLUE_DARKER;
          ctx.fill();

          ctx.shadowColor = "transparent";
          ctx.lineWidth = 1.5 * invZ;
          ctx.strokeStyle = "#ffffff";
          ctx.stroke();
          ctx.restore();
        }
      }

      // 8. City name labels (8 largest on desktop; more shown collision-free when zoomed in)
      if (!isMobile && nodeBaseAlpha > 0.2) {
        const labelQuota =
          zoom >= 2.6
            ? 45
            : zoom >= 1.8
              ? 28
              : zoom >= 1.25
                ? 16
                : 8;

        ctx.save();
        ctx.globalAlpha = nodeBaseAlpha;
        const cFontSize = Math.max(7.5, 9.8 * invZ);
        ctx.font = `600 ${cFontSize.toFixed(1)}px var(--font-sans), ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";

        let shown = 0;
        for (const node of citiesDesc) {
          if (shown >= labelQuota) break;
          const r = node.radius * invZ;
          const tw = ctx.measureText(node.city).width;
          const th = cFontSize * 1.15;

          // Try right of node first, then left if colliding
          const candidates = [
            { align: "left" as const, lx: node.x + r + 3.5 * invZ, x1: node.x + r + 2 * invZ, x2: node.x + r + 5 * invZ + tw },
            { align: "right" as const, lx: node.x - r - 3.5 * invZ, x1: node.x - r - 5 * invZ - tw, x2: node.x - r - 2 * invZ },
          ];
          const y1 = node.y - th / 2;
          const y2 = node.y + th / 2;

          let placed = false;
          for (const cand of candidates) {
            if (!collidesWithBoxes(cand.x1, y1, cand.x2, y2)) {
              ctx.textAlign = cand.align;
              ctx.lineWidth = 3.0 * invZ;
              ctx.strokeStyle = "rgba(255, 255, 255, 0.94)";
              ctx.strokeText(node.city, cand.lx, node.y);
              ctx.fillStyle = BLUE_DARKER;
              ctx.fillText(node.city, cand.lx, node.y);
              placedBoxes.push({ x1: cand.x1, y1, x2: cand.x2, y2 });
              placed = true;
              break;
            }
          }
          if (placed) shown += 1;
        }
        ctx.restore();
      }

      ctx.restore(); // End Zoom + Pan transform

      if (!prefersReduced && (isLoading || transitionStartMsRef.current !== null)) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    if (isVisible) {
      rafId = requestAnimationFrame(drawFrame);
    }

    return () => {
      mounted = false;
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    regionPolys,
    faintDotCache,
    cityNodes,
    citiesDesc,
    effectiveSelectedStates,
    hoveredMapRegion,
    hoveredCityName,
    selectedCityName,
    zoom,
    pan,
    isMobile,
    isVisible,
    prefersReduced,
    replayNonce,
    onCanvasFailure,
  ]);

  function clientToMapCoords(clientX: number, clientY: number) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const canvasX = ((clientX - rect.left) / rect.width) * LOGICAL_W;
    const canvasY = ((clientY - rect.top) / rect.height) * LOGICAL_H;
    return {
      x: (canvasX - pan.x) / zoom,
      y: (canvasY - pan.y) / zoom,
    };
  }

  function findCityNodeAt(mapX: number, mapY: number): CityNodeAggregate | null {
    const pad = 4 / zoom;
    for (let i = cityNodes.length - 1; i >= 0; i--) {
      const node = cityNodes[i];
      const hitR = Math.max(node.radius / zoom + pad, 6 / zoom);
      if ((node.x - mapX) ** 2 + (node.y - mapY) ** 2 <= hitR * hitR) {
        return node;
      }
    }
    return null;
  }

  function handleCanvasPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.button !== 0) return;
    dragRef.current = {
      active: zoom > 1,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      moved: false,
    };
    if (zoom > 1) {
      setIsDragging(true);
    }
  }

  function handleCanvasPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (dragRef.current.active && canvas) {
      const dxClient = e.clientX - dragRef.current.startClientX;
      const dyClient = e.clientY - dragRef.current.startClientY;
      if (Math.hypot(dxClient, dyClient) > 4) {
        dragRef.current.moved = true;
      }
      const rect = canvas.getBoundingClientRect();
      if (rect.width && rect.height) {
        const dxLogical = (dxClient / rect.width) * LOGICAL_W;
        const dyLogical = (dyClient / rect.height) * LOGICAL_H;
        setPan(
          clampPan(
            {
              x: dragRef.current.startPanX + dxLogical,
              y: dragRef.current.startPanY + dyLogical,
            },
            zoom
          )
        );
      }
      return;
    }

    const stage = stageRef.current;
    if (stage) {
      const sRect = stage.getBoundingClientRect();
      setTooltipPos({
        x: Math.min(Math.max(e.clientX - sRect.left + 14, 10), Math.max(10, sRect.width - 230)),
        y: Math.min(Math.max(e.clientY - sRect.top - 12, 10), Math.max(10, sRect.height - 125)),
      });
    }

    const coords = clientToMapCoords(e.clientX, e.clientY);
    if (!coords) return;

    const hitCity = findCityNodeAt(coords.x, coords.y);
    if (hitCity) {
      setHoveredCityName(hitCity.city);
      setHoveredMapRegion(hitCity.stateName);
      return;
    }

    setHoveredCityName(null);
    const region = lookupStateAtPoint(faintDotCache, coords.x, coords.y);
    setHoveredMapRegion(region);
  }

  function handleCanvasPointerUp() {
    dragRef.current.active = false;
    setIsDragging(false);
  }

  function handleCanvasPointerLeave() {
    dragRef.current.active = false;
    setIsDragging(false);
    setHoveredCityName(null);
    setHoveredMapRegion(null);
    setTooltipPos(null);
  }

  function selectSingleState(regionName: string) {
    setSelectedCityName(null);
    setHighlightedInstitutionId(null);
    setCompareStates([]);
    setSelectedMapRegion(selectedMapRegion === regionName ? null : regionName);
  }

  function handleCanvasClick(e: React.MouseEvent<HTMLCanvasElement>) {
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      return;
    }

    const coords = clientToMapCoords(e.clientX, e.clientY);
    if (!coords) return;

    const hitCity = findCityNodeAt(coords.x, coords.y);
    if (hitCity && !e.shiftKey) {
      setSelectedMapRegion(null);
      setCompareStates([]);
      setHighlightedInstitutionId(null);
      setSelectedCityName((prev) => (prev === hitCity.city ? null : hitCity.city));
      return;
    }

    const region = lookupStateAtPoint(faintDotCache, coords.x, coords.y);
    if (!region) return;

    if (e.shiftKey && effectiveSelectedStates.length >= 1) {
      const primary = effectiveSelectedStates[0];
      if (primary === region) {
        setCompareStates([]);
        setSelectedMapRegion(primary);
      } else {
        setSelectedCityName(null);
        setHighlightedInstitutionId(null);
        setCompareStates([primary, region]);
        setSelectedMapRegion(primary);
      }
      return;
    }

    selectSingleState(region);
  }

  function handleSelectSearchHit(hit: SearchHit) {
    setSearchOpen(false);
    setSearchQuery("");
    setSelectedCityName(null);
    setCompareStates([]);
    if (hit.kind === "state") {
      setHighlightedInstitutionId(null);
      setSelectedMapRegion(hit.regionName);
    } else {
      setHighlightedInstitutionId(hit.id);
      if (hit.regionName) {
        setSelectedMapRegion(hit.regionName);
      } else {
        const node = cityMap.get(hit.city);
        if (node) setSelectedCityName(node.city);
      }
    }
  }

  const buildStateProfile = useCallback(
    (regionName: string) => {
      const agg = regionMap.get(regionName);
      if (!agg) return null;

      const sortedByScore = [...agg.records].sort(
        (a, b) =>
          (b.preliminary_score ?? 0) - (a.preliminary_score ?? 0) ||
          b.h_index - a.h_index ||
          b.cited_by_count - a.cited_by_count
      );

      const instCounts = new Map<
        string,
        { id: string; name: string; slug: string; researchers: number; citations: number }
      >();
      const fieldCounts = new Map<string, number>();

      for (const r of agg.records) {
        const cur = instCounts.get(r.institution_id) || {
          id: r.institution_id,
          name: r.institution_name,
          slug: r.institution_slug,
          researchers: 0,
          citations: 0,
        };
        cur.researchers += 1;
        cur.citations += r.cited_by_count;
        instCounts.set(r.institution_id, cur);

        if (r.primary_field) {
          fieldCounts.set(
            r.primary_field,
            (fieldCounts.get(r.primary_field) ?? 0) + 1
          );
        }
      }

      const topInsts = Array.from(instCounts.values())
        .sort((a, b) => b.researchers - a.researchers || b.citations - a.citations)
        .slice(0, 5);

      const topFlds = Array.from(fieldCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, count]) => ({ name, count }));

      const shareBase =
        selectedField === "all"
          ? totalNationalCohortResearchers
          : activeFieldTotalResearchers;
      const cohortSharePct =
        shareBase > 0 ? Math.round((agg.researchers / shareBase) * 1000) / 10 : 0;

      const directoryStateParam = agg.dataStateNames[0] || agg.name;

      return {
        agg,
        cohortSharePct,
        topInstitutions: topInsts,
        topResearchers: sortedByScore.slice(0, 5),
        topFields: topFlds,
        directoryHref: `/directory?state=${encodeURIComponent(directoryStateParam)}`,
      };
    },
    [regionMap, selectedField, totalNationalCohortResearchers, activeFieldTotalResearchers]
  );

  const primaryProfile = useMemo(() => {
    if (effectiveSelectedStates.length === 0) return null;
    return buildStateProfile(effectiveSelectedStates[0]);
  }, [effectiveSelectedStates, buildStateProfile]);

  const secondaryProfile = useMemo(() => {
    if (effectiveSelectedStates.length < 2) return null;
    return buildStateProfile(effectiveSelectedStates[1]);
  }, [effectiveSelectedStates, buildStateProfile]);

  const activeCity = selectedCityName ? cityMap.get(selectedCityName) ?? null : null;
  const hoveredCity = hoveredCityName ? cityMap.get(hoveredCityName) ?? null : null;
  const hoveredAgg =
    !hoveredCity && hoveredMapRegion
      ? regionMap.get(hoveredMapRegion) ?? null
      : null;

  const panelOpen = Boolean(primaryProfile || activeCity);
  const metricSummaryLabel =
    metric === "researchers"
      ? "researchers"
      : metric === "institutions"
        ? "institutions"
        : "citations";

  return (
    <section
      ref={cardRef}
      aria-label="Research Map of India (interactive enhancement of State & Union Territory Breakdown table)"
      className="irei-card p-6 space-y-5"
    >
      {/* Header & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">
              Research Map of India
            </h2>
            <p className="text-xs text-[var(--text2)]">
              Click a state or city node to inspect its research profile · Shift+click
              a second state to compare
            </p>
          </div>
          <button
            type="button"
            onClick={triggerReplay}
            className="irei-btn-ghost inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium cursor-pointer shrink-0 xl:hidden"
            title="Replay map animation"
          >
            <RotateCcw className="h-3 w-3" />
            Replay
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          {/* Metric Toggle Pills */}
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
                    onClick={() => setMetric(m)}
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
          <label className="sr-only" htmlFor="landscape-map-field-filter">
            Filter map by research field
          </label>
          <select
            id="landscape-map-field-filter"
            value={selectedField}
            onChange={(e) => setSelectedField(e.target.value)}
            className="rounded-xl border border-[var(--border-strong)] bg-[var(--white)] px-3 py-1.5 text-xs text-[var(--text)] focus:border-[var(--blue)] focus:outline-none max-w-[205px]"
          >
            <option value="all">All fields ({fields.length})</option>
            {fields.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>

          {/* Search box (state or institution) */}
          <div ref={searchBoxRef} className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text3)]" />
            <input
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && searchHits.length > 0) {
                  e.preventDefault();
                  handleSelectSearchHit(searchHits[0]);
                } else if (e.key === "Escape") {
                  setSearchOpen(false);
                }
              }}
              placeholder="Search state or institution..."
              aria-label="Search state or institution on map"
              className="w-[215px] rounded-xl border border-[var(--border-strong)] bg-[var(--white)] pl-8 pr-7 py-1.5 text-xs text-[var(--text)] placeholder:text-[var(--text3)] focus:border-[var(--blue)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSearchOpen(false);
                }}
                aria-label="Clear map search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text3)] hover:text-[var(--text)] cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
            {searchOpen && searchHits.length > 0 && (
              <div className="absolute right-0 mt-1.5 z-30 w-72 max-h-64 overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--white)] shadow-lg divide-y divide-[var(--border)]">
                {searchHits.map((hit) =>
                  hit.kind === "state" ? (
                    <button
                      key={`st-${hit.regionName}`}
                      type="button"
                      onClick={() => handleSelectSearchHit(hit)}
                      className="w-full px-3 py-2 text-left hover:bg-[var(--blue-xl)] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="text-xs font-medium text-[var(--text)] truncate">
                        {hit.regionName}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--blue)] shrink-0">
                        State · {hit.researchers}
                      </span>
                    </button>
                  ) : (
                    <button
                      key={`in-${hit.id}`}
                      type="button"
                      onClick={() => handleSelectSearchHit(hit)}
                      className="w-full px-3 py-2 text-left hover:bg-[var(--blue-xl)] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="min-w-0">
                        <span className="block text-xs font-medium text-[var(--text)] truncate">
                          {hit.name}
                        </span>
                        <span className="block text-[10px] text-[var(--text2)] truncate">
                          {hit.city}
                          {hit.regionName ? `, ${hit.regionName}` : ""}
                        </span>
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text2)] shrink-0">
                        {hit.researchers} res.
                      </span>
                    </button>
                  )
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={triggerReplay}
            className="hidden xl:inline-flex items-center gap-1.5 irei-btn-ghost px-3 py-1.5 text-[11px] font-medium cursor-pointer shrink-0"
            title="Replay load animation"
          >
            <RotateCcw className="h-3 w-3" />
            Replay
          </button>
        </div>
      </div>

      {/* Main Content: Map Stage (+ Legend & Top 5) & Side Profile Panel */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div
          className={`${
            panelOpen ? "lg:col-span-7" : "lg:col-span-12"
          } space-y-5 min-w-0`}
        >
          {/* Light Canvas Map Stage */}
          <div
            ref={stageRef}
            className="relative flex justify-center items-center rounded-2xl border border-[var(--border)] bg-[var(--blue-xl)] p-3 sm:p-5 overflow-hidden"
          >
            {/* Zoom Controls (+, -, Reset) */}
            <div
              className="absolute top-3 right-3 z-20 flex flex-col gap-1 rounded-xl border border-[var(--border-strong)] bg-[var(--white)] p-1 shadow-sm"
              role="group"
              aria-label="Map zoom controls"
            >
              <button
                type="button"
                onClick={() => zoomAtPoint(zoom * 1.35)}
                disabled={zoom >= MAX_ZOOM - 0.01}
                aria-label="Zoom in"
                title="Zoom in"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text)] hover:bg-[var(--blue-xl)] hover:text-[var(--blue)] disabled:opacity-40 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => zoomAtPoint(zoom / 1.35)}
                disabled={zoom <= MIN_ZOOM + 0.01}
                aria-label="Zoom out"
                title="Zoom out"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text)] hover:bg-[var(--blue-xl)] hover:text-[var(--blue)] disabled:opacity-40 cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                disabled={zoom <= 1.01}
                aria-label="Reset map zoom"
                title="Reset zoom"
                className="flex h-7 w-7 items-center justify-center rounded-lg font-mono text-[10px] font-semibold text-[var(--text2)] hover:bg-[var(--blue-xl)] hover:text-[var(--blue)] disabled:opacity-40 cursor-pointer"
              >
                1×
              </button>
            </div>

            {zoom > 1.02 && (
              <div className="pointer-events-none absolute top-3 left-3 z-20 rounded-full border border-[var(--border-strong)] bg-[var(--white)]/90 px-2.5 py-0.5 font-mono text-[10px] text-[var(--text2)] shadow-sm">
                {zoom.toFixed(1)}× · Drag to pan
              </div>
            )}

            <canvas
              ref={canvasRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerLeave={handleCanvasPointerLeave}
              onClick={handleCanvasClick}
              role="img"
              aria-label={`Interactive choropleth and city-node research map of India showing ${METRIC_LABELS[metric]}`}
              className={`w-full max-w-[560px] aspect-[600/660] h-auto select-none ${
                zoom > 1
                  ? isDragging
                    ? "cursor-grabbing"
                    : "cursor-grab"
                  : "cursor-pointer"
              }`}
              style={{ touchAction: zoom > 1 ? "none" : "pan-y" }}
            />

            {/* Keyboard-accessible state selector buttons */}
            <div className="sr-only focus-within:not-sr-only">
              {INDIA_MAP_GEOMETRY.regions.map((reg) => {
                const agg = regionMap.get(reg.name);
                const val = getRegionMetricValue(agg);
                return (
                  <button
                    key={reg.name}
                    type="button"
                    aria-label={`${reg.name}: ${
                      (agg?.researchers ?? 0) === 0
                        ? "No indexed researchers"
                        : `${formatNumber(agg?.researchers ?? 0)} researchers, ${formatNumber(
                            agg?.institutions ?? 0
                          )} institutions, ${formatNumber(agg?.citations ?? 0)} citations (${METRIC_LABELS[metric]}: ${formatNumber(val)})`
                    }`}
                    aria-pressed={effectiveSelectedStates.includes(reg.name)}
                    onFocus={() => setHoveredMapRegion(reg.name)}
                    onBlur={() => setHoveredMapRegion(null)}
                    onClick={() => selectSingleState(reg.name)}
                    className="sr-only focus:not-sr-only focus:absolute focus:bottom-3 focus:left-3 focus:z-30 focus:rounded-lg focus:border focus:border-[var(--blue)] focus:bg-[var(--white)] focus:px-3 focus:py-1.5 focus:text-xs focus:font-medium focus:text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--blue)]"
                  >
                    {reg.name}
                  </button>
                );
              })}
            </div>

            {/* Hover Tooltip (City Node shows City Name first bold, or State) */}
            {tooltipPos && (hoveredCity || hoveredAgg) && (
              <div
                data-testid="map-tooltip"
                className="pointer-events-none absolute z-20 rounded-xl border border-[var(--border-strong)] bg-[var(--white)] px-3 py-2 text-xs shadow-md min-w-[190px]"
                style={{ left: tooltipPos.x, top: tooltipPos.y }}
              >
                {hoveredCity ? (
                  <>
                    <div className="font-bold text-[var(--text)] flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[var(--blue-darker)] border border-white ring-1 ring-[var(--border-strong)] shrink-0" />
                      {hoveredCity.city}
                    </div>
                    {hoveredCity.stateName && (
                      <div className="text-[11px] text-[var(--text2)] mt-0.5">
                        {hoveredCity.stateName}
                      </div>
                    )}
                    <div className="mt-1.5 space-y-0.5 font-mono text-[11px] text-[var(--text2)]">
                      <div className="flex justify-between gap-4">
                        <span>Institutions:</span>
                        <span className="text-[var(--text)] font-medium">
                          {formatNumber(hoveredCity.institutions.length)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span>Researchers:</span>
                        <span className="text-[var(--text)] font-medium">
                          {formatNumber(hoveredCity.researchers)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span>Citations:</span>
                        <span className="text-[var(--text)] font-medium">
                          {formatNumber(hoveredCity.citations)}
                        </span>
                      </div>
                    </div>
                  </>
                ) : (
                  hoveredAgg && (
                    <>
                      <div className="font-semibold text-[var(--text)]">
                        {hoveredAgg.name}
                      </div>
                      {hoveredAgg.researchers === 0 ? (
                        <div className="mt-1 text-[11px] text-[var(--text2)]">
                          No indexed researchers
                        </div>
                      ) : (
                        <div className="mt-1.5 space-y-0.5 font-mono text-[11px] text-[var(--text2)]">
                          <div className="flex justify-between gap-4">
                            <span>Researchers:</span>
                            <span className="text-[var(--text)] font-medium">
                              {formatNumber(hoveredAgg.researchers)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span>Institutions:</span>
                            <span className="text-[var(--text)] font-medium">
                              {formatNumber(hoveredAgg.institutions)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span>Citations:</span>
                            <span className="text-[var(--text)] font-medium">
                              {formatNumber(hoveredAgg.citations)}
                            </span>
                          </div>
                        </div>
                      )}
                    </>
                  )
                )}
              </div>
            )}
          </div>

          {/* 5-Step Legend & Top 5 List */}
          <div
            className={`grid grid-cols-1 ${
              panelOpen ? "md:grid-cols-1" : "md:grid-cols-12"
            } gap-4 items-start transition-all duration-700 ${
              step4Ready ? "opacity-100 translate-y-0" : "opacity-0 translate-y-2"
            }`}
          >
            {/* 5-Step Quantile Swatches + Hatched Grey "No data" + City Node Marker Key */}
            <div
              className={`${
                panelOpen ? "" : "md:col-span-6"
              } rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-4 space-y-3`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="mono-label text-[10px]">
                  5-Step Quantile Scale ({METRIC_LABELS[metric]})
                </span>
                <span className="font-mono text-[10px] text-[var(--text2)]">
                  {cityNodes.length} city nodes
                </span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 items-start">
                {steppedClasses.map((cls, idx) => {
                  const stop =
                    LIGHT_BLUE_STEPS[Math.min(4, cls.index)] ??
                    LIGHT_BLUE_STEPS[0];
                  return (
                    <div key={`${metric}-${idx}`} className="space-y-1">
                      <div
                        className="h-3.5 w-full rounded border border-[var(--border-strong)]"
                        style={{ backgroundColor: stop.hex }}
                      />
                      <div className="font-mono text-[10px] text-[var(--text2)] leading-tight text-center">
                        {cls.min === cls.max
                          ? formatRangeValue(cls.min, metric)
                          : `${formatRangeValue(cls.min, metric)}–${formatRangeValue(
                              cls.max,
                              metric
                            )}`}
                      </div>
                    </div>
                  );
                })}
                <div className="space-y-1">
                  <div
                    className="h-3.5 w-full rounded border border-[var(--border-strong)]"
                    style={{
                      backgroundColor: MAP_NEUTRAL_GREY,
                      backgroundImage:
                        "repeating-linear-gradient(45deg, transparent, transparent 3px, rgba(139,144,153,0.34) 3px, rgba(139,144,153,0.34) 4px)",
                    }}
                  />
                  <div className="font-mono text-[10px] text-[var(--text2)] leading-tight text-center">
                    No data
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t border-[var(--border)] text-[11px] text-[var(--text2)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--blue-darker)] border border-white ring-1 ring-[var(--border-strong)]" />
                  Institution city node (size = researchers)
                </span>
                {unmappedRegions.length > 0 && (
                  <span className="font-mono text-[10px] text-[var(--text3)]">
                    Unmapped region:{" "}
                    {unmappedRegions
                      .map((u) => `${u.dataState} (${u.researchers})`)
                      .join(", ")}
                  </span>
                )}
              </div>
            </div>

            {/* Top 5 States by Selected Metric */}
            <div
              className={`${
                panelOpen ? "" : "md:col-span-6"
              } rounded-2xl border border-[var(--border)] bg-[var(--bg-2)] p-4 space-y-2.5`}
            >
              <div className="mono-label text-[10px]">
                Top 5 states by {metricSummaryLabel}
              </div>
              {top5States.length === 0 ? (
                <p className="text-xs text-[var(--text2)]">
                  No states have indexed researchers for this filter.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {top5States.map((st, idx) => {
                    const val = getRegionMetricValue(st);
                    const isActive =
                      effectiveSelectedStates.includes(st.name) ||
                      hoveredMapRegion === st.name;
                    return (
                      <button
                        key={st.name}
                        type="button"
                        onMouseEnter={() => setHoveredMapRegion(st.name)}
                        onMouseLeave={() => setHoveredMapRegion(null)}
                        onClick={() => selectSingleState(st.name)}
                        className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                          isActive
                            ? "bg-[var(--blue-xl)] border border-[var(--blue-l)]"
                            : "hover:bg-[var(--white)] border border-transparent"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] text-[var(--text3)] w-4 shrink-0">
                            {idx + 1}.
                          </span>
                          <span className="truncate font-medium text-[var(--text)]">
                            {st.name}
                          </span>
                        </span>
                        <span className="font-mono text-xs font-medium text-[var(--blue)] shrink-0">
                          {step4Ready ? (
                            metric === "citations" ? (
                              formatRangeValue(val, metric)
                            ) : (
                              <CountUp
                                key={`top5-${metric}-${selectedField}-${countRunKey}-${st.name}`}
                                value={val}
                              />
                            )
                          ) : (
                            "0"
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Light Side Panel (Single State, Shift+Click Compare, or City Node Institutions) */}
        {panelOpen && (
          <aside
            key={
              activeCity
                ? `city-${activeCity.city}`
                : effectiveSelectedStates.join("|")
            }
            aria-label="Selected region or city profile"
            className="lg:col-span-5 irei-map-panel rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-2)] p-5 space-y-5"
          >
            {activeCity ? (
              <>
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3.5">
                  <div>
                    <div className="mono-label text-[10px] text-[var(--blue)]">
                      Institution City Node
                    </div>
                    <h3 className="text-xl font-light tracking-tight text-[var(--text)] mt-0.5 flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 text-[var(--blue)] shrink-0" />
                      {activeCity.city}
                    </h3>
                    {activeCity.stateName && (
                      <button
                        type="button"
                        onClick={() => selectSingleState(activeCity.stateName!)}
                        className="text-xs text-[var(--blue)] hover:underline mt-0.5 cursor-pointer"
                      >
                        View {activeCity.stateName} profile →
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCityName(null);
                      setHighlightedInstitutionId(null);
                    }}
                    aria-label="Close city panel"
                    className="rounded-lg border border-[var(--border-strong)] bg-[var(--white)] p-1.5 text-[var(--text2)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--white)] p-3">
                    <div className="mono-label text-[9.5px]">Institutions</div>
                    <div className="mt-1 text-xl font-light text-[var(--text)]">
                      <CountUp value={activeCity.institutions.length} />
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--white)] p-3">
                    <div className="mono-label text-[9.5px]">Researchers</div>
                    <div className="mt-1 text-xl font-light text-[var(--text)]">
                      <CountUp value={activeCity.researchers} />
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--border)] bg-[var(--white)] p-3">
                    <div className="mono-label text-[9.5px]">Citations</div>
                    <div className="mt-1 text-xl font-light text-[var(--text)]">
                      <CountUp value={activeCity.citations} compact />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="mono-label text-[10px] flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-[var(--blue)]" />
                    Institutions in {activeCity.city} ({activeCity.institutions.length})
                  </div>
                  <div className="max-h-56 overflow-y-auto divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--white)]">
                    {activeCity.institutions.map((inst) => (
                      <Link
                        key={inst.id}
                        href={`/institutions/${inst.slug}`}
                        className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs hover:bg-[var(--blue-xl)] transition-colors"
                      >
                        <span className="truncate font-medium text-[var(--text)]">
                          {inst.name}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--text2)] shrink-0">
                          {inst.researchers} res ·{" "}
                          {formatCompactNumber(inst.citations)}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="mono-label text-[10px] flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-[var(--blue)]" />
                    Top Indexed Researchers
                  </div>
                  <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--white)]">
                    {activeCity.records.slice(0, 5).map((r) => (
                      <Link
                        key={r.id}
                        href={`/researchers/${r.slug}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[var(--blue-xl)] transition-colors"
                      >
                        <span className="truncate text-[var(--text)] font-medium">
                          {r.full_name}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--blue)] shrink-0">
                          {r.preliminary_score?.toFixed(1) ?? "—"}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              </>
            ) : primaryProfile && secondaryProfile ? (
              <>
                <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3.5">
                  <div>
                    <div className="mono-label text-[10px] text-[var(--blue)]">
                      Side-by-Side State Comparison
                    </div>
                    <h3 className="text-base font-semibold text-[var(--text)] mt-0.5">
                      {primaryProfile.agg.name} vs {secondaryProfile.agg.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCompareStates([]);
                      setSelectedMapRegion(null);
                    }}
                    aria-label="Close comparison panel"
                    className="rounded-lg border border-[var(--border-strong)] bg-[var(--white)] p-1.5 text-[var(--text2)] hover:text-[var(--text)] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {[primaryProfile, secondaryProfile].map((prof) => (
                    <div
                      key={prof.agg.name}
                      className="rounded-xl border border-[var(--border)] bg-[var(--white)] p-3.5 space-y-3"
                    >
                      <div className="font-semibold text-sm text-[var(--text)] truncate">
                        {prof.agg.name}
                      </div>
                      <div className="space-y-1.5 text-xs font-mono">
                        <div className="flex justify-between">
                          <span className="text-[var(--text2)]">Res:</span>
                          <span className="text-[var(--text)] font-medium">
                            {formatNumber(prof.agg.researchers)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[var(--text2)]">Inst:</span>
                          <span className="text-[var(--text)] font-medium">
                            {formatNumber(prof.agg.institutions)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[var(--text2)]">Cit:</span>
                          <span className="text-[var(--text)] font-medium">
                            {formatCompactNumber(prof.agg.citations)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[var(--text2)]">Share:</span>
                          <span className="text-[var(--text)] font-medium">
                            {prof.cohortSharePct}%
                          </span>
                        </div>
                      </div>
                      <div className="pt-2 border-t border-[var(--border)] text-[11px] space-y-1">
                        <div className="mono-label text-[9.5px]">
                          Top institution
                        </div>
                        <div className="text-[var(--text)] truncate">
                          {prof.topInstitutions[0]?.name ?? "—"}
                        </div>
                        <div className="mono-label text-[9.5px] pt-1">
                          Top researcher
                        </div>
                        <div className="text-[var(--text)] truncate">
                          {prof.topResearchers[0]?.full_name ?? "—"}
                        </div>
                      </div>
                      <Link
                        href={prof.directoryHref}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--blue)] hover:underline"
                      >
                        Directory <ArrowRight className="h-3 w-3" />
                      </Link>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              primaryProfile && (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3.5">
                    <div>
                      <div className="mono-label text-[10px] text-[var(--blue)]">
                        State / UT Profile
                      </div>
                      <h3 className="text-xl font-light tracking-tight text-[var(--text)] mt-0.5 flex items-center gap-1.5">
                        <MapPin className="h-4 w-4 text-[var(--blue)] shrink-0" />
                        {primaryProfile.agg.name}
                      </h3>
                      <p className="text-[11px] text-[var(--text2)] mt-0.5">
                        Shift+click a second state to compare
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMapRegion(null);
                        setHighlightedInstitutionId(null);
                      }}
                      aria-label="Close state profile panel"
                      className="rounded-lg border border-[var(--border-strong)] bg-[var(--white)] p-1.5 text-[var(--text2)] hover:text-[var(--text)] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {primaryProfile.agg.researchers === 0 ? (
                    <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--white)] p-4 text-xs text-[var(--text2)]">
                      No indexed researchers currently mapped to{" "}
                      <strong className="text-[var(--text)]">
                        {primaryProfile.agg.name}
                      </strong>
                      {selectedField !== "all" ? ` in ${selectedField}` : ""}.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--white)] p-3">
                          <div className="mono-label text-[9.5px]">
                            Researchers
                          </div>
                          <div className="mt-1 text-2xl font-light text-[var(--text)]">
                            <CountUp value={primaryProfile.agg.researchers} />
                          </div>
                        </div>
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--white)] p-3">
                          <div className="mono-label text-[9.5px]">
                            Institutions
                          </div>
                          <div className="mt-1 text-2xl font-light text-[var(--text)]">
                            <CountUp value={primaryProfile.agg.institutions} />
                          </div>
                        </div>
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--white)] p-3">
                          <div className="mono-label text-[9.5px]">
                            Cohort Citations
                          </div>
                          <div className="mt-1 text-2xl font-light text-[var(--text)]">
                            <CountUp
                              value={primaryProfile.agg.citations}
                              compact
                            />
                          </div>
                        </div>
                        <div className="rounded-xl border border-[var(--border)] bg-[var(--white)] p-3">
                          <div className="mono-label text-[9.5px]">
                            National Share
                          </div>
                          <div className="mt-1 text-2xl font-light text-[var(--text)]">
                            <CountUp
                              value={primaryProfile.cohortSharePct}
                              decimals={1}
                              suffix="%"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="mono-label text-[10px] flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 text-[var(--blue)]" />
                          Top 5 Institutions
                        </div>
                        <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--white)]">
                          {primaryProfile.topInstitutions.map((inst) => (
                            <Link
                              key={inst.id}
                              href={`/institutions/${inst.slug}`}
                              className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                                highlightedInstitutionId === inst.id
                                  ? "bg-[var(--blue-xl)] font-semibold"
                                  : "hover:bg-[var(--blue-xl)]"
                              }`}
                            >
                              <span className="truncate font-medium text-[var(--text)]">
                                {inst.name}
                              </span>
                              <span className="font-mono text-[11px] text-[var(--text2)] shrink-0">
                                {inst.researchers} res.
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="mono-label text-[10px] flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 text-[var(--blue)]" />
                          Top 5 Researchers (by Score)
                        </div>
                        <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--white)]">
                          {primaryProfile.topResearchers.map((r) => (
                            <Link
                              key={r.id}
                              href={`/researchers/${r.slug}`}
                              className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[var(--blue-xl)] transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-medium text-[var(--text)]">
                                  {r.full_name}
                                </div>
                                <div className="truncate text-[10px] text-[var(--text2)]">
                                  {r.institution_name}
                                </div>
                              </div>
                              <span className="font-mono text-[11px] text-[var(--blue)] shrink-0">
                                {r.preliminary_score?.toFixed(1) ?? "—"}
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="mono-label text-[10px]">
                          Top 3 Research Fields
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {primaryProfile.topFields.map((f) => (
                            <span
                              key={f.name}
                              className="rounded-full border border-[var(--blue-l)] bg-[var(--blue-xl)] px-2.5 py-1 text-[11px] font-medium text-[var(--blue-d)]"
                            >
                              {f.name} ({f.count})
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="pt-1">
                        <Link
                          href={primaryProfile.directoryHref}
                          className="irei-btn w-full inline-flex items-center justify-center gap-2 py-2.5 text-xs"
                        >
                          View in Scientists directory
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </>
                  )}
                </>
              )
            )}
          </aside>
        )}
      </div>
    </section>
  );
}

export function LandscapeIndiaMap({
  records,
  fields,
  totalNationalCohortResearchers,
}: {
  records: LandscapeMapResearcherRecord[];
  fields: string[];
  totalNationalCohortResearchers: number;
}) {
  const [canvasFailed, setCanvasFailed] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      try {
        const probe = document.createElement("canvas");
        if (!probe.getContext || !probe.getContext("2d")) {
          setCanvasFailed(true);
        }
      } catch {
        setCanvasFailed(true);
      }
    });
    return () => cancelAnimationFrame(raf);
  }, []);

  const svgFallback = (
    <LandscapeIndiaSvgFallback
      records={records}
      fields={fields}
      totalNationalCohortResearchers={totalNationalCohortResearchers}
    />
  );

  if (canvasFailed) {
    return svgFallback;
  }

  return (
    <MapErrorBoundary fallback={svgFallback}>
      <LightInteractiveIndiaMap
        records={records}
        fields={fields}
        totalNationalCohortResearchers={totalNationalCohortResearchers}
        onCanvasFailure={() => setCanvasFailed(true)}
      />
    </MapErrorBoundary>
  );
}
