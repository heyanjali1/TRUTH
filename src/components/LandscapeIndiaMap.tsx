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
  Building2,
  MapPin,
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

// Light mode 5 distinct blue steps (no white/near-white step)
const LIGHT_STEPS = ["#cde3f8", "#8ec1ee", "#3d8fd6", "#0067c0", "#003a6e"] as const;
// Night mode 5 distinct translucent blue-to-cyan steps (never white)
const NIGHT_STEPS = [
  "rgba(14, 54, 98, 0.86)",
  "rgba(20, 82, 146, 0.88)",
  "rgba(0, 103, 192, 0.90)",
  "rgba(38, 148, 224, 0.92)",
  "rgba(88, 194, 248, 0.95)",
] as const;

const TOP_AREA_STATE_NAMES = new Set([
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
const NIGHT_STORAGE_KEY = "irei_landscape_night_view";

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

  // Night view toggle (default OFF, persisted per browser session)
  const [nightMode, setNightMode] = useState(false);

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
  const pinchDistRef = useRef<number | null>(null);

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
    setLoadPhase("idle");
    setStep4Ready(false);
    setReplayKey((k) => k + 1);
    const raf1 = requestAnimationFrame(() => {
      const raf2 = requestAnimationFrame(() => {
        setLoadPhase("go");
        const t1 = window.setTimeout(() => {
          setStep4Ready(true);
          setCountRunKey((k) => k + 1);
        }, 1250);
        const t2 = window.setTimeout(() => {
          setLoadPhase("settled");
        }, 2150);
        loadTimersRef.current.push(t1, t2);
      });
      loadTimersRef.current.push(raf2 as unknown as number);
    });
    loadTimersRef.current.push(raf1 as unknown as number);
  }, [clearLoadTimers, prefersReduced]);

  useEffect(() => clearLoadTimers, [clearLoadTimers]);

  // IntersectionObserver: trigger load once + pause animations when offscreen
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
        if (entry.isIntersecting && !hasPlayedOnceRef.current) {
          hasPlayedOnceRef.current = true;
          playLoadSequence();
        }
      },
      { threshold: [0.05] }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [playLoadSequence]);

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
    setHoveredMapRegion(null);
    setTooltipPos(null);
    fitCameraToStates([]);
  }, [fitCameraToStates, setHoveredMapRegion, setSelectedMapRegion]);

  function openSingleState(regionName: string) {
    setSelectedCityName(null);
    setHighlightedInstitutionId(null);
    setCompareStates([]);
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

  // Escape zooms out & closes panel
  useEffect(() => {
    if (effectiveSelectedStates.length === 0 && !selectedCityName) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        resetToIndia();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [effectiveSelectedStates.length, selectedCityName, resetToIndia]);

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

  // Manual zoom controls + wheel + touch pinch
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

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const onWheel = (e: WheelEvent) => {
      if (e.deltaY > 0 && zoom <= 1.01) return;
      e.preventDefault();
      const rect = stage.getBoundingClientRect();
      const lx = ((e.clientX - rect.left) / rect.width) * LOGICAL_W;
      const ly = ((e.clientY - rect.top) / rect.height) * LOGICAL_H;
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      zoomAtPoint(zoom * factor, lx, ly, false);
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

        const rect = stage.getBoundingClientRect();
        const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
        const lx = ((midX - rect.left) / rect.width) * LOGICAL_W;
        const ly = ((midY - rect.top) / rect.height) * LOGICAL_H;
        zoomAtPoint(zoom * ratio, lx, ly, false);
      }
    };

    const onTouchEnd = () => {
      pinchDistRef.current = null;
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
    setTooltipPos({
      x: clamp(clientX - rect.left + 14, 10, Math.max(10, rect.width - 210)),
      y: clamp(clientY - rect.top - 12, 10, Math.max(10, rect.height - 115)),
    });
  }

  function handleStagePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || zoom <= 1.01) {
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
    updateTooltipFromPointer(e.clientX, e.clientY);
  }

  function handleStagePointerUp() {
    dragRef.current.active = false;
    setIsDragging(false);
  }

  function handleStagePointerLeave() {
    dragRef.current.active = false;
    setIsDragging(false);
    setHoveredCityName(null);
    setHoveredMapRegion(null);
    setTooltipPos(null);
  }

  // City nodes to render + collision-free city label decisions
  const { visibleCityNodes, labelledCitiesSet } = useMemo(() => {
    const selectedSet = new Set(effectiveSelectedStates);
    const hasOpenState = selectedSet.size > 0;

    // Order cities so open-state cities have deterministic stagger index (north -> south)
    const openStateCities = hasOpenState
      ? citiesDesc.filter((c) => c.stateName && selectedSet.has(c.stateName))
      : [];
    const staggerMap = new Map<string, number>();
    [...openStateCities]
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .forEach((c, i) => staggerMap.set(c.city, i));

    // Collision-free label boxes
    const boxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const invZ = 1 / zoom;
    const collides = (x1: number, y1: number, x2: number, y2: number) =>
      boxes.some((b) => !(x2 < b.x1 || x1 > b.x2 || y2 < b.y1 || y1 > b.y2));

    // Reserve boxes for state number labels when not zoomed into a state
    if (!isMobile && !hasOpenState) {
      for (const reg of INDIA_MAP_GEOMETRY.regions) {
        if (!TOP_AREA_STATE_NAMES.has(reg.name)) continue;
        const w = 34 * invZ;
        const h = 16 * invZ;
        boxes.push({
          x1: reg.cx - w / 2,
          y1: reg.cy - h / 2,
          x2: reg.cx + w / 2,
          y2: reg.cy + h / 2,
        });
      }
    }

    const labelled = new Set<string>();
    if (!isMobile) {
      const labelPool = hasOpenState ? openStateCities : citiesDesc;
      const quota = hasOpenState
        ? 28
        : zoom >= 2.4
          ? 40
          : zoom >= 1.6
            ? 24
            : zoom >= 1.2
              ? 14
              : 8;

      for (const node of labelPool) {
        if (labelled.size >= quota) break;
        const estW = (node.city.length * 5.6 + 6) * invZ;
        const estH = 11 * invZ;
        const x1 = node.x + (node.radius + 3) * invZ;
        const x2 = x1 + estW;
        const y1 = node.y - estH / 2;
        const y2 = node.y + estH / 2;
        if (!collides(x1, y1, x2, y2)) {
          boxes.push({ x1, y1, x2, y2 });
          labelled.add(node.city);
        }
      }
    }

    const enriched = cityNodes.map((n) => ({
      ...n,
      staggerIdx: staggerMap.get(n.city) ?? -1,
    }));

    return { visibleCityNodes: enriched, labelledCitiesSet: labelled };
  }, [citiesDesc, cityNodes, effectiveSelectedStates, zoom, isMobile]);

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

  const stageAnimClass =
    loadPhase === "idle"
      ? ""
      : loadPhase === "go"
        ? "map-go"
        : "map-go irei-map-settled";

  const txPct = (pan.x / LOGICAL_W) * 100;
  const tyPct = (pan.y / LOGICAL_H) * 100;

  return (
    <section
      ref={cardRef}
      aria-label="Research Map of India (interactive enhancement of State & Union Territory Breakdown table)"
      className={`p-6 space-y-5 rounded-[18px] transition-colors duration-300 ${
        nightMode
          ? "lmap-night text-white border border-white/15"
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
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              className={`text-base font-semibold ${
                nightMode ? "text-white" : "text-[var(--text)]"
              }`}
            >
              Research Map of India
            </h2>
            <p
              className={`text-xs ${
                nightMode ? "text-[#cfe6fc]/80" : "text-[var(--text2)]"
              }`}
            >
              Click a state to zoom &amp; open its cities · Shift+click a second state to compare
            </p>
          </div>
          <div className="flex items-center gap-1.5 xl:hidden shrink-0">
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
              onClick={playLoadSequence}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                nightMode
                  ? "border-white/25 bg-white/10 text-white"
                  : "irei-btn-ghost"
              }`}
              title="Replay map animation"
            >
              <RotateCcw className="h-3 w-3" />
              Replay
            </button>
          </div>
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

          {/* Field Filter Dropdown */}
          <label className="sr-only" htmlFor="landscape-map-field-filter">
            Filter map by research field
          </label>
          <select
            id="landscape-map-field-filter"
            value={selectedField}
            onChange={(e) => setSelectedField(e.target.value)}
            className={`rounded-xl border px-3 py-1.5 text-xs focus:outline-none max-w-[195px] ${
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
              className={`w-[200px] rounded-xl border pl-8 pr-7 py-1.5 text-xs focus:outline-none ${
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

          {/* Desktop Night View switch + Replay */}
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
            style={{ touchAction: zoom > 1.01 ? "none" : "pan-y" }}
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

            {/* Top-left "Back to India" button when zoomed or state open */}
            {(hasOpenState || selectedCityName || zoom > 1.05) && (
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

            {/* 3D Tilt Wrapper (tilts 12deg in Night view, flattens smoothly when state open) */}
            <div
              data-empty-bg="1"
              className={`lmap-tilt-layer w-full max-w-[560px] aspect-[600/660] overflow-hidden ${
                nightMode && !hasOpenState && !selectedCityName && zoom <= 1.05
                  ? "lmap-night-tilted"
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
                  className="w-full h-full block"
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

                  {/* Clickable transparent background catch-all */}
                  <rect
                    data-empty-bg="1"
                    x={0}
                    y={0}
                    width={LOGICAL_W}
                    height={LOGICAL_H}
                    fill="transparent"
                  />

                  {/* Subtle Outer India Silhouette (--blue-darker low opacity) */}
                  <g className="pointer-events-none">
                    {INDIA_MAP_GEOMETRY.regions.map((region) => (
                      <path
                        key={`sil-${region.code}`}
                        d={region.d}
                        fill="none"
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

                  {/* Filled State Polygons (non-selected drawn first, selected lifted last) */}
                  {[false, true].map((drawSelectedPass) =>
                    INDIA_MAP_GEOMETRY.regions.map((region, idx) => {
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

                      const isHov = hoveredMapRegion === region.name && !hoveredCityName;
                      const fadedOut = hasOpenState && !isSel;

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
                          aria-pressed={isSel}
                          onPointerEnter={(e) => {
                            setHoveredCityName(null);
                            setHoveredMapRegion(region.name);
                            if (e.pointerType === "touch") {
                              updateTooltipFromPointer(e.clientX, e.clientY);
                            }
                          }}
                          onFocus={() => setHoveredMapRegion(region.name)}
                          onBlur={() =>
                            setHoveredMapRegion((prev) =>
                              prev === region.name ? null : prev
                            )
                          }
                          onClick={(e) => handleStateClick(e, region.name)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              openSingleState(region.name);
                            } else if (e.key === "Escape" && hasOpenState) {
                              e.preventDefault();
                              resetToIndia();
                            }
                          }}
                          className={`lmap-state-group ${isHov ? "is-hovered" : ""} ${
                            isSel ? "is-selected" : ""
                          }`}
                          style={{
                            opacity: fadedOut ? 0.2 : 1,
                          }}
                        >
                          <path
                            d={region.d}
                            pathLength={1}
                            strokeLinejoin="round"
                            className="irei-map-path lmap-state-fill"
                            style={
                              {
                                "--draw-delay": `${(idx * 0.01).toFixed(3)}s`,
                                "--fill-delay": `${(
                                  0.35 +
                                  (cls ? cls.index : 0) * 0.1
                                ).toFixed(3)}s`,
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

                  {/* Metric Number Labels on ~10 Largest Populated States (desktop, overview only) */}
                  {!isMobile && !hasOpenState && (
                    <g className="lmap-state-label">
                      {INDIA_MAP_GEOMETRY.regions.map((region) => {
                        if (!TOP_AREA_STATE_NAMES.has(region.name)) return null;
                        const agg = regionMap.get(region.name);
                        const resCount = agg?.researchers ?? 0;
                        if (resCount === 0) return null;
                        const val = getRegionMetricValue(agg);
                        const cls = classifyValue(val, steppedClasses);
                        const isDarkFill =
                          nightMode || (cls ? cls.index >= 3 : false);

                        return (
                          <g key={`lbl-${region.name}`} className="pointer-events-none">
                            <text
                              x={region.cx}
                              y={region.cy}
                              textAnchor="middle"
                              dominantBaseline="central"
                              fontSize={10 * invZ}
                              fontWeight={600}
                              fontFamily="var(--font-mono)"
                              fill={isDarkFill ? "#ffffff" : "#1b1d1f"}
                              stroke={
                                nightMode
                                  ? "rgba(4, 21, 40, 0.92)"
                                  : isDarkFill
                                    ? "rgba(0, 58, 110, 0.85)"
                                    : "rgba(255, 255, 255, 0.94)"
                              }
                              strokeWidth={2.1 * invZ}
                              paintOrder="stroke"
                            >
                              {formatRangeValue(val, metric)}
                            </text>
                          </g>
                        );
                      })}
                    </g>
                  )}

                  {/* City Nodes (Solid bright points with tiny soft halo; 60ms stagger in open state) */}
                  <g>
                    {visibleCityNodes.map((node) => {
                      const inSelectedState =
                        node.stateName !== null && selectedStateSet.has(node.stateName);
                      const isCitySel = selectedCityName === node.city;
                      const dimmed = hasOpenState && !inSelectedState;

                      const dotRadius =
                        node.radius * invZ * (isCitySel ? 1.25 : 1);

                      return (
                        <g
                          key={node.city}
                          transform={`translate(${node.x}, ${node.y})`}
                        >
                          <g
                            role="button"
                            tabIndex={inSelectedState ? 0 : -1}
                            aria-label={`${node.city}: ${node.institutions.length} institutions, ${node.researchers} researchers`}
                            onPointerEnter={(e) => {
                              e.stopPropagation();
                              setHoveredCityName(node.city);
                              setHoveredMapRegion(node.stateName);
                              updateTooltipFromPointer(e.clientX, e.clientY);
                            }}
                            onPointerLeave={() => {
                              setHoveredCityName((prev) =>
                                prev === node.city ? null : prev
                              );
                            }}
                            onClick={(e) => handleCityClick(e, node)}
                            className={`lmap-city-group ${
                              hoveredCityName === node.city ? "is-hovered" : ""
                            } ${
                              hasOpenState && inSelectedState
                                ? "lmap-city-open-in"
                                : loadPhase === "go" && !hasOpenState
                                  ? "lmap-city-pulse"
                                  : ""
                            }`}
                            style={{
                              opacity: dimmed ? 0.16 : 1,
                              animationDelay:
                                hasOpenState && inSelectedState
                                  ? `${Math.min(node.staggerIdx, 20) * 60}ms`
                                  : undefined,
                            }}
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
                              r={dotRadius * 1.95}
                              className="pointer-events-none"
                              fill={
                                isCitySel
                                  ? "rgba(194, 84, 16, 0.28)"
                                  : nightMode
                                    ? "rgba(143, 216, 255, 0.24)"
                                    : "rgba(0, 103, 192, 0.16)"
                              }
                            />
                            <circle
                              cx={0}
                              cy={0}
                              r={dotRadius}
                              className="lmap-city-dot"
                              fill={
                                isCitySel
                                  ? "#c25410"
                                  : nightMode
                                    ? "#8fd8ff"
                                    : "#003a6e"
                              }
                              stroke={nightMode ? "#041528" : "#ffffff"}
                              strokeWidth={1.3 * invZ}
                            />
                          </g>
                        </g>
                      );
                    })}
                  </g>

                  {/* Collision-free City Name Labels Overlay (non-blocking pointer events) */}
                  <g className="pointer-events-none lmap-city-labels">
                    {visibleCityNodes.map((node) => {
                      if (!labelledCitiesSet.has(node.city)) return null;
                      const inSelectedState =
                        node.stateName !== null && selectedStateSet.has(node.stateName);
                      const dimmed = hasOpenState && !inSelectedState;
                      if (dimmed) return null;
                      const isCitySel = selectedCityName === node.city;
                      const dotRadius =
                        node.radius * invZ * (isCitySel ? 1.25 : 1);

                      return (
                        <g
                          key={`clbl-${node.city}`}
                          transform={`translate(${node.x + dotRadius + 3 * invZ}, ${node.y})`}
                        >
                          <text
                            x={0}
                            y={0}
                            textAnchor="start"
                            dominantBaseline="central"
                            fontSize={9.2 * invZ}
                            fontWeight={600}
                            fontFamily="var(--font-sans)"
                            fill={nightMode ? "#f5f7fb" : "#003a6e"}
                            stroke={
                              nightMode
                                ? "rgba(4, 21, 40, 0.94)"
                                : "rgba(255, 255, 255, 0.95)"
                            }
                            strokeWidth={2.8 * invZ}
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

            {/* Tooltip (follows cursor inside card; City Name bold first or State Name bold) */}
            {tooltipPos && (hoveredCity || hoveredAgg) && (
              <div
                data-testid="map-tooltip"
                className={`pointer-events-none absolute z-30 rounded-xl border px-3 py-2 text-xs shadow-md min-w-[185px] ${
                  nightMode
                    ? "border-white/25 bg-[#041528]/95 text-white"
                    : "border-[var(--border-strong)] bg-[var(--white)] text-[var(--text)]"
                }`}
                style={{ left: tooltipPos.x, top: tooltipPos.y }}
              >
                {hoveredCity ? (
                  <>
                    <div className="font-bold flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: nightMode ? "#8fd8ff" : "#003a6e",
                        }}
                      />
                      {hoveredCity.city}
                    </div>
                    {hoveredCity.stateName && (
                      <div
                        className={`text-[11px] mt-0.5 ${
                          nightMode ? "text-[#cfe6fc]/75" : "text-[var(--text2)]"
                        }`}
                      >
                        {hoveredCity.stateName}
                      </div>
                    )}
                    <div
                      className={`mt-1.5 space-y-0.5 font-mono text-[11px] ${
                        nightMode ? "text-[#cfe6fc]" : "text-[var(--text2)]"
                      }`}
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
                          className={`mt-1 text-[11px] ${
                            nightMode ? "text-[#cfe6fc]/70" : "text-[var(--text2)]"
                          }`}
                        >
                          No indexed researchers
                        </div>
                      ) : (
                        <div
                          className={`mt-1.5 space-y-0.5 font-mono text-[11px] ${
                            nightMode ? "text-[#cfe6fc]" : "text-[var(--text2)]"
                          }`}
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
                  ? "border-white/15 bg-white/[0.04]"
                  : "border-[var(--border)] bg-[var(--bg-2)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-mono text-[10px] uppercase tracking-wider ${
                    nightMode ? "text-[#cfe6fc]/80" : "text-[var(--text2)]"
                  }`}
                >
                  5-Step Quantile Scale ({METRIC_LABELS[metric]})
                </span>
                <span
                  className={`font-mono text-[10px] ${
                    nightMode ? "text-[#cfe6fc]/75" : "text-[var(--text2)]"
                  }`}
                >
                  {cityNodes.length} cities
                </span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 items-start">
                {steppedClasses.map((cls, idx) => {
                  const swatch = activePalette[Math.min(4, cls.index)];
                  return (
                    <div key={`${metric}-${idx}`} className="space-y-1">
                      <div
                        className={`h-3.5 w-full rounded border ${
                          nightMode
                            ? "border-white/20"
                            : "border-[var(--border-strong)]"
                        }`}
                        style={{ backgroundColor: swatch }}
                      />
                      <div
                        className={`font-mono text-[10px] leading-tight text-center ${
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
                    className={`h-3.5 w-full rounded border ${
                      nightMode
                        ? "border-white/20"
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
                    className={`font-mono text-[10px] leading-tight text-center ${
                      nightMode ? "text-[#cfe6fc]/70" : "text-[var(--text2)]"
                    }`}
                  >
                    No data
                  </div>
                </div>
              </div>

              <div
                className={`flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 border-t text-[11px] ${
                  nightMode
                    ? "border-white/10 text-[#cfe6fc]/80"
                    : "border-[var(--border)] text-[var(--text2)]"
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full border border-white ring-1 ring-black/15"
                    style={{
                      backgroundColor: nightMode ? "#8fd8ff" : "#003a6e",
                    }}
                  />
                  City node (size = researchers)
                </span>
                {unmappedRegions.length > 0 && (
                  <span className="font-mono text-[10px] opacity-75">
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
                  ? "border-white/15 bg-white/[0.04]"
                  : "border-[var(--border)] bg-[var(--bg-2)]"
              }`}
            >
              <div
                className={`font-mono text-[10px] uppercase tracking-wider ${
                  nightMode ? "text-[#cfe6fc]/80" : "text-[var(--text2)]"
                }`}
              >
                Top 5 states by {metricSummaryLabel}
              </div>
              {top5States.length === 0 ? (
                <p
                  className={`text-xs ${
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
                        className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer ${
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
                            className={`font-mono text-[11px] w-4 shrink-0 ${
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
                          className={`font-mono text-xs font-medium shrink-0 ${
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
