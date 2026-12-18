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
  ArrowLeft,
  ArrowRight,
  Box,
  Building2,
  Hash,
  MapPin,
  Maximize2,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Sun,
  Users,
  X,
} from "lucide-react";
import { CountUp } from "@/components/MotionPrimitives";
import { useLandscapeSync } from "@/components/LandscapeSyncContext";
import { LandscapeIndiaSvgFallback } from "@/components/LandscapeIndiaSvgFallback";
import { lookupCitySvgCoords } from "@/lib/data/india-city-coords";
import {
  getIndiaRegionPolygons,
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

interface CityCluster {
  id: string;
  x: number;
  y: number;
  radius: number;
  count: number;
  totalInstitutions: number;
  totalResearchers: number;
  totalCitations: number;
  stateName: string | null;
  cities: CityNodeAggregate[];
}

interface PlacedLabel {
  city: string;
  x: number;
  y: number;
  anchor: "start" | "end" | "middle";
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

// Light mode 5 single-hue blue steps (~14-17% HSL lightness gap per step; >= 4.5:1 contrast with dark text on 0-2, white on 3-4)
const LIGHT_STEPS = ["#bad8f5", "#7cb5ea", "#3b8cd6", "#0064bd", "#003a6e"] as const;
// Night mode 5 distinct blue-to-cyan steps (higher = brighter, >= 4.5:1 contrast with white on 0-2, dark ink on 3-4)
const NIGHT_STEPS = [
  "#0e3662",
  "#165699",
  "#0072d6",
  "#38acef",
  "#7fd6ff",
] as const;

const LOGICAL_W = INDIA_MAP_GEOMETRY.width || 600;
const LOGICAL_H = INDIA_MAP_GEOMETRY.height || 660;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const NIGHT_STORAGE_KEY = "irei_landscape_night_view";
const SHOW_VALUES_STORAGE_KEY = "irei_landscape_show_values";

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

function clampPan(pan: { x: number; y: number }, zoom: number) {
  if (zoom <= 1.001) return { x: 0, y: 0 };
  const minX = LOGICAL_W * (1 - zoom);
  const minY = LOGICAL_H * (1 - zoom);
  return {
    x: clamp(pan.x, minX, 0),
    y: clamp(pan.y, minY, 0),
  };
}

function isPointInsideRegion(
  px: number,
  py: number,
  poly: RegionPolygonEntry
): boolean {
  if (px < poly.minX || px > poly.maxX || py < poly.minY || py > poly.maxY) {
    return false;
  }
  let inside = false;
  for (const ring of poly.rings) {
    if (px < ring.minX || px > ring.maxX || py < ring.minY || py > ring.maxY) {
      continue;
    }
    const pts = ring.points;
    const n = pts.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const xi = pts[i];
      const yi = pts[i + 1];
      const xj = pts[j];
      const yj = pts[j + 1];
      const intersects =
        yi > py !== yj > py &&
        px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-9) + xi;
      if (intersects) inside = !inside;
    }
  }
  return inside;
}

function isBoxInsideRegion(
  cx: number,
  cy: number,
  w: number,
  h: number,
  poly: RegionPolygonEntry
): boolean {
  const hw = w * 0.42;
  const hh = h * 0.42;
  return (
    isPointInsideRegion(cx, cy, poly) &&
    isPointInsideRegion(cx - hw, cy, poly) &&
    isPointInsideRegion(cx + hw, cy, poly) &&
    isPointInsideRegion(cx, cy - hh, poly) &&
    isPointInsideRegion(cx, cy + hh, poly)
  );
}

function InteractiveResearchMap({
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
  const [compareStates, setCompareStates] = useState<string[]>([]);
  const [selectedCityName, setSelectedCityName] = useState<string | null>(null);
  const [hoveredCityName, setHoveredCityName] = useState<string | null>(null);
  const [highlightedInstitutionId, setHighlightedInstitutionId] = useState<
    string | null
  >(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);

  // Night view & Show values toggles (default OFF, persisted per browser session)
  const [nightMode, setNightMode] = useState(false);
  const [showValues, setShowValues] = useState(false);
  const [presShowValues, setPresShowValues] = useState(true);
  // Subtle 3D value-extrusion toggle (default OFF) & Presentation mode (default OFF)
  const [is3dView, setIs3dView] = useState(false);
  const [presentationMode, setPresentationMode] = useState(false);
  const [hoveredCluster, setHoveredCluster] = useState<CityCluster | null>(null);

  // Camera Zoom & Pan (applied via GPU CSS transform on SVG viewport)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [animateCamera, setAnimateCamera] = useState(true);
  const [isDragging, setIsDragging] = useState(false);

  const [isMobile, setIsMobile] = useState(false);
  const [prefersReduced, setPrefersReduced] = useState(false);
  const [isOffscreen, setIsOffscreen] = useState(false);
  const [loadPhase, setLoadPhase] = useState<"idle" | "go" | "settled">("idle");
  const [step4Ready, setStep4Ready] = useState(false);
  const [countRunKey, setCountRunKey] = useState(0);
  const [replayKey, setReplayKey] = useState(0);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(
    null
  );

  const cardRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const hasPlayedOnceRef = useRef(false);
  const loadTimersRef = useRef<number[]>([]);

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
  const pinchStateRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
  } | null>(null);

  // Restore Night View session preference + detect mobile / reduced motion
  useEffect(() => {
    const mobMq = window.matchMedia("(max-width: 767px)");
    const redMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      setIsMobile(mobMq.matches);
      setPrefersReduced(redMq.matches);
      if (redMq.matches) {
        setLoadPhase("settled");
        setStep4Ready(true);
      }
    };
    const raf = requestAnimationFrame(() => {
      try {
        if (window.sessionStorage.getItem(NIGHT_STORAGE_KEY) === "1") {
          setNightMode(true);
        }
        if (window.sessionStorage.getItem(SHOW_VALUES_STORAGE_KEY) === "1") {
          setShowValues(true);
        }
      } catch {
        // ignore storage access issues
      }
      sync();
    });
    mobMq.addEventListener("change", sync);
    redMq.addEventListener("change", sync);
    return () => {
      cancelAnimationFrame(raf);
      mobMq.removeEventListener("change", sync);
      redMq.removeEventListener("change", sync);
    };
  }, []);

  function toggleNightMode() {
    setNightMode((prev) => {
      const next = !prev;
      try {
        window.sessionStorage.setItem(NIGHT_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  }

  function toggleShowValues() {
    if (presentationMode) {
      setPresShowValues((prev) => !prev);
      return;
    }
    setShowValues((prev) => {
      const next = !prev;
      try {
        window.sessionStorage.setItem(SHOW_VALUES_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  }

  function enterPresentationMode() {
    setPresShowValues(true);
    setPresentationMode(true);
  }

  const effectiveShowValues = presentationMode ? presShowValues : showValues;

  const regionPolys = useMemo(() => getIndiaRegionPolygons(), []);
  const regionPolyMap = useMemo(() => {
    const m = new Map<string, RegionPolygonEntry>();
    for (const r of regionPolys) m.set(r.name, r);
    return m;
  }, [regionPolys]);

  const clearLoadTimers = useCallback(() => {
    for (const id of loadTimersRef.current) window.clearTimeout(id);
    loadTimersRef.current = [];
  }, []);

  const playLoadSequence = useCallback(() => {
    clearLoadTimers();
    if (prefersReduced) {
      setLoadPhase("settled");
      setStep4Ready(true);
      setCountRunKey((k) => k + 1);
      return;
    }
    setHoveredCityName(null);
    setHoveredCluster(null);
    setHoveredMapRegion(null);
    setTooltipPos(null);
    setLoadPhase("idle");
    setStep4Ready(false);
    setReplayKey((k) => k + 1);
    const raf1 = requestAnimationFrame(() => {
      const raf2 = requestAnimationFrame(() => {
        setLoadPhase("go");
        const t1 = window.setTimeout(() => {
          setStep4Ready(true);
          setCountRunKey((k) => k + 1);
        }, 4100);
        const t2 = window.setTimeout(() => {
          setLoadPhase("settled");
        }, 4500);
        loadTimersRef.current.push(t1, t2);
      });
      loadTimersRef.current.push(raf2 as unknown as number);
    });
    loadTimersRef.current.push(raf1 as unknown as number);
  }, [clearLoadTimers, prefersReduced, setHoveredMapRegion]);

  function skipLoadSequence() {
    clearLoadTimers();
    setLoadPhase("settled");
    setStep4Ready(true);
    setCountRunKey((k) => k + 1);
  }

  useEffect(() => clearLoadTimers, [clearLoadTimers]);

  // IntersectionObserver: trigger 4.5s forming sequence once at ~30% visibility + pause offscreen
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      const raf = requestAnimationFrame(() => {
        if (!hasPlayedOnceRef.current) {
          hasPlayedOnceRef.current = true;
          playLoadSequence();
        }
      });
      return () => cancelAnimationFrame(raf);
    }

    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        setIsOffscreen(!entry.isIntersecting);
        const visibleEnough =
          entry.intersectionRatio >= 0.3 ||
          (entry.isIntersecting &&
            entry.boundingClientRect.height > window.innerHeight * 0.85 &&
            entry.intersectionRatio >= 0.2);
        if (visibleEnough && !hasPlayedOnceRef.current) {
          hasPlayedOnceRef.current = true;
          playLoadSequence();
        }
      },
      { threshold: [0.05, 0.2, 0.3] }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [playLoadSequence]);

  // Radial forming wave metadata (center of India outwards, 60ms stagger, 30-60px drift)
  const stateFormMeta = useMemo(() => {
    const mapCenterX = 285;
    const mapCenterY = 335;
    const items = INDIA_MAP_GEOMETRY.regions.map((r) => {
      const dx = r.cx - mapCenterX;
      const dy = r.cy - mapCenterY;
      const dist = Math.hypot(dx, dy);
      return { name: r.name, dx, dy, dist };
    });
    const maxDist = Math.max(...items.map((it) => it.dist), 1);
    const sorted = [...items].sort((a, b) => a.dist - b.dist);
    const out = new Map<string, { delay: number; tx: number; ty: number }>();
    sorted.forEach((it, rank) => {
      const mag = 30 + (it.dist / maxDist) * 30;
      const ux = it.dist > 1 ? it.dx / it.dist : 0;
      const uy = it.dist > 1 ? it.dy / it.dist : 1;
      out.set(it.name, {
        delay: 0.8 + rank * 0.06,
        tx: Math.round(ux * mag * 10) / 10,
        ty: Math.round(uy * mag * 10) / 10,
      });
    });
    return out;
  }, []);

  // Filter records by broad field
  const filteredRecords = useMemo(() => {
    if (selectedField === "all") return records;
    return records.filter((r) => r.primary_field === selectedField);
  }, [records, selectedField]);

  // Aggregate real state totals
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

  // Aggregate real institution cities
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
        radius: clamp(2.1 + Math.sqrt(item.researchers) * 0.48, 2.1, 7.0),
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

    // Reduce smaller colliding city nodes slightly
    list.sort((a, b) => b.researchers - a.researchers);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const minGap = a.radius + b.radius + 1.2;
        if (dist < minGap) {
          b.radius = Math.max(1.9, Math.min(b.radius, dist - a.radius - 0.8));
        }
      }
    }

    list.sort((a, b) => a.researchers - b.researchers);
    const byName = new Map<string, CityNodeAggregate>();
    for (const node of list) byName.set(node.city, node);

    return { cityNodes: list, cityMap: byName };
  }, [filteredRecords]);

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

  const top5States = useMemo(() => {
    return Array.from(regionMap.values())
      .filter((r) => r.researchers > 0 && getRegionMetricValue(r) > 0)
      .sort((a, b) => getRegionMetricValue(b) - getRegionMetricValue(a))
      .slice(0, 5);
  }, [regionMap, getRegionMetricValue]);

  // Effective selected state list (single click OR Shift+click pair)
  const effectiveSelectedStates = useMemo(() => {
    if (compareStates.length > 0) return compareStates;
    return selectedMapRegion ? [selectedMapRegion] : [];
  }, [compareStates, selectedMapRegion]);

  // Fit camera smoothly (0.7s ease-in-out) to state or pair of states
  const fitCameraToStates = useCallback(
    (stateNames: string[]) => {
      if (stateNames.length === 0) {
        setAnimateCamera(!prefersReduced);
        setZoom(1);
        setPan({ x: 0, y: 0 });
        return;
      }

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;

      for (const name of stateNames) {
        const poly = regionPolyMap.get(name);
        if (!poly) continue;
        if (poly.minX < minX) minX = poly.minX;
        if (poly.minY < minY) minY = poly.minY;
        if (poly.maxX > maxX) maxX = poly.maxX;
        if (poly.maxY > maxY) maxY = poly.maxY;
      }

      if (!Number.isFinite(minX)) return;

      const padW = Math.max(44, maxX - minX + 46);
      const padH = Math.max(48, maxY - minY + 48);
      const targetZoom = clamp(
        Math.min(LOGICAL_W / padW, LOGICAL_H / padH) * 0.78,
        1.45,
        3.6
      );
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const targetPan = clampPan(
        { x: LOGICAL_W / 2 - targetZoom * cx, y: LOGICAL_H / 2 - targetZoom * cy },
        targetZoom
      );

      setAnimateCamera(!prefersReduced);
      setZoom(targetZoom);
      setPan(targetPan);
    },
    [regionPolyMap, prefersReduced]
  );

  const resetToIndia = useCallback(() => {
    setSelectedMapRegion(null);
    setCompareStates([]);
    setSelectedCityName(null);
    setHighlightedInstitutionId(null);
    setHoveredCityName(null);
    setHoveredCluster(null);
    setHoveredMapRegion(null);
    setTooltipPos(null);
    fitCameraToStates([]);
  }, [fitCameraToStates, setHoveredMapRegion, setSelectedMapRegion]);

  function openSingleState(regionName: string) {
    setSelectedCityName(null);
    setHighlightedInstitutionId(null);
    setCompareStates([]);
    setHoveredCluster(null);
    if (effectiveSelectedStates.length === 1 && effectiveSelectedStates[0] === regionName) {
      resetToIndia();
      return;
    }
    setSelectedMapRegion(regionName);
    fitCameraToStates([regionName]);
  }

  function handleStateClick(
    e: React.MouseEvent<SVGGElement> | React.MouseEvent<HTMLButtonElement>,
    regionName: string
  ) {
    e.stopPropagation();
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      return;
    }

    if (e.shiftKey && effectiveSelectedStates.length >= 1) {
      const primary = effectiveSelectedStates[0];
      if (primary === regionName) {
        setCompareStates([]);
        setSelectedMapRegion(primary);
        fitCameraToStates([primary]);
      } else {
        setSelectedCityName(null);
        setHighlightedInstitutionId(null);
        const pair = [primary, regionName];
        setCompareStates(pair);
        setSelectedMapRegion(primary);
        fitCameraToStates(pair);
      }
      return;
    }

    openSingleState(regionName);
  }

  function handleCityClick(e: React.MouseEvent<SVGGElement>, node: CityNodeAggregate) {
    e.stopPropagation();
    if (dragRef.current.moved) {
      dragRef.current.moved = false;
      return;
    }
    setHighlightedInstitutionId(null);
    setHoveredCluster(null);
    // Keep current open state zoomed if clicking a city inside an open state!
    if (
      effectiveSelectedStates.length > 0 &&
      node.stateName &&
      effectiveSelectedStates.includes(node.stateName)
    ) {
      setSelectedCityName((prev) => (prev === node.city ? null : node.city));
      return;
    }
    setCompareStates([]);
    if (node.stateName) {
      setSelectedMapRegion(node.stateName);
      fitCameraToStates([node.stateName]);
    }
    setSelectedCityName(node.city);
  }

  // Close search dropdown on outside click
  useEffect(() => {
    if (!searchOpen) return;
    const onDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [searchOpen]);

  // Escape exits Presentation mode or closes open state/city panel
  useEffect(() => {
    if (!presentationMode && effectiveSelectedStates.length === 0 && !selectedCityName) {
      return;
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (presentationMode) {
          setPresentationMode(false);
        } else {
          resetToIndia();
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [presentationMode, effectiveSelectedStates.length, selectedCityName, resetToIndia]);

  // Search index of states + institutions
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

  function handleSelectSearchHit(hit: SearchHit) {
    setSearchOpen(false);
    setSearchQuery("");
    setSelectedCityName(null);
    setCompareStates([]);
    if (hit.kind === "state") {
      setHighlightedInstitutionId(null);
      setSelectedMapRegion(hit.regionName);
      fitCameraToStates([hit.regionName]);
    } else {
      setHighlightedInstitutionId(hit.id);
      if (hit.regionName) {
        setSelectedMapRegion(hit.regionName);
        fitCameraToStates([hit.regionName]);
      } else {
        const node = cityMap.get(hit.city);
        if (node) setSelectedCityName(node.city);
      }
    }
  }

  // Manual zoom controls, Ctrl+wheel zoom (never hijacks normal page scroll), 2-finger touch zoom+pan
  const zoomAtPoint = useCallback(
    (nextZoom: number, focalX = LOGICAL_W / 2, focalY = LOGICAL_H / 2, smooth = false) => {
      const clampedZ = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
      setAnimateCamera(smooth && !prefersReduced);
      setZoom((prevZ) => {
        if (Math.abs(clampedZ - prevZ) < 0.001) return prevZ;
        setPan((prevPan) => {
          if (clampedZ <= 1.001) return { x: 0, y: 0 };
          const mapX = (focalX - prevPan.x) / prevZ;
          const mapY = (focalY - prevPan.y) / prevZ;
          return clampPan(
            { x: focalX - mapX * clampedZ, y: focalY - mapY * clampedZ },
            clampedZ
          );
        });
        return clampedZ;
      });
    },
    [prefersReduced]
  );

  function handleClusterClick(e: React.MouseEvent<SVGGElement>, cluster: CityCluster) {
    e.stopPropagation();
    setHoveredCluster(null);
    setTooltipPos(null);
    const nextZ = clamp(Math.max(zoom * 1.9, 2.1), MIN_ZOOM, MAX_ZOOM);
    zoomAtPoint(nextZ, cluster.x, cluster.y, true);
  }

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    // Only zoom when Ctrl or Meta key is held; ordinary wheel ALWAYS scrolls the page normally.
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const lx = ((e.clientX - rect.left) / rect.width) * LOGICAL_W;
      const ly = ((e.clientY - rect.top) / rect.height) * LOGICAL_H;
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      zoomAtPoint(zoom * factor, lx, ly, false);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        pinchStateRef.current = { dist: Math.hypot(dx, dy), midX, midY };
      }
    };

    // Single-finger touch scrolls the page normally; 2-finger pinch + drag zooms/moves the map.
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !pinchStateRef.current) return;
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;

      const prev = pinchStateRef.current;
      const ratio = dist / Math.max(prev.dist, 1);
      const dxPanPx = midX - prev.midX;
      const dyPanPx = midY - prev.midY;
      pinchStateRef.current = { dist, midX, midY };

      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const lx = ((midX - rect.left) / rect.width) * LOGICAL_W;
      const ly = ((midY - rect.top) / rect.height) * LOGICAL_H;

      const clampedZ = clamp(zoom * ratio, MIN_ZOOM, MAX_ZOOM);
      setAnimateCamera(false);
      setZoom(clampedZ);
      setPan((prevPan) => {
        if (clampedZ <= 1.001) return { x: 0, y: 0 };
        const mapX = (lx - prevPan.x) / zoom;
        const mapY = (ly - prevPan.y) / zoom;
        const dxLogical = (dxPanPx / rect.width) * LOGICAL_W;
        const dyLogical = (dyPanPx / rect.height) * LOGICAL_H;
        return clampPan(
          {
            x: lx - mapX * clampedZ + dxLogical,
            y: ly - mapY * clampedZ + dyLogical,
          },
          clampedZ
        );
      });
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStateRef.current = null;
      }
    };

    stage.addEventListener("wheel", onWheel, { passive: false });
    stage.addEventListener("touchstart", onTouchStart, { passive: true });
    stage.addEventListener("touchmove", onTouchMove, { passive: false });
    stage.addEventListener("touchend", onTouchEnd);
    return () => {
      stage.removeEventListener("wheel", onWheel);
      stage.removeEventListener("touchstart", onTouchStart);
      stage.removeEventListener("touchmove", onTouchMove);
      stage.removeEventListener("touchend", onTouchEnd);
    };
  }, [zoom, zoomAtPoint]);

  function updateTooltipFromPointer(clientX: number, clientY: number) {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const tipW = tooltipRef.current?.offsetWidth ?? (presentationMode ? 245 : 205);
    const tipH = tooltipRef.current?.offsetHeight ?? (presentationMode ? 132 : 114);
    const px = clientX - rect.left;
    const py = clientY - rect.top;

    // 12px cursor offset; flip sides cleanly when near right/bottom card boundaries
    const x =
      px + 12 + tipW > rect.width - 8
        ? Math.max(8, px - tipW - 12)
        : Math.max(8, px + 12);
    const y =
      py + 12 + tipH > rect.height - 8
        ? Math.max(8, py - tipH - 12)
        : Math.max(8, py + 12);

    setTooltipPos({ x, y });
  }

  function handleStagePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    // Let single-finger touch scroll the page without grabbing the map
    if (e.pointerType === "touch" || e.button !== 0 || zoom <= 1.01) {
      dragRef.current.moved = false;
      return;
    }
    dragRef.current = {
      active: true,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      moved: false,
    };
    setAnimateCamera(false);
    setIsDragging(true);
  }

  function handleStagePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (dragRef.current.active && stageRef.current) {
      const dxClient = e.clientX - dragRef.current.startClientX;
      const dyClient = e.clientY - dragRef.current.startClientY;
      if (Math.hypot(dxClient, dyClient) > 5) {
        dragRef.current.moved = true;
      }
      const rect = stageRef.current.getBoundingClientRect();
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
    if (hoveredCityName || hoveredCluster || hoveredMapRegion) {
      updateTooltipFromPointer(e.clientX, e.clientY);
    }
  }

  function handleStagePointerUp() {
    dragRef.current.active = false;
    setIsDragging(false);
  }

  function handleStagePointerLeave() {
    dragRef.current.active = false;
    setIsDragging(false);
    setHoveredCityName(null);
    setHoveredCluster(null);
    setHoveredMapRegion(null);
    setTooltipPos(null);
  }

  function handleStageDoubleClick(e: React.MouseEvent<HTMLDivElement>) {
    const target = e.target as Element | null;
    if (target?.closest("button")) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const lx = ((e.clientX - rect.left) / rect.width) * LOGICAL_W;
    const ly = ((e.clientY - rect.top) / rect.height) * LOGICAL_H;
    const nextZ = zoom >= MAX_ZOOM - 0.15 ? MIN_ZOOM : clamp(zoom * 1.65, MIN_ZOOM, MAX_ZOOM);
    zoomAtPoint(nextZ, lx, ly, true);
  }

  // Value-based 3D extrusion offsets (low tasteful max height: 0..13px)
  const stateElevMap = useMemo(() => {
    const elevs = new Map<string, number>();
    const hasOpen = effectiveSelectedStates.length > 0;
    if (!is3dView || hasOpen) return elevs;
    const stepHeights = [2, 4.5, 7, 10, 13];
    for (const reg of INDIA_MAP_GEOMETRY.regions) {
      const agg = regionMap.get(reg.name);
      if (!agg || agg.researchers === 0) {
        elevs.set(reg.name, 0);
        continue;
      }
      const cls = classifyValue(getRegionMetricValue(agg), steppedClasses);
      elevs.set(reg.name, cls ? stepHeights[Math.min(4, cls.index)] : 0);
    }
    return elevs;
  }, [is3dView, effectiveSelectedStates.length, regionMap, getRegionMetricValue, steppedClasses]);

  // Spatial city clustering + progressive zoom reveal + strict dot/label collision handling
  const {
    visibleCityNodes,
    visibleClusters,
    placedCityLabels,
    stateNumberLabels,
  } = useMemo(() => {
    const selectedSet = new Set(effectiveSelectedStates);
    const hasOpenState = selectedSet.size > 0;
    const invZ = 1 / zoom;
    const labelScale = presentationMode ? 1.3 : 1;

    // 1. Determine open-state stagger order
    const openStateCities = hasOpenState
      ? citiesDesc.filter((c) => c.stateName && selectedSet.has(c.stateName))
      : [];
    const staggerMap = new Map<string, number>();
    [...openStateCities]
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .forEach((c, i) => staggerMap.set(c.city, i));

    // 2. Partition cities into revealed individual nodes vs clustered smaller cities
    let shownCities: CityNodeAggregate[] = [];
    const clusters: CityCluster[] = [];

    if (hasOpenState || zoom >= 2.25) {
      shownCities = cityNodes;
    } else {
      const directCount = zoom >= 1.5 ? 36 : 8;
      const topAnchor = citiesDesc.slice(0, directCount);
      const topNames = new Set(topAnchor.map((c) => c.city));
      shownCities = cityNodes.filter((c) => topNames.has(c.city));

      const minorCities = citiesDesc.slice(directCount);
      const clusterRadius = 46 * invZ;

      const rawBuckets: Array<{
        cities: CityNodeAggregate[];
        sumX: number;
        sumY: number;
      }> = [];

      for (const mc of minorCities) {
        let bestIdx = -1;
        let bestDist = Infinity;
        for (let i = 0; i < rawBuckets.length; i++) {
          const b = rawBuckets[i];
          const cx = b.sumX / b.cities.length;
          const cy = b.sumY / b.cities.length;
          const d = Math.hypot(mc.x - cx, mc.y - cy);
          if (d <= clusterRadius && d < bestDist) {
            bestDist = d;
            bestIdx = i;
          }
        }
        if (bestIdx >= 0) {
          rawBuckets[bestIdx].cities.push(mc);
          rawBuckets[bestIdx].sumX += mc.x;
          rawBuckets[bestIdx].sumY += mc.y;
        } else {
          rawBuckets.push({ cities: [mc], sumX: mc.x, sumY: mc.y });
        }
      }

      // Merge singleton buckets into nearest multi-city cluster within 84px so default zoom stays clean
      const finalBuckets: Array<{ cities: CityNodeAggregate[] }> = [];
      const singles: CityNodeAggregate[] = [];
      for (const b of rawBuckets) {
        if (b.cities.length >= 2) {
          finalBuckets.push({ cities: [...b.cities] });
        } else {
          singles.push(b.cities[0]);
        }
      }

      for (const s of singles) {
        let nearestIdx = -1;
        let nearestD = 84 * invZ;
        for (let i = 0; i < finalBuckets.length; i++) {
          const fc = finalBuckets[i].cities;
          const cx = fc.reduce((a, c) => a + c.x, 0) / fc.length;
          const cy = fc.reduce((a, c) => a + c.y, 0) / fc.length;
          const d = Math.hypot(s.x - cx, s.y - cy);
          if (d < nearestD) {
            nearestD = d;
            nearestIdx = i;
          }
        }
        if (nearestIdx >= 0) {
          finalBuckets[nearestIdx].cities.push(s);
        } else if (zoom >= 1.35) {
          shownCities.push(s);
        } else {
          finalBuckets.push({ cities: [s] });
        }
      }

      finalBuckets.forEach((b, idx) => {
        if (b.cities.length === 1) {
          shownCities.push(b.cities[0]);
          return;
        }
        const sorted = [...b.cities].sort((a, b2) => b2.researchers - a.researchers);
        let cx = sorted.reduce((acc, c) => acc + c.x, 0) / sorted.length;
        let cy = sorted.reduce((acc, c) => acc + c.y, 0) / sorted.length;
        const totalRes = sorted.reduce((acc, c) => acc + c.researchers, 0);
        const totalCit = sorted.reduce((acc, c) => acc + c.citations, 0);
        const instSet = new Set<string>();
        for (const c of sorted) {
          for (const inst of c.institutions) instSet.add(inst.id);
        }
        // Slightly larger plain dot for merged nearby cities (never draw numbers inside circles)
        const rad = clamp(3.6 + Math.sqrt(totalRes) * 0.42, 3.8, 7.8);

        // Nudge merged dot gently if it would directly cover one of the anchor cities
        for (const ac of shownCities) {
          const dx = cx - ac.x;
          const dy = cy - ac.y;
          const dist = Math.hypot(dx, dy);
          const minSep = (ac.radius + rad + 2.5) * invZ;
          if (dist < minSep) {
            const ang = dist > 0.01 ? Math.atan2(dy, dx) : (idx % 4) * (Math.PI / 2);
            cx = ac.x + Math.cos(ang) * minSep;
            cy = ac.y + Math.sin(ang) * minSep;
          }
        }

        clusters.push({
          id: `cl-${idx}-${sorted[0].city}`,
          x: cx,
          y: cy,
          radius: rad,
          count: sorted.length,
          totalInstitutions: instSet.size,
          totalResearchers: totalRes,
          totalCitations: totalCit,
          stateName: sorted[0].stateName,
          cities: sorted,
        });
      });
    }

    // 3. Seed obstacle list with EVERY visible dot & cluster marker so no label touches any dot
    type Box = { x1: number; y1: number; x2: number; y2: number };
    const dotObstacles: Box[] = [];
    for (const c of shownCities) {
      const r = c.radius * invZ + 2.2 * invZ;
      dotObstacles.push({ x1: c.x - r, y1: c.y - r, x2: c.x + r, y2: c.y + r });
    }
    for (const cl of clusters) {
      const r = cl.radius * invZ + 2.4 * invZ;
      dotObstacles.push({ x1: cl.x - r, y1: cl.y - r, x2: cl.x + r, y2: cl.y + r });
    }

    const labelBoxes: Box[] = [];
    const overlapsAny = (x1: number, y1: number, x2: number, y2: number) =>
      dotObstacles.some((b) => !(x2 < b.x1 || x1 > b.x2 || y2 < b.y1 || y1 > b.y2)) ||
      labelBoxes.some((b) => !(x2 < b.x1 || x1 > b.x2 || y2 < b.y1 || y1 > b.y2));

    // 4. Multi-quadrant non-overlapping city label placement (8 largest at default zoom, expanding on zoom/open)
    const cityLabelMap = new Map<string, PlacedLabel>();
    if (!isMobile || hasOpenState) {
      const pool = hasOpenState
        ? openStateCities
        : [...shownCities].sort((a, b) => b.researchers - a.researchers);
      const quota = hasOpenState
        ? 28
        : zoom >= 2.1
          ? 34
          : zoom >= 1.4
            ? 18
            : 8;

      for (const node of pool) {
        if (cityLabelMap.size >= quota) break;
        const estW = (node.city.length * 5.6 + 6) * invZ * labelScale;
        const estH = 11.5 * invZ * labelScale;
        const rPad = (node.radius + 3.8) * invZ;

        const candidates: Array<{
          x: number;
          y: number;
          anchor: "start" | "end" | "middle";
          box: Box;
        }> = [
          {
            x: node.x + rPad,
            y: node.y,
            anchor: "start",
            box: {
              x1: node.x + rPad,
              y1: node.y - estH / 2,
              x2: node.x + rPad + estW,
              y2: node.y + estH / 2,
            },
          },
          {
            x: node.x - rPad,
            y: node.y,
            anchor: "end",
            box: {
              x1: node.x - rPad - estW,
              y1: node.y - estH / 2,
              x2: node.x - rPad,
              y2: node.y + estH / 2,
            },
          },
          {
            x: node.x,
            y: node.y - rPad - estH * 0.45,
            anchor: "middle",
            box: {
              x1: node.x - estW / 2,
              y1: node.y - rPad - estH,
              x2: node.x + estW / 2,
              y2: node.y - rPad,
            },
          },
          {
            x: node.x,
            y: node.y + rPad + estH * 0.45,
            anchor: "middle",
            box: {
              x1: node.x - estW / 2,
              y1: node.y + rPad,
              x2: node.x + estW / 2,
              y2: node.y + rPad + estH,
            },
          },
          {
            x: node.x + rPad * 0.85,
            y: node.y - estH * 0.95,
            anchor: "start",
            box: {
              x1: node.x + rPad * 0.85,
              y1: node.y - estH * 1.45,
              x2: node.x + rPad * 0.85 + estW,
              y2: node.y - estH * 0.45,
            },
          },
          {
            x: node.x + rPad * 0.85,
            y: node.y + estH * 0.95,
            anchor: "start",
            box: {
              x1: node.x + rPad * 0.85,
              y1: node.y + estH * 0.45,
              x2: node.x + rPad * 0.85 + estW,
              y2: node.y + estH * 1.45,
            },
          },
          {
            x: node.x - rPad * 0.85,
            y: node.y - estH * 0.95,
            anchor: "end",
            box: {
              x1: node.x - rPad * 0.85 - estW,
              y1: node.y - estH * 1.45,
              x2: node.x - rPad * 0.85,
              y2: node.y - estH * 0.45,
            },
          },
          {
            x: node.x - rPad * 0.85,
            y: node.y + estH * 0.95,
            anchor: "end",
            box: {
              x1: node.x - rPad * 0.85 - estW,
              y1: node.y + estH * 0.45,
              x2: node.x - rPad * 0.85,
              y2: node.y + estH * 1.45,
            },
          },
        ];

        for (const cand of candidates) {
          if (
            cand.box.x1 >= 4 &&
            cand.box.x2 <= LOGICAL_W - 4 &&
            cand.box.y1 >= 4 &&
            cand.box.y2 <= LOGICAL_H - 4 &&
            !overlapsAny(cand.box.x1, cand.box.y1, cand.box.x2, cand.box.y2)
          ) {
            labelBoxes.push(cand.box);
            cityLabelMap.set(node.city, {
              city: node.city,
              x: cand.x,
              y: cand.y,
              anchor: cand.anchor,
            });
            break;
          }
        }
      }
    }

    // 5. State researcher counts — shown ONLY when Show values is ON (default OFF; ON in Presentation mode)
    const stateNumList: Array<{
      name: string;
      x: number;
      y: number;
      val: number;
      useWhiteText: boolean;
    }> = [];

    if (effectiveShowValues && !isMobile && !hasOpenState) {
      const regionsBySize = [...INDIA_MAP_GEOMETRY.regions].sort((a, b) => {
        const ra = regionMap.get(a.name)?.researchers ?? 0;
        const rb = regionMap.get(b.name)?.researchers ?? 0;
        return rb - ra;
      });

      for (const reg of regionsBySize) {
        const agg = regionMap.get(reg.name);
        if (!agg || agg.researchers === 0) continue;
        const poly = regionPolyMap.get(reg.name);
        if (!poly) continue;

        const resVal = agg.researchers;
        const metricVal = getRegionMetricValue(agg);
        const cls = classifyValue(metricVal, steppedClasses);
        const clsIdx = cls ? cls.index : 0;
        // WCAG >= 4.5:1: white text strictly on dark fills (Light: steps 3-4, Night: steps 0-2); dark ink on light/cyan fills
        const useWhiteText = nightMode ? clsIdx <= 2 : clsIdx >= 3;
        const elev = stateElevMap.get(reg.name) ?? 0;

        const labelStr = formatNumber(resVal);
        const boxW = (labelStr.length * 6.5 + 8) * invZ * labelScale;
        const boxH = 13 * invZ * labelScale;

        const offsets: Array<[number, number]> = [
          [0, 0],
          [0, -11 * invZ],
          [0, 11 * invZ],
          [-12 * invZ, 0],
          [12 * invZ, 0],
          [-10 * invZ, -10 * invZ],
          [10 * invZ, 10 * invZ],
        ];

        for (const [ox, oy] of offsets) {
          const cx = reg.cx + ox;
          const cy = reg.cy + oy;
          if (!isBoxInsideRegion(cx, cy, boxW, boxH, poly)) continue;
          const box: Box = {
            x1: cx - boxW / 2,
            y1: cy - elev - boxH / 2,
            x2: cx + boxW / 2,
            y2: cy - elev + boxH / 2,
          };
          if (!overlapsAny(box.x1, box.y1, box.x2, box.y2)) {
            labelBoxes.push(box);
            stateNumList.push({
              name: reg.name,
              x: cx,
              y: cy - elev,
              val: resVal,
              useWhiteText,
            });
            break;
          }
        }
      }
    }

    const enriched = shownCities.map((n) => ({
      ...n,
      staggerIdx: staggerMap.get(n.city) ?? -1,
    }));

    return {
      visibleCityNodes: enriched,
      visibleClusters: clusters,
      placedCityLabels: cityLabelMap,
      stateNumberLabels: stateNumList,
    };
  }, [
    citiesDesc,
    cityNodes,
    effectiveSelectedStates,
    zoom,
    isMobile,
    presentationMode,
    effectiveShowValues,
    regionMap,
    regionPolyMap,
    getRegionMetricValue,
    steppedClasses,
    nightMode,
    stateElevMap,
  ]);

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
  const selectedStateSet = new Set(effectiveSelectedStates);
  const hasOpenState = selectedStateSet.size > 0;
  const activePalette = nightMode ? NIGHT_STEPS : LIGHT_STEPS;
  const invZ = 1 / zoom;

  const metricSummaryLabel =
    metric === "researchers"
      ? "researchers"
      : metric === "institutions"
        ? "institutions"
        : "citations";

  const isFormingLocked = loadPhase !== "settled";
  const stageAnimClass =
    loadPhase === "idle"
      ? "lmap-idle"
      : loadPhase === "go"
        ? "lmap-forming"
        : "lmap-settled";

  const txPct = (pan.x / LOGICAL_W) * 100;
  const tyPct = (pan.y / LOGICAL_H) * 100;

  const labelScale = presentationMode ? 1.3 : 1;

  return (
    <section
      ref={cardRef}
      aria-label="Research Map of India (interactive enhancement of State & Union Territory Breakdown table)"
      className={`space-y-5 transition-colors duration-300 ${
        presentationMode
          ? "fixed inset-0 z-50 overflow-y-auto rounded-none p-5 sm:p-8"
          : "p-6 rounded-[18px]"
      } ${
        nightMode
          ? "lmap-night text-white border border-white/15"
          : presentationMode
            ? "bg-[var(--white)] text-[var(--text)]"
            : "irei-card text-[var(--text)]"
      } ${stageAnimClass} ${isOffscreen ? "lmap-paused" : ""}`}
      style={
        nightMode
          ? {
              background:
                "linear-gradient(155deg, #041528 0%, #072242 52%, var(--blue-darker) 100%)",
              boxShadow:
                "inset 0 0 0 1px rgba(220, 235, 250, 0.14), var(--shadow-md)",
            }
          : undefined
      }
    >
      {/* Header & Controls */}
      <div
        className={`flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b pb-4 ${
          nightMode ? "border-white/15" : "border-[var(--border)]"
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 min-w-0">
          <div className="min-w-0">
            <h2
              className={`${
                presentationMode ? "text-xl" : "text-base"
              } font-semibold ${
                nightMode ? "text-white" : "text-[var(--text)]"
              }`}
            >
              Research Map of India
            </h2>
            <p
              className={`${
                presentationMode ? "text-sm" : "text-xs"
              } ${
                nightMode ? "text-[#cfe6fc]/80" : "text-[var(--text2)]"
              }`}
            >
              {presentationMode
                ? "Presentation view · Press Esc or click Back to return"
                : "Click a state to zoom & open its cities · Shift+click a second state to compare"}
            </p>
          </div>
          {!presentationMode && (
            <div className="flex flex-wrap items-center gap-1.5 xl:hidden">
              <button
                type="button"
                onClick={toggleShowValues}
                aria-pressed={showValues}
                title="Show state researcher counts"
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  showValues
                    ? nightMode
                      ? "border-[#58c2f8]/55 bg-[#0b2a4f] text-[#8fd8ff]"
                      : "border-[var(--blue)] bg-[var(--blue-xl)] text-[var(--blue)]"
                    : nightMode
                      ? "border-white/20 bg-white/10 text-[#dcebfa]"
                      : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text2)]"
                }`}
              >
                <Hash className="h-3 w-3" />
                Values
              </button>
              <button
                type="button"
                onClick={() => setIs3dView((v) => !v)}
                aria-pressed={is3dView}
                title="Toggle 3D view"
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  is3dView
                    ? nightMode
                      ? "border-[#58c2f8]/55 bg-[#0b2a4f] text-[#8fd8ff]"
                      : "border-[var(--blue)] bg-[var(--blue-xl)] text-[var(--blue)]"
                    : nightMode
                      ? "border-white/20 bg-white/10 text-[#dcebfa]"
                      : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text2)]"
                }`}
              >
                <Box className="h-3 w-3" />
                3D
              </button>
              <button
                type="button"
                onClick={toggleNightMode}
                aria-pressed={nightMode}
                title="Toggle Night view"
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  nightMode
                    ? "border-[#58c2f8]/50 bg-[#0b2a4f] text-[#8fd8ff]"
                    : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text2)]"
                }`}
              >
                {nightMode ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
                Night
              </button>
              <button
                type="button"
                onClick={enterPresentationMode}
                aria-pressed={presentationMode}
                title="Enter Presentation mode"
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  nightMode
                    ? "border-white/25 bg-white/10 text-white"
                    : "irei-btn-ghost"
                }`}
              >
                <Maximize2 className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={playLoadSequence}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  nightMode
                    ? "border-white/25 bg-white/10 text-white"
                    : "irei-btn-ghost"
                }`}
                title="Replay map animation"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          {/* Metric Toggle Pills (kept visible in Presentation mode) */}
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
                    className={`rounded-full font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      presentationMode ? "px-4 py-2 text-sm" : "px-3.5 py-1.5 text-xs"
                    } ${
                      isOn
                        ? "bg-[var(--blue)] text-white font-semibold"
                        : nightMode
                          ? "border border-white/20 bg-white/10 text-[#dcebfa] hover:border-[#58c2f8]"
                          : "border border-[var(--border-strong)] bg-[var(--white)] text-[var(--text2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                    }`}
                  >
                    {METRIC_LABELS[m]}
                  </button>
                );
              }
            )}
          </div>

          {presentationMode ? (
            <button
              type="button"
              onClick={() => setPresentationMode(false)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium cursor-pointer shrink-0 transition-colors ${
                nightMode
                  ? "border-white/25 bg-white/10 text-white hover:bg-white/20"
                  : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
              }`}
              title="Exit Presentation mode (Esc)"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
          ) : (
            <>
              {/* Field Filter Dropdown */}
              <label className="sr-only" htmlFor="landscape-map-field-filter">
                Filter map by research field
              </label>
              <select
                id="landscape-map-field-filter"
                value={selectedField}
                onChange={(e) => setSelectedField(e.target.value)}
                className={`rounded-xl border px-3 py-1.5 text-xs focus:outline-none max-w-[185px] ${
                  nightMode
                    ? "border-white/20 bg-[#051a34] text-white focus:border-[#58c2f8]"
                    : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text)] focus:border-[var(--blue)]"
                }`}
              >
                <option value="all">All fields ({fields.length})</option>
                {fields.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>

              {/* Search box */}
              <div ref={searchBoxRef} className="relative">
                <Search
                  className={`pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 ${
                    nightMode ? "text-[#cfe6fc]/70" : "text-[var(--text3)]"
                  }`}
                />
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
                  className={`w-[190px] rounded-xl border pl-8 pr-7 py-1.5 text-xs focus:outline-none ${
                    nightMode
                      ? "border-white/20 bg-[#051a34] text-white placeholder:text-[#cfe6fc]/55 focus:border-[#58c2f8]"
                      : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text)] placeholder:text-[var(--text3)] focus:border-[var(--blue)]"
                  }`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSearchOpen(false);
                    }}
                    aria-label="Clear map search"
                    className={`absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer ${
                      nightMode
                        ? "text-[#cfe6fc]/70 hover:text-white"
                        : "text-[var(--text3)] hover:text-[var(--text)]"
                    }`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
                {searchOpen && searchHits.length > 0 && (
                  <div
                    className={`absolute right-0 mt-1.5 z-30 w-72 max-h-64 overflow-y-auto rounded-xl border shadow-lg divide-y ${
                      nightMode
                        ? "border-white/20 bg-[#061d3a] divide-white/10"
                        : "border-[var(--border-strong)] bg-[var(--white)] divide-[var(--border)]"
                    }`}
                  >
                    {searchHits.map((hit) =>
                      hit.kind === "state" ? (
                        <button
                          key={`st-${hit.regionName}`}
                          type="button"
                          onClick={() => handleSelectSearchHit(hit)}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer ${
                            nightMode ? "hover:bg-white/10" : "hover:bg-[var(--blue-xl)]"
                          }`}
                        >
                          <span
                            className={`text-xs font-medium truncate ${
                              nightMode ? "text-white" : "text-[var(--text)]"
                            }`}
                          >
                            {hit.regionName}
                          </span>
                          <span
                            className={`font-mono text-[10px] shrink-0 ${
                              nightMode ? "text-[#58c2f8]" : "text-[var(--blue)]"
                            }`}
                          >
                            State · {hit.researchers}
                          </span>
                        </button>
                      ) : (
                        <button
                          key={`in-${hit.id}`}
                          type="button"
                          onClick={() => handleSelectSearchHit(hit)}
                          className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 cursor-pointer ${
                            nightMode ? "hover:bg-white/10" : "hover:bg-[var(--blue-xl)]"
                          }`}
                        >
                          <span className="min-w-0">
                            <span
                              className={`block text-xs font-medium truncate ${
                                nightMode ? "text-white" : "text-[var(--text)]"
                              }`}
                            >
                              {hit.name}
                            </span>
                            <span
                              className={`block text-[10px] truncate ${
                                nightMode ? "text-[#cfe6fc]/70" : "text-[var(--text2)]"
                              }`}
                            >
                              {hit.city}
                              {hit.regionName ? `, ${hit.regionName}` : ""}
                            </span>
                          </span>
                          <span
                            className={`font-mono text-[10px] shrink-0 ${
                              nightMode ? "text-[#cfe6fc]" : "text-[var(--text2)]"
                            }`}
                          >
                            {hit.researchers} res.
                          </span>
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>

              {/* Desktop Show values + 3D view + Night View + Presentation + Replay */}
              <button
                type="button"
                onClick={toggleShowValues}
                aria-pressed={showValues}
                title="Show state researcher counts"
                className={`hidden xl:inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium cursor-pointer shrink-0 transition-colors ${
                  showValues
                    ? nightMode
                      ? "border-[#58c2f8]/55 bg-[#0b2a4f] text-[#8fd8ff]"
                      : "border-[var(--blue)] bg-[var(--blue-xl)] text-[var(--blue)]"
                    : nightMode
                      ? "border-white/20 bg-white/10 text-[#dcebfa] hover:border-[#58c2f8]"
                      : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                }`}
              >
                <Hash className="h-3 w-3" />
                Show values
              </button>

              <button
                type="button"
                onClick={() => setIs3dView((v) => !v)}
                aria-pressed={is3dView}
                title="Toggle 3D extruded relief"
                className={`hidden xl:inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium cursor-pointer shrink-0 transition-colors ${
                  is3dView
                    ? nightMode
                      ? "border-[#58c2f8]/55 bg-[#0b2a4f] text-[#8fd8ff]"
                      : "border-[var(--blue)] bg-[var(--blue-xl)] text-[var(--blue)]"
                    : nightMode
                      ? "border-white/20 bg-white/10 text-[#dcebfa] hover:border-[#58c2f8]"
                      : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                }`}
              >
                <Box className="h-3 w-3" />
                3D view
              </button>

              <button
                type="button"
                onClick={toggleNightMode}
                aria-pressed={nightMode}
                title="Toggle Night view"
                className={`hidden xl:inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium cursor-pointer shrink-0 transition-colors ${
                  nightMode
                    ? "border-[#58c2f8]/55 bg-[#0b2a4f] text-[#8fd8ff]"
                    : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                }`}
              >
                {nightMode ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
                Night view
              </button>

              <button
                type="button"
                onClick={enterPresentationMode}
                aria-pressed={presentationMode}
                title="Enter Presentation mode"
                className={`hidden xl:inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium cursor-pointer shrink-0 transition-colors ${
                  nightMode
                    ? "border-white/20 bg-white/10 text-[#dcebfa] hover:border-[#58c2f8]"
                    : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                }`}
              >
                <Maximize2 className="h-3 w-3" />
                Presentation
              </button>

              <button
                type="button"
                onClick={playLoadSequence}
                className={`hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium cursor-pointer shrink-0 ${
                  nightMode
                    ? "rounded-full border border-white/20 bg-white/10 text-white hover:bg-white/20"
                    : "irei-btn-ghost"
                }`}
                title="Replay load animation"
              >
                <RotateCcw className="h-3 w-3" />
                Replay
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div
          className={`${
            panelOpen ? "lg:col-span-7" : "lg:col-span-12"
          } space-y-5 min-w-0`}
        >
          {/* Interactive Map Stage */}
          <div
            ref={stageRef}
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={handleStagePointerUp}
            onPointerLeave={handleStagePointerLeave}
            onDoubleClick={handleStageDoubleClick}
            onClick={(e) => {
              // Click empty sea background -> reset back to India view
              if (dragRef.current.moved) {
                dragRef.current.moved = false;
                return;
              }
              if (
                e.target === e.currentTarget ||
                (e.target instanceof Element &&
                  e.target.getAttribute("data-empty-bg") === "1")
              ) {
                if (hasOpenState || selectedCityName || zoom > 1.05) {
                  resetToIndia();
                }
              }
            }}
            className={`lmap-perspective relative flex justify-center items-center rounded-2xl border p-3 sm:p-5 overflow-hidden select-none ${
              nightMode
                ? "border-white/15 bg-[#031122]"
                : "border-[var(--border)] bg-[var(--blue-xl)]"
            } ${
              zoom > 1.01
                ? isDragging
                  ? "cursor-grabbing"
                  : "cursor-grab"
                : ""
            }`}
            style={{ touchAction: "pan-y" }}
          >
            {/* Optional Night View faint perspective grid backdrop */}
            {nightMode && (
              <svg
                aria-hidden="true"
                data-empty-bg="1"
                viewBox="0 0 600 660"
                className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
                preserveAspectRatio="none"
              >
                <defs>
                  <pattern
                    id="lmap-night-grid"
                    width="30"
                    height="30"
                    patternUnits="userSpaceOnUse"
                  >
                    <path
                      d="M 30 0 L 0 0 0 30"
                      fill="none"
                      stroke="rgba(110, 184, 244, 0.35)"
                      strokeWidth="0.7"
                    />
                  </pattern>
                </defs>
                <rect width="600" height="660" fill="url(#lmap-night-grid)" />
              </svg>
            )}

            {/* Top-left Skip animation button (during 4.5s forming) OR "Back to India" button */}
            {isFormingLocked ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  skipLoadSequence();
                }}
                data-testid="map-skip-btn"
                className={`absolute top-3 left-3 z-20 inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-medium shadow-sm cursor-pointer transition-colors ${
                  nightMode
                    ? "border-[#58c2f8]/45 bg-[#051a34]/95 text-[#cfe6fc] hover:text-white"
                    : "border-[var(--border-strong)] bg-[var(--white)]/95 text-[var(--text2)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                }`}
              >
                Skip
              </button>
            ) : (
              (hasOpenState || selectedCityName || zoom > 1.05) && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    resetToIndia();
                  }}
                  className={`absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium shadow-sm cursor-pointer transition-colors ${
                    nightMode
                      ? "border-[#58c2f8]/50 bg-[#051a34]/95 text-white hover:bg-[#0b2a4f]"
                      : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text)] hover:border-[var(--blue)] hover:text-[var(--blue)]"
                  }`}
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to India
                </button>
              )
            )}

            {/* Top-right Zoom Controls (+, -, Reset) */}
            <div
              onClick={(e) => e.stopPropagation()}
              className={`absolute top-3 right-3 z-20 flex flex-col gap-1 rounded-xl border p-1 shadow-sm ${
                nightMode
                  ? "border-white/20 bg-[#051a34]/95"
                  : "border-[var(--border-strong)] bg-[var(--white)]"
              }`}
              role="group"
              aria-label="Map zoom controls"
            >
              <button
                type="button"
                onClick={() => zoomAtPoint(zoom * 1.35, LOGICAL_W / 2, LOGICAL_H / 2, true)}
                disabled={zoom >= MAX_ZOOM - 0.01}
                aria-label="Zoom in"
                title="Zoom in"
                className={`flex h-7 w-7 items-center justify-center rounded-lg disabled:opacity-40 cursor-pointer ${
                  nightMode
                    ? "text-white hover:bg-white/10"
                    : "text-[var(--text)] hover:bg-[var(--blue-xl)] hover:text-[var(--blue)]"
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => zoomAtPoint(zoom / 1.35, LOGICAL_W / 2, LOGICAL_H / 2, true)}
                disabled={zoom <= MIN_ZOOM + 0.01}
                aria-label="Zoom out"
                title="Zoom out"
                className={`flex h-7 w-7 items-center justify-center rounded-lg disabled:opacity-40 cursor-pointer ${
                  nightMode
                    ? "text-white hover:bg-white/10"
                    : "text-[var(--text)] hover:bg-[var(--blue-xl)] hover:text-[var(--blue)]"
                }`}
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={resetToIndia}
                disabled={!hasOpenState && !selectedCityName && zoom <= 1.01}
                aria-label="Reset map zoom"
                title="Reset view"
                className={`flex h-7 w-7 items-center justify-center rounded-lg font-mono text-[10px] font-semibold disabled:opacity-40 cursor-pointer ${
                  nightMode
                    ? "text-[#cfe6fc] hover:bg-white/10"
                    : "text-[var(--text2)] hover:bg-[var(--blue-xl)] hover:text-[var(--blue)]"
                }`}
              >
                1×
              </button>
            </div>

            {/* Bottom-left subtle zoom hint (never hijacks scroll) */}
            <div
              data-testid="map-zoom-hint"
              className={`pointer-events-none absolute bottom-3 left-3 z-20 rounded-full border px-2.5 py-1 font-mono ${
                presentationMode ? "text-xs" : "text-[10px]"
              } ${
                nightMode
                  ? "border-white/15 bg-[#051a34]/80 text-[#cfe6fc]/80"
                  : "border-[var(--border)] bg-[var(--white)]/85 text-[var(--text2)]"
              }`}
            >
              <span className="hidden sm:inline">Ctrl + scroll to zoom · Double-click</span>
              <span className="sm:hidden">Pinch / 2 fingers to move map</span>
            </div>

            {/* Soft elliptical ground shadow under the map */}
            <div
              aria-hidden="true"
              className="lmap-ground-shadow pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 w-[56%] h-9 rounded-full"
              style={{
                opacity: !hasOpenState && zoom <= 1.05 ? 0.9 : 0.35,
              }}
            />

            {/* 3D Tilt Wrapper (gentle 11deg depth tilt in overview, flattens smoothly when state open) */}
            <div
              data-empty-bg="1"
              className={`lmap-tilt-layer w-full ${
                presentationMode ? "max-w-[740px]" : "max-w-[560px]"
              } aspect-[600/660] overflow-hidden ${
                !hasOpenState && !selectedCityName && zoom <= 1.05
                  ? "lmap-tilted"
                  : ""
              }`}
            >
              {/* GPU Transform Viewport for Zoom & Pan (avoids redrawing states per frame) */}
              <div
                data-empty-bg="1"
                className={`lmap-viewport w-full h-full ${
                  animateCamera ? "lmap-animate-camera" : ""
                }`}
                style={{
                  transform: `translate3d(${txPct.toFixed(3)}%, ${tyPct.toFixed(
                    3
                  )}%, 0) scale(${zoom.toFixed(4)})`,
                }}
              >
                <svg
                  key={`svg-${replayKey}`}
                  viewBox={INDIA_MAP_GEOMETRY.viewBox}
                  role="img"
                  aria-label={`Interactive choropleth map of India showing ${METRIC_LABELS[metric]} across Indian states and cities`}
                  className={`w-full h-full block ${
                    isFormingLocked ? "pointer-events-none" : ""
                  }`}
                >
                  <defs>
                    <pattern
                      id="lmap-no-data-hatch"
                      width="7"
                      height="7"
                      patternTransform="rotate(45 0 0)"
                      patternUnits="userSpaceOnUse"
                    >
                      <rect
                        width="7"
                        height="7"
                        fill={nightMode ? "rgba(18, 38, 64, 0.55)" : MAP_NEUTRAL_GREY}
                      />
                      <line
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="7"
                        stroke={nightMode ? "rgba(140, 175, 214, 0.22)" : "#8b9099"}
                        strokeOpacity={nightMode ? 1 : 0.28}
                        strokeWidth="1.2"
                      />
                    </pattern>
                  </defs>

                  {/* Clickable transparent background catch-all (clears hover tooltip immediately) */}
                  <rect
                    data-empty-bg="1"
                    x={0}
                    y={0}
                    width={LOGICAL_W}
                    height={LOGICAL_H}
                    fill="transparent"
                    onPointerEnter={() => {
                      setHoveredCityName(null);
                      setHoveredCluster(null);
                      setHoveredMapRegion(null);
                      setTooltipPos(null);
                    }}
                    onPointerMove={() => {
                      if (hoveredCityName || hoveredCluster || hoveredMapRegion) {
                        setHoveredCityName(null);
                        setHoveredCluster(null);
                        setHoveredMapRegion(null);
                        setTooltipPos(null);
                      }
                    }}
                  />

                  {/* Subtle Extruded Thickness Underlayer (darker offset slab below India) */}
                  {!hasOpenState && (
                    <g
                      aria-hidden="true"
                      className="pointer-events-none lmap-form-underlayer"
                      transform="translate(0, 4.5)"
                    >
                      {INDIA_MAP_GEOMETRY.regions.map((region) => (
                        <path
                          key={`ext-${region.code}`}
                          d={region.d}
                          fill={
                            nightMode
                              ? "rgba(2, 11, 24, 0.85)"
                              : "rgba(0, 58, 110, 0.22)"
                          }
                          stroke="none"
                        />
                      ))}
                    </g>
                  )}

                  {/* Subtle Outer India Silhouette (--blue-darker low opacity; draws 0..1.0s on load) */}
                  <g className="pointer-events-none">
                    {INDIA_MAP_GEOMETRY.regions.map((region) => (
                      <path
                        key={`sil-${region.code}`}
                        d={region.d}
                        pathLength={1}
                        fill="none"
                        className="lmap-form-outline"
                        stroke={
                          nightMode
                            ? "rgba(88, 194, 248, 0.35)"
                            : "rgba(0, 58, 110, 0.28)"
                        }
                        strokeWidth={2.5 * invZ}
                        strokeLinejoin="round"
                      />
                    ))}
                  </g>

                  {/* Optional 3D Extruded Side Walls per State (when 3D view toggle ON) */}
                  {is3dView && !hasOpenState && (
                    <g aria-hidden="true" className="pointer-events-none">
                      {INDIA_MAP_GEOMETRY.regions.map((region) => {
                        const elev = stateElevMap.get(region.name) ?? 0;
                        if (elev <= 0) return null;
                        return (
                          <path
                            key={`wall-${region.code}`}
                            d={region.d}
                            fill={
                              nightMode
                                ? "rgba(6, 36, 70, 0.92)"
                                : "rgba(0, 46, 90, 0.38)"
                            }
                            stroke="none"
                          />
                        );
                      })}
                    </g>
                  )}

                  {/* Filled State Polygons (non-selected drawn first, selected lifted last) */}
                  {[false, true].map((drawSelectedPass) =>
                    INDIA_MAP_GEOMETRY.regions.map((region) => {
                      const isSel = selectedStateSet.has(region.name);
                      if (isSel !== drawSelectedPass) return null;

                      const agg = regionMap.get(region.name);
                      const resCount = agg?.researchers ?? 0;
                      const metricVal = getRegionMetricValue(agg);
                      const cls =
                        resCount > 0 ? classifyValue(metricVal, steppedClasses) : null;
                      const fillColor = cls
                        ? activePalette[Math.min(4, cls.index)]
                        : "url(#lmap-no-data-hatch)";

                      const isHov =
                        !isFormingLocked &&
                        hoveredMapRegion === region.name &&
                        !hoveredCityName &&
                        !hoveredCluster;
                      const fadedOut = hasOpenState && !isSel;
                      const stateElev = stateElevMap.get(region.name) ?? 0;
                      const formMeta = stateFormMeta.get(region.name) ?? {
                        delay: 0.8,
                        tx: 0,
                        ty: 30,
                      };

                      const ariaDesc =
                        resCount === 0
                          ? `${region.name}: No indexed researchers`
                          : `${region.name}: ${formatNumber(agg?.researchers ?? 0)} researchers, ${formatNumber(
                              agg?.institutions ?? 0
                            )} institutions, ${formatNumber(agg?.citations ?? 0)} citations`;

                      return (
                        <g
                          key={region.name}
                          tabIndex={isFormingLocked ? -1 : 0}
                          role="button"
                          aria-label={ariaDesc}
                          aria-pressed={isSel}
                          onPointerEnter={(e) => {
                            if (isFormingLocked) return;
                            setHoveredCityName(null);
                            setHoveredCluster(null);
                            setHoveredMapRegion(region.name);
                            updateTooltipFromPointer(e.clientX, e.clientY);
                          }}
                          onPointerMove={(e) => {
                            if (isFormingLocked) return;
                            if (hoveredMapRegion !== region.name || hoveredCityName || hoveredCluster) {
                              setHoveredCityName(null);
                              setHoveredCluster(null);
                              setHoveredMapRegion(region.name);
                            }
                            updateTooltipFromPointer(e.clientX, e.clientY);
                          }}
                          onPointerLeave={() => {
                            setHoveredMapRegion((prev) =>
                              prev === region.name ? null : prev
                            );
                          }}
                          onFocus={() => {
                            if (!isFormingLocked) setHoveredMapRegion(region.name);
                          }}
                          onBlur={() =>
                            setHoveredMapRegion((prev) =>
                              prev === region.name ? null : prev
                            )
                          }
                          onClick={(e) => {
                            if (!isFormingLocked) handleStateClick(e, region.name);
                          }}
                          onKeyDown={(e) => {
                            if (isFormingLocked) return;
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              openSingleState(region.name);
                            } else if (e.key === "Escape") {
                              if (presentationMode) {
                                setPresentationMode(false);
                              } else if (hasOpenState) {
                                e.preventDefault();
                                resetToIndia();
                              }
                            }
                          }}
                          className={`lmap-state-group ${isHov ? "is-hovered" : ""} ${
                            isSel ? "is-selected" : ""
                          }`}
                          style={
                            {
                              "--state-elev": `${-stateElev}px`,
                              "--form-delay": `${formMeta.delay.toFixed(3)}s`,
                              "--form-tx": `${formMeta.tx}px`,
                              "--form-ty": `${formMeta.ty}px`,
                              opacity: fadedOut ? 0.2 : 1,
                            } as React.CSSProperties
                          }
                        >
                          <path
                            d={region.d}
                            strokeLinejoin="round"
                            className="lmap-state-fill"
                            style={
                              {
                                fill: fillColor,
                                stroke: isSel
                                  ? "#c25410"
                                  : isHov
                                    ? nightMode
                                      ? "#58c2f8"
                                      : "#1a84e8"
                                    : nightMode
                                      ? "rgba(140, 205, 255, 0.56)"
                                      : "#ffffff",
                                strokeWidth: isSel
                                  ? 2.4 * invZ
                                  : isHov
                                    ? 2.0 * invZ
                                    : 1.0 * invZ,
                              } as React.CSSProperties
                            }
                          />
                        </g>
                      );
                    })
                  )}

                  {/* State Researcher Counts (only when Show values is ON; >= 4.5:1 contrast inside clear state space) */}
                  {effectiveShowValues && !isMobile && !hasOpenState && (
                    <g className="lmap-state-label">
                      {stateNumberLabels.map((lbl) => (
                        <g key={`lbl-${lbl.name}`} className="pointer-events-none">
                          <text
                            x={lbl.x}
                            y={lbl.y}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontSize={10 * labelScale * invZ}
                            fontWeight={600}
                            fontFamily="var(--font-mono)"
                            fill={lbl.useWhiteText ? "#ffffff" : "#0b1524"}
                            stroke={
                              lbl.useWhiteText
                                ? nightMode
                                  ? "rgba(4, 21, 40, 0.94)"
                                  : "rgba(0, 58, 110, 0.9)"
                                : nightMode
                                  ? "rgba(210, 240, 255, 0.92)"
                                  : "rgba(255, 255, 255, 0.95)"
                            }
                            strokeWidth={2.2 * invZ}
                            paintOrder="stroke"
                          >
                            {formatNumber(lbl.val)}
                          </text>
                        </g>
                      ))}
                    </g>
                  )}

                  {/* Merged Nearby-City Dots (plain --blue-darker with 1.5px white ring; size-only distinction) */}
                  {!hasOpenState && visibleClusters.length > 0 && (
                    <g>
                      {visibleClusters.map((cl, idx) => {
                        const elev = (cl.stateName ? stateElevMap.get(cl.stateName) : 0) ?? 0;
                        const r = cl.radius * invZ;
                        const dotDelay = 3.8 + (idx % 12) * 0.025;
                        return (
                          <g
                            key={cl.id}
                            transform={`translate(${cl.x}, ${cl.y - elev})`}
                          >
                            <g
                              role="button"
                              tabIndex={isFormingLocked ? -1 : 0}
                              aria-label={`${cl.totalInstitutions} institutions in ${cl.count} cities (${cl.cities
                                .slice(0, 3)
                                .map((c) => c.city)
                                .join(", ")}). Click to zoom and split.`}
                              className="lmap-cluster-group"
                              style={
                                {
                                  "--dot-delay": `${dotDelay.toFixed(3)}s`,
                                } as React.CSSProperties
                              }
                              onPointerEnter={(e) => {
                                if (isFormingLocked) return;
                                e.stopPropagation();
                                setHoveredCityName(null);
                                setHoveredMapRegion(null);
                                setHoveredCluster(cl);
                                updateTooltipFromPointer(e.clientX, e.clientY);
                              }}
                              onPointerMove={(e) => {
                                if (isFormingLocked) return;
                                e.stopPropagation();
                                if (hoveredCluster?.id !== cl.id) {
                                  setHoveredCityName(null);
                                  setHoveredMapRegion(null);
                                  setHoveredCluster(cl);
                                }
                                updateTooltipFromPointer(e.clientX, e.clientY);
                              }}
                              onPointerLeave={() => {
                                setHoveredCluster((prev) =>
                                  prev?.id === cl.id ? null : prev
                                );
                              }}
                              onClick={(e) => {
                                if (!isFormingLocked) handleClusterClick(e, cl);
                              }}
                              onKeyDown={(e) => {
                                if (isFormingLocked) return;
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  zoomAtPoint(
                                    clamp(Math.max(zoom * 1.9, 2.1), MIN_ZOOM, MAX_ZOOM),
                                    cl.x,
                                    cl.y,
                                    true
                                  );
                                }
                              }}
                            >
                              <circle
                                cx={0}
                                cy={0}
                                r={Math.max(r + 3 * invZ, 6.5 * invZ)}
                                fill="transparent"
                              />
                              <circle
                                cx={0}
                                cy={0}
                                r={r}
                                className="lmap-city-dot"
                                fill="var(--blue-darker)"
                                stroke="#ffffff"
                                strokeWidth={1.5 * invZ}
                              />
                            </g>
                          </g>
                        );
                      })}
                    </g>
                  )}

                  {/* City Nodes (solid --blue-darker with 1.5px white ring; one unified dot style) */}
                  <g>
                    {visibleCityNodes.map((node, idx) => {
                      const inSelectedState =
                        node.stateName !== null && selectedStateSet.has(node.stateName);
                      const isCitySel = selectedCityName === node.city;
                      const dimmed = hasOpenState && !inSelectedState;
                      const elev =
                        !hasOpenState && node.stateName
                          ? stateElevMap.get(node.stateName) ?? 0
                          : 0;

                      const dotRadius =
                        node.radius * invZ * (isCitySel ? 1.25 : 1);
                      const dotDelay = 3.84 + (idx % 12) * 0.025;

                      return (
                        <g
                          key={node.city}
                          transform={`translate(${node.x}, ${node.y - elev})`}
                        >
                          <g
                            role="button"
                            tabIndex={!isFormingLocked && inSelectedState ? 0 : -1}
                            aria-label={`${node.city}: ${node.institutions.length} institutions, ${node.researchers} researchers`}
                            onPointerEnter={(e) => {
                              if (isFormingLocked) return;
                              e.stopPropagation();
                              setHoveredCluster(null);
                              setHoveredCityName(node.city);
                              setHoveredMapRegion(node.stateName);
                              updateTooltipFromPointer(e.clientX, e.clientY);
                            }}
                            onPointerMove={(e) => {
                              if (isFormingLocked) return;
                              e.stopPropagation();
                              if (hoveredCityName !== node.city) {
                                setHoveredCluster(null);
                                setHoveredCityName(node.city);
                                setHoveredMapRegion(node.stateName);
                              }
                              updateTooltipFromPointer(e.clientX, e.clientY);
                            }}
                            onPointerLeave={() => {
                              setHoveredCityName((prev) =>
                                prev === node.city ? null : prev
                              );
                            }}
                            onClick={(e) => {
                              if (!isFormingLocked) handleCityClick(e, node);
                            }}
                            className={`lmap-city-group ${
                              !isFormingLocked && hoveredCityName === node.city
                                ? "is-hovered"
                                : ""
                            } ${
                              hasOpenState && inSelectedState
                                ? "lmap-city-open-in"
                                : ""
                            }`}
                            style={
                              {
                                opacity: dimmed ? 0.16 : 1,
                                "--dot-delay": `${dotDelay.toFixed(3)}s`,
                                animationDelay:
                                  hasOpenState && inSelectedState
                                    ? `${Math.min(node.staggerIdx, 20) * 60}ms`
                                    : undefined,
                              } as React.CSSProperties
                            }
                          >
                            {/* Generous invisible hit area */}
                            <circle
                              cx={0}
                              cy={0}
                              r={Math.max(dotRadius + 3 * invZ, 6 * invZ)}
                              fill="transparent"
                            />
                            <circle
                              cx={0}
                              cy={0}
                              r={dotRadius}
                              className="lmap-city-dot"
                              fill={isCitySel ? "#c25410" : "var(--blue-darker)"}
                              stroke="#ffffff"
                              strokeWidth={1.5 * invZ}
                            />
                          </g>
                        </g>
                      );
                    })}
                  </g>

                  {/* Collision-free City Name Labels Overlay (never touches dots or other labels) */}
                  <g className="pointer-events-none lmap-city-labels">
                    {visibleCityNodes.map((node) => {
                      const placed = placedCityLabels.get(node.city);
                      if (!placed) return null;
                      const inSelectedState =
                        node.stateName !== null && selectedStateSet.has(node.stateName);
                      const dimmed = hasOpenState && !inSelectedState;
                      if (dimmed) return null;
                      const elev =
                        !hasOpenState && node.stateName
                          ? stateElevMap.get(node.stateName) ?? 0
                          : 0;

                      return (
                        <g
                          key={`clbl-${node.city}`}
                          transform={`translate(${placed.x}, ${placed.y - elev})`}
                        >
                          <text
                            x={0}
                            y={0}
                            textAnchor={placed.anchor}
                            dominantBaseline="central"
                            fontSize={9.2 * labelScale * invZ}
                            fontWeight={600}
                            fontFamily="var(--font-sans)"
                            fill={nightMode ? "#f5f7fb" : "#003a6e"}
                            stroke={
                              nightMode
                                ? "rgba(4, 21, 40, 0.94)"
                                : "rgba(255, 255, 255, 0.95)"
                            }
                            strokeWidth={2.5 * invZ}
                            paintOrder="stroke"
                            className={
                              hasOpenState && inSelectedState
                                ? "lmap-city-open-in"
                                : ""
                            }
                            style={{
                              animationDelay:
                                hasOpenState && inSelectedState
                                  ? `${Math.min(node.staggerIdx, 20) * 60}ms`
                                  : undefined,
                            }}
                          >
                            {node.city}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                </svg>
              </div>
            </div>

            {/* Cursor-Adjacent Tooltip (~12px offset, flips cleanly near edges, hides on leave) */}
            {tooltipPos && (hoveredCluster || hoveredCity || hoveredAgg) && (
              <div
                ref={tooltipRef}
                data-testid="map-tooltip"
                className={`pointer-events-none absolute z-30 rounded-xl border px-3 py-2 shadow-md ${
                  presentationMode
                    ? "text-sm min-w-[225px]"
                    : "text-xs min-w-[185px]"
                } ${
                  nightMode
                    ? "border-white/25 bg-[#041528]/95 text-white"
                    : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text)]"
                }`}
                style={{ left: tooltipPos.x, top: tooltipPos.y }}
              >
                {hoveredCluster ? (
                  <>
                    <div className="font-bold">
                      {formatNumber(hoveredCluster.totalInstitutions)} institutions in{" "}
                      {formatNumber(hoveredCluster.count)} cities
                    </div>
                    <div
                      className={`mt-1 ${
                        presentationMode ? "text-xs" : "text-[11px]"
                      } ${
                        nightMode ? "text-[#cfe6fc]" : "text-[var(--text2)]"
                      }`}
                    >
                      {hoveredCluster.cities
                        .slice(0, 3)
                        .map((c) => c.city)
                        .join(", ")}
                    </div>
                    <div
                      className={`mt-1 text-[10px] font-medium ${
                        nightMode ? "text-[#8fd8ff]" : "text-[var(--blue)]"
                      }`}
                    >
                      Click to zoom &amp; split
                    </div>
                  </>
                ) : hoveredCity ? (
                  <>
                    <div className="font-bold flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-white shrink-0"
                        style={{
                          backgroundColor: "var(--blue-darker)",
                        }}
                      />
                      {hoveredCity.city}
                    </div>
                    {hoveredCity.stateName && (
                      <div
                        className={`mt-0.5 ${
                          presentationMode ? "text-xs" : "text-[11px]"
                        } ${
                          nightMode ? "text-[#cfe6fc]/75" : "text-[var(--text2)]"
                        }`}
                      >
                        {hoveredCity.stateName}
                      </div>
                    )}
                    <div
                      className={`mt-1.5 space-y-0.5 font-mono ${
                        presentationMode ? "text-xs" : "text-[11px]"
                      } ${nightMode ? "text-[#cfe6fc]" : "text-[var(--text2)]"}`}
                    >
                      <div className="flex justify-between gap-4">
                        <span>Institutions:</span>
                        <span className="font-medium">
                          {formatNumber(hoveredCity.institutions.length)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span>Researchers:</span>
                        <span className="font-medium">
                          {formatNumber(hoveredCity.researchers)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span>Citations:</span>
                        <span className="font-medium">
                          {formatNumber(hoveredCity.citations)}
                        </span>
                      </div>
                    </div>
                  </>
                ) : (
                  hoveredAgg && (
                    <>
                      <div className="font-bold">{hoveredAgg.name}</div>
                      {hoveredAgg.researchers === 0 ? (
                        <div
                          className={`mt-1 ${
                            presentationMode ? "text-xs" : "text-[11px]"
                          } ${
                            nightMode ? "text-[#cfe6fc]/70" : "text-[var(--text2)]"
                          }`}
                        >
                          No indexed researchers
                        </div>
                      ) : (
                        <div
                          className={`mt-1.5 space-y-0.5 font-mono ${
                            presentationMode ? "text-xs" : "text-[11px]"
                          } ${nightMode ? "text-[#cfe6fc]" : "text-[var(--text2)]"}`}
                        >
                          <div className="flex justify-between gap-4">
                            <span>Researchers:</span>
                            <span className="font-medium">
                              {formatNumber(hoveredAgg.researchers)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span>Institutions:</span>
                            <span className="font-medium">
                              {formatNumber(hoveredAgg.institutions)}
                            </span>
                          </div>
                          <div className="flex justify-between gap-4">
                            <span>Citations:</span>
                            <span className="font-medium">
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

          {/* 5-Step Legend & Top 5 States List */}
          <div
            className={`grid grid-cols-1 ${
              panelOpen ? "md:grid-cols-1" : "md:grid-cols-12"
            } gap-4 items-start transition-all duration-700 ${
              step4Ready ? "opacity-100 translate-y-0" : "opacity-0 translate-y-2"
            }`}
          >
            <div
              className={`${
                panelOpen ? "" : "md:col-span-6"
              } rounded-2xl border p-4 space-y-3 ${
                nightMode
                  ? "border-white/15 bg-[#061c36]"
                  : "border-[var(--border)] bg-[var(--bg-2)]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`font-mono uppercase tracking-wider ${
                    presentationMode ? "text-[13px]" : "text-[10px]"
                  } ${
                    nightMode ? "text-[#cfe6fc]/85" : "text-[var(--text2)]"
                  }`}
                >
                  5-Step Quantile Scale ({METRIC_LABELS[metric]})
                </span>
                <span
                  data-testid="legend-polarity"
                  className={`font-mono font-medium ${
                    presentationMode ? "text-[13px]" : "text-[10px]"
                  } ${
                    nightMode ? "text-[#7fd6ff]" : "text-[var(--blue-d)]"
                  }`}
                >
                  {nightMode ? "Higher = brighter" : "Higher = darker"} ·{" "}
                  {cityNodes.length} cities
                </span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 items-start">
                {steppedClasses.map((cls, idx) => {
                  const swatch = activePalette[Math.min(4, cls.index)];
                  return (
                    <div key={`${metric}-${idx}`} className="space-y-1">
                      <div
                        className={`${
                          presentationMode ? "h-4.5" : "h-3.5"
                        } w-full rounded border ${
                          nightMode
                            ? "border-white/25"
                            : "border-[var(--border-strong)]"
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                      <div
                        className={`font-mono leading-tight text-center ${
                          presentationMode ? "text-[13px]" : "text-[10px]"
                        } ${
                          nightMode ? "text-[#dcebfa]" : "text-[var(--text2)]"
                        }`}
                      >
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
                    className={`${
                      presentationMode ? "h-4.5" : "h-3.5"
                    } w-full rounded border ${
                      nightMode
                        ? "border-white/25"
                        : "border-[var(--border-strong)]"
                    }`}
                    style={{
                      backgroundColor: nightMode
                        ? "rgba(18, 38, 64, 0.55)"
                        : MAP_NEUTRAL_GREY,
                      backgroundImage:
                        "repeating-linear-gradient(45deg, transparent, transparent 3px, rgba(139,144,153,0.34) 3px, rgba(139,144,153,0.34) 4px)",
                    }}
                  />
                  <div
                    className={`font-mono leading-tight text-center ${
                      presentationMode ? "text-[13px]" : "text-[10px]"
                    } ${
                      nightMode ? "text-[#cfe6fc]/75" : "text-[var(--text2)]"
                    }`}
                  >
                    No data
                  </div>
                </div>
              </div>

              <div
                className={`flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t ${
                  presentationMode ? "text-[14px]" : "text-[11px]"
                } ${
                  nightMode
                    ? "border-white/10 text-[#cfe6fc]/80"
                    : "border-[var(--border)] text-[var(--text2)]"
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-white ring-1 ring-black/15"
                    style={{
                      backgroundColor: "var(--blue-darker)",
                    }}
                  />
                  City node (size = researchers)
                </span>
                {unmappedRegions.length > 0 && (
                  <span
                    className={`font-mono opacity-75 ${
                      presentationMode ? "text-xs" : "text-[10px]"
                    }`}
                  >
                    Unmapped region:{" "}
                    {unmappedRegions
                      .map((u) => `${u.dataState} (${u.researchers})`)
                      .join(", ")}
                  </span>
                )}
              </div>
            </div>

            {/* Top 5 States */}
            <div
              className={`${
                panelOpen ? "" : "md:col-span-6"
              } rounded-2xl border p-4 space-y-2.5 ${
                nightMode
                  ? "border-white/15 bg-[#061c36]"
                  : "border-[var(--border)] bg-[var(--bg-2)]"
              }`}
            >
              <div
                className={`font-mono uppercase tracking-wider ${
                  presentationMode ? "text-[13px]" : "text-[10px]"
                } ${
                  nightMode ? "text-[#cfe6fc]/80" : "text-[var(--text2)]"
                }`}
              >
                Top 5 states by {metricSummaryLabel}
              </div>
              {top5States.length === 0 ? (
                <p
                  className={`${presentationMode ? "text-sm" : "text-xs"} ${
                    nightMode ? "text-[#cfe6fc]/70" : "text-[var(--text2)]"
                  }`}
                >
                  No states have indexed researchers for this filter.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {top5States.map((st, idx) => {
                    const val = getRegionMetricValue(st);
                    const isActive =
                      selectedStateSet.has(st.name) || hoveredMapRegion === st.name;
                    return (
                      <button
                        key={st.name}
                        type="button"
                        onMouseEnter={() => setHoveredMapRegion(st.name)}
                        onMouseLeave={() => setHoveredMapRegion(null)}
                        onClick={(e) => handleStateClick(e, st.name)}
                        className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                          presentationMode ? "text-[15px]" : "text-xs"
                        } ${
                          isActive
                            ? nightMode
                              ? "bg-white/15 border border-[#58c2f8]/50"
                              : "bg-[var(--blue-xl)] border border-[var(--blue-l)]"
                            : nightMode
                              ? "hover:bg-white/10 border border-transparent"
                              : "hover:bg-[var(--white)] border border-transparent"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className={`font-mono w-4 shrink-0 ${
                              presentationMode ? "text-sm" : "text-[11px]"
                            } ${
                              nightMode ? "text-[#58c2f8]" : "text-[var(--text3)]"
                            }`}
                          >
                            {idx + 1}.
                          </span>
                          <span
                            className={`truncate font-medium ${
                              nightMode ? "text-white" : "text-[var(--text)]"
                            }`}
                          >
                            {st.name}
                          </span>
                        </span>
                        <span
                          className={`font-mono font-medium shrink-0 ${
                            presentationMode ? "text-[15px]" : "text-xs"
                          } ${
                            nightMode ? "text-[#dcebfa]" : "text-[var(--blue)]"
                          }`}
                        >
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

        {/* Slide-in Side Panel (0.35s) */}
        {panelOpen && (
          <aside
            key={
              activeCity
                ? `city-${activeCity.city}`
                : effectiveSelectedStates.join("|")
            }
            aria-label="Selected region or city profile"
            className={`lg:col-span-5 irei-map-panel rounded-2xl border p-5 space-y-5 ${
              nightMode
                ? "border-white/20 bg-[#051a34]/95 text-white"
                : "border-[var(--border-strong)] bg-[var(--bg-2)] text-[var(--text)]"
            }`}
          >
            {activeCity ? (
              <>
                <div
                  className={`flex items-start justify-between gap-3 border-b pb-3.5 ${
                    nightMode ? "border-white/15" : "border-[var(--border)]"
                  }`}
                >
                  <div>
                    <div
                      className={`font-mono text-[10px] uppercase tracking-wider ${
                        nightMode ? "text-[#58c2f8]" : "text-[var(--blue)]"
                      }`}
                    >
                      Institution City Node
                    </div>
                    <h3 className="text-xl font-light tracking-tight mt-0.5 flex items-center gap-1.5">
                      <MapPin
                        className={`h-4 w-4 shrink-0 ${
                          nightMode ? "text-[#58c2f8]" : "text-[var(--blue)]"
                        }`}
                      />
                      {activeCity.city}
                    </h3>
                    {activeCity.stateName && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCityName(null);
                          setSelectedMapRegion(activeCity.stateName);
                          fitCameraToStates([activeCity.stateName!]);
                        }}
                        className={`text-xs hover:underline mt-0.5 cursor-pointer ${
                          nightMode ? "text-[#8fd8ff]" : "text-[var(--blue)]"
                        }`}
                      >
                        ← {activeCity.stateName} profile
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (hasOpenState) {
                        setSelectedCityName(null);
                      } else {
                        resetToIndia();
                      }
                    }}
                    aria-label="Close city panel"
                    className={`rounded-lg border p-1.5 cursor-pointer ${
                      nightMode
                        ? "border-white/20 bg-white/10 text-[#dcebfa] hover:text-white"
                        : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text2)] hover:text-[var(--text)]"
                    }`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div
                    className={`rounded-xl border p-3 ${
                      nightMode
                        ? "border-white/15 bg-white/[0.05]"
                        : "border-[var(--border)] bg-[var(--white)]"
                    }`}
                  >
                    <div className="font-mono text-[9.5px] uppercase opacity-75">
                      Institutions
                    </div>
                    <div className="mt-1 text-xl font-light">
                      <CountUp value={activeCity.institutions.length} />
                    </div>
                  </div>
                  <div
                    className={`rounded-xl border p-3 ${
                      nightMode
                        ? "border-white/15 bg-white/[0.05]"
                        : "border-[var(--border)] bg-[var(--white)]"
                    }`}
                  >
                    <div className="font-mono text-[9.5px] uppercase opacity-75">
                      Researchers
                    </div>
                    <div className="mt-1 text-xl font-light">
                      <CountUp value={activeCity.researchers} />
                    </div>
                  </div>
                  <div
                    className={`rounded-xl border p-3 ${
                      nightMode
                        ? "border-white/15 bg-white/[0.05]"
                        : "border-[var(--border)] bg-[var(--white)]"
                    }`}
                  >
                    <div className="font-mono text-[9.5px] uppercase opacity-75">
                      Citations
                    </div>
                    <div className="mt-1 text-xl font-light">
                      <CountUp value={activeCity.citations} compact />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-mono text-[10px] uppercase opacity-80 flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5" />
                    Institutions in {activeCity.city} (
                    {activeCity.institutions.length})
                  </div>
                  <div
                    className={`max-h-56 overflow-y-auto divide-y rounded-xl border ${
                      nightMode
                        ? "border-white/15 bg-white/[0.04] divide-white/10"
                        : "border-[var(--border)] bg-[var(--white)] divide-[var(--border)]"
                    }`}
                  >
                    {activeCity.institutions.map((inst) => (
                      <Link
                        key={inst.id}
                        href={`/institutions/${inst.slug}`}
                        className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs transition-colors ${
                          nightMode ? "hover:bg-white/10" : "hover:bg-[var(--blue-xl)]"
                        }`}
                      >
                        <span className="truncate font-medium">{inst.name}</span>
                        <span className="font-mono text-[11px] opacity-80 shrink-0">
                          {inst.researchers} res ·{" "}
                          {formatCompactNumber(inst.citations)}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-mono text-[10px] uppercase opacity-80 flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" />
                    Top Indexed Researchers
                  </div>
                  <div
                    className={`divide-y rounded-xl border ${
                      nightMode
                        ? "border-white/15 bg-white/[0.04] divide-white/10"
                        : "border-[var(--border)] bg-[var(--white)] divide-[var(--border)]"
                    }`}
                  >
                    {activeCity.records.slice(0, 5).map((r) => (
                      <Link
                        key={r.id}
                        href={`/researchers/${r.slug}`}
                        className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                          nightMode ? "hover:bg-white/10" : "hover:bg-[var(--blue-xl)]"
                        }`}
                      >
                        <span className="truncate font-medium">{r.full_name}</span>
                        <span
                          className={`font-mono text-[11px] shrink-0 ${
                            nightMode ? "text-[#8fd8ff]" : "text-[var(--blue)]"
                          }`}
                        >
                          {r.preliminary_score?.toFixed(1) ?? "—"}
                        </span>
                      </Link>
                    ))}
                  </div>
                </div>
              </>
            ) : primaryProfile && secondaryProfile ? (
              <>
                <div
                  className={`flex items-start justify-between gap-3 border-b pb-3.5 ${
                    nightMode ? "border-white/15" : "border-[var(--border)]"
                  }`}
                >
                  <div>
                    <div
                      className={`font-mono text-[10px] uppercase tracking-wider ${
                        nightMode ? "text-[#58c2f8]" : "text-[var(--blue)]"
                      }`}
                    >
                      Side-by-Side State Comparison
                    </div>
                    <h3 className="text-base font-semibold mt-0.5">
                      {primaryProfile.agg.name} vs {secondaryProfile.agg.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={resetToIndia}
                    aria-label="Close comparison panel"
                    className={`rounded-lg border p-1.5 cursor-pointer ${
                      nightMode
                        ? "border-white/20 bg-white/10 text-[#dcebfa] hover:text-white"
                        : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text2)] hover:text-[var(--text)]"
                    }`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {[primaryProfile, secondaryProfile].map((prof) => (
                    <div
                      key={prof.agg.name}
                      className={`rounded-xl border p-3.5 space-y-3 ${
                        nightMode
                          ? "border-white/15 bg-white/[0.05]"
                          : "border-[var(--border)] bg-[var(--white)]"
                      }`}
                    >
                      <div className="font-semibold text-sm truncate">
                        {prof.agg.name}
                      </div>
                      <div className="space-y-1.5 text-xs font-mono">
                        <div className="flex justify-between">
                          <span className="opacity-70">Res:</span>
                          <span className="font-medium">
                            {formatNumber(prof.agg.researchers)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="opacity-70">Inst:</span>
                          <span className="font-medium">
                            {formatNumber(prof.agg.institutions)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="opacity-70">Cit:</span>
                          <span className="font-medium">
                            {formatCompactNumber(prof.agg.citations)}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="opacity-70">Share:</span>
                          <span className="font-medium">{prof.cohortSharePct}%</span>
                        </div>
                      </div>
                      <div
                        className={`pt-2 border-t text-[11px] space-y-1 ${
                          nightMode ? "border-white/10" : "border-[var(--border)]"
                        }`}
                      >
                        <div className="font-mono text-[9.5px] uppercase opacity-70">
                          Top institution
                        </div>
                        <div className="truncate">
                          {prof.topInstitutions[0]?.name ?? "—"}
                        </div>
                        <div className="font-mono text-[9.5px] uppercase opacity-70 pt-1">
                          Top researcher
                        </div>
                        <div className="truncate">
                          {prof.topResearchers[0]?.full_name ?? "—"}
                        </div>
                      </div>
                      <Link
                        href={prof.directoryHref}
                        className={`inline-flex items-center gap-1 text-[11px] font-medium hover:underline ${
                          nightMode ? "text-[#8fd8ff]" : "text-[var(--blue)]"
                        }`}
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
                  <div
                    className={`flex items-start justify-between gap-3 border-b pb-3.5 ${
                      nightMode ? "border-white/15" : "border-[var(--border)]"
                    }`}
                  >
                    <div>
                      <div
                        className={`font-mono text-[10px] uppercase tracking-wider ${
                          nightMode ? "text-[#58c2f8]" : "text-[var(--blue)]"
                        }`}
                      >
                        State / UT Profile
                      </div>
                      <h3 className="text-xl font-light tracking-tight mt-0.5 flex items-center gap-1.5">
                        <MapPin
                          className={`h-4 w-4 shrink-0 ${
                            nightMode ? "text-[#58c2f8]" : "text-[var(--blue)]"
                          }`}
                        />
                        {primaryProfile.agg.name}
                      </h3>
                      <p className="text-[11px] opacity-70 mt-0.5">
                        Shift+click a second state to compare
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={resetToIndia}
                      aria-label="Close state profile panel"
                      className={`rounded-lg border p-1.5 cursor-pointer ${
                        nightMode
                          ? "border-white/20 bg-white/10 text-[#dcebfa] hover:text-white"
                          : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text2)] hover:text-[var(--text)]"
                      }`}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {primaryProfile.agg.researchers === 0 ? (
                    <div
                      className={`rounded-xl border border-dashed p-4 text-xs ${
                        nightMode
                          ? "border-white/25 bg-white/[0.04]"
                          : "border-[var(--border-strong)] bg-[var(--white)]"
                      }`}
                    >
                      No indexed researchers currently mapped to{" "}
                      <strong>{primaryProfile.agg.name}</strong>
                      {selectedField !== "all" ? ` in ${selectedField}` : ""}.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div
                          className={`rounded-xl border p-3 ${
                            nightMode
                              ? "border-white/15 bg-white/[0.05]"
                              : "border-[var(--border)] bg-[var(--white)]"
                          }`}
                        >
                          <div className="font-mono text-[9.5px] uppercase opacity-75">
                            Researchers
                          </div>
                          <div className="mt-1 text-2xl font-light">
                            <CountUp value={primaryProfile.agg.researchers} />
                          </div>
                        </div>
                        <div
                          className={`rounded-xl border p-3 ${
                            nightMode
                              ? "border-white/15 bg-white/[0.05]"
                              : "border-[var(--border)] bg-[var(--white)]"
                          }`}
                        >
                          <div className="font-mono text-[9.5px] uppercase opacity-75">
                            Institutions
                          </div>
                          <div className="mt-1 text-2xl font-light">
                            <CountUp value={primaryProfile.agg.institutions} />
                          </div>
                        </div>
                        <div
                          className={`rounded-xl border p-3 ${
                            nightMode
                              ? "border-white/15 bg-white/[0.05]"
                              : "border-[var(--border)] bg-[var(--white)]"
                          }`}
                        >
                          <div className="font-mono text-[9.5px] uppercase opacity-75">
                            Cohort Citations
                          </div>
                          <div className="mt-1 text-2xl font-light">
                            <CountUp
                              value={primaryProfile.agg.citations}
                              compact
                            />
                          </div>
                        </div>
                        <div
                          className={`rounded-xl border p-3 ${
                            nightMode
                              ? "border-white/15 bg-white/[0.05]"
                              : "border-[var(--border)] bg-[var(--white)]"
                          }`}
                        >
                          <div className="font-mono text-[9.5px] uppercase opacity-75">
                            National Share
                          </div>
                          <div className="mt-1 text-2xl font-light">
                            <CountUp
                              value={primaryProfile.cohortSharePct}
                              decimals={1}
                              suffix="%"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="font-mono text-[10px] uppercase opacity-80 flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5" />
                          Top 5 Institutions
                        </div>
                        <div
                          className={`divide-y rounded-xl border ${
                            nightMode
                              ? "border-white/15 bg-white/[0.04] divide-white/10"
                              : "border-[var(--border)] bg-[var(--white)] divide-[var(--border)]"
                          }`}
                        >
                          {primaryProfile.topInstitutions.map((inst) => (
                            <Link
                              key={inst.id}
                              href={`/institutions/${inst.slug}`}
                              className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                                highlightedInstitutionId === inst.id
                                  ? nightMode
                                    ? "bg-[#0067c0]/40 font-semibold"
                                    : "bg-[var(--blue-xl)] font-semibold"
                                  : nightMode
                                    ? "hover:bg-white/10"
                                    : "hover:bg-[var(--blue-xl)]"
                              }`}
                            >
                              <span className="truncate font-medium">
                                {inst.name}
                              </span>
                              <span className="font-mono text-[11px] opacity-80 shrink-0">
                                {inst.researchers} res.
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="font-mono text-[10px] uppercase opacity-80 flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5" />
                          Top 5 Researchers (by Score)
                        </div>
                        <div
                          className={`divide-y rounded-xl border ${
                            nightMode
                              ? "border-white/15 bg-white/[0.04] divide-white/10"
                              : "border-[var(--border)] bg-[var(--white)] divide-[var(--border)]"
                          }`}
                        >
                          {primaryProfile.topResearchers.map((r) => (
                            <Link
                              key={r.id}
                              href={`/researchers/${r.slug}`}
                              className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                                nightMode ? "hover:bg-white/10" : "hover:bg-[var(--blue-xl)]"
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="truncate font-medium">
                                  {r.full_name}
                                </div>
                                <div className="truncate text-[10px] opacity-70">
                                  {r.institution_name}
                                </div>
                              </div>
                              <span
                                className={`font-mono text-[11px] shrink-0 ${
                                  nightMode ? "text-[#8fd8ff]" : "text-[var(--blue)]"
                                }`}
                              >
                                {r.preliminary_score?.toFixed(1) ?? "—"}
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="font-mono text-[10px] uppercase opacity-80">
                          Top 3 Research Fields
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {primaryProfile.topFields.map((f) => (
                            <span
                              key={f.name}
                              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                                nightMode
                                  ? "border-[#58c2f8]/35 bg-white/10 text-[#dcebfa]"
                                  : "border-[var(--blue-l)] bg-[var(--blue-xl)] text-[var(--blue-d)]"
                              }`}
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
  const svgFallback = (
    <LandscapeIndiaSvgFallback
      records={records}
      fields={fields}
      totalNationalCohortResearchers={totalNationalCohortResearchers}
    />
  );

  return (
    <MapErrorBoundary fallback={svgFallback}>
      <InteractiveResearchMap
        records={records}
        fields={fields}
        totalNationalCohortResearchers={totalNationalCohortResearchers}
      />
    </MapErrorBoundary>
  );
}
