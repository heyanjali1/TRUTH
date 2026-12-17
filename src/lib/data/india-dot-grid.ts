import { INDIA_MAP_GEOMETRY } from "./india-state-map";

export interface PolygonRing {
  points: number[]; // flat [x0, y0, x1, y1, ...]
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface RegionPolygonEntry {
  name: string;
  code: string;
  cx: number;
  cy: number;
  rings: PolygonRing[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  svgPath: string;
}

export interface MapDot {
  x: number;
  y: number;
  regionIdx: number;
  regionName: string;
  rowNorm: number; // 0 (north) .. 1 (south) for north-to-south sweep
  isShimmer: boolean; // ~3.5% subtle post-load shimmer dots
  shimmerPhase: number;
}

export interface DotGridCache {
  preset: "desktop" | "mobile";
  step: number;
  dots: MapDot[];
  hitGrid: Map<number, number>; // packed (gx << 12 | gy) -> regionIdx
  cellSize: number;
}

function parseSvgPolygons(d: string): PolygonRing[] {
  const rings: PolygonRing[] = [];
  let cur: number[] = [];
  const tokens = d.match(/[MLZmlz]|-?\d+(?:\.\d+)?/g);
  if (!tokens) return rings;

  const flushRing = () => {
    if (cur.length >= 6) {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < cur.length; i += 2) {
        const px = cur[i];
        const py = cur[i + 1];
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      rings.push({ points: cur, minX, minY, maxX, maxY });
    }
    cur = [];
  };

  let i = 0;
  let cmd = "";
  while (i < tokens.length) {
    const t = tokens[i];
    if (t === "M" || t === "L" || t === "Z" || t === "m" || t === "l" || t === "z") {
      cmd = t;
      i += 1;
      if (cmd === "Z" || cmd === "z") {
        flushRing();
      }
    } else {
      const x = Number(t);
      const y = Number(tokens[i + 1]);
      i += 2;
      if (cmd === "M") {
        flushRing();
        cur.push(x, y);
        cmd = "L";
      } else if (cmd === "L") {
        cur.push(x, y);
      }
    }
  }
  flushRing();
  return rings;
}

function pointInRegion(x: number, y: number, region: RegionPolygonEntry): boolean {
  if (x < region.minX || x > region.maxX || y < region.minY || y > region.maxY) {
    return false;
  }
  let inside = false;
  for (const ring of region.rings) {
    if (x < ring.minX || x > ring.maxX || y < ring.minY || y > ring.maxY) {
      continue;
    }
    const pts = ring.points;
    const n = pts.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const xi = pts[i];
      const yi = pts[i + 1];
      const xj = pts[j];
      const yj = pts[j + 1];
      if (
        (yi > y) !== (yj > y) &&
        x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi
      ) {
        inside = !inside;
      }
    }
  }
  return inside;
}

let cachedRegionPolys: RegionPolygonEntry[] | null = null;

export function getIndiaRegionPolygons(): RegionPolygonEntry[] {
  if (cachedRegionPolys) return cachedRegionPolys;
  cachedRegionPolys = INDIA_MAP_GEOMETRY.regions.map((r) => {
    const rings = parseSvgPolygons(r.d);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const ring of rings) {
      if (ring.minX < minX) minX = ring.minX;
      if (ring.maxX > maxX) maxX = ring.maxX;
      if (ring.minY < minY) minY = ring.minY;
      if (ring.maxY > maxY) maxY = ring.maxY;
    }
    return {
      name: r.name,
      code: r.code,
      cx: r.cx,
      cy: r.cy,
      rings,
      minX,
      minY,
      maxX,
      maxY,
      svgPath: r.d,
    };
  });
  return cachedRegionPolys;
}

const gridCache = new Map<"desktop" | "mobile", DotGridCache>();

function hashDot(idx: number): number {
  let h = (idx + 1) * 2654435761;
  h = ((h >>> 16) ^ h) * 0x45d9f3b;
  h = (h >>> 16) ^ h;
  return (h >>> 0) / 4294967295;
}

export function getIndiaDotGrid(preset: "desktop" | "mobile"): DotGridCache {
  const existing = gridCache.get(preset);
  if (existing) return existing;

  const regions = getIndiaRegionPolygons();
  const step = preset === "desktop" ? 6.1 : 9.7;
  const minY = 18.0;
  const maxY = 642.0;
  const dots: MapDot[] = [];
  const regionHitCounts = new Array<number>(regions.length).fill(0);

  let dotIdx = 0;
  for (let x = 22.0; x <= 578.0; x += step) {
    for (let y = 16.0; y <= 644.0; y += step) {
      for (let rIdx = 0; rIdx < regions.length; rIdx++) {
        if (pointInRegion(x, y, regions[rIdx])) {
          const rnd = hashDot(dotIdx++);
          regionHitCounts[rIdx] += 1;
          dots.push({
            x,
            y,
            regionIdx: rIdx,
            regionName: regions[rIdx].name,
            rowNorm: Math.min(1, Math.max(0, (y - minY) / (maxY - minY))),
            isShimmer: rnd < 0.036, // ~3.6% (< 5%) subtle shimmer
            shimmerPhase: rnd * Math.PI * 2,
          });
          break;
        }
      }
    }
  }

  // Ensure tiny islands/UTs (e.g. Chandigarh, Lakshadweep, Daman & Diu) get >= 1 dot
  for (let rIdx = 0; rIdx < regions.length; rIdx++) {
    if (regionHitCounts[rIdx] === 0) {
      const reg = regions[rIdx];
      const rnd = hashDot(dotIdx++);
      dots.push({
        x: reg.cx,
        y: reg.cy,
        regionIdx: rIdx,
        regionName: reg.name,
        rowNorm: Math.min(1, Math.max(0, (reg.cy - minY) / (maxY - minY))),
        isShimmer: false,
        shimmerPhase: rnd * Math.PI * 2,
      });
    }
  }

  // Build hidden O(1) spatial lookup grid so hover/click resolves cleanly to state id
  const cellSize = step;
  const hitGrid = new Map<number, number>();
  for (const d of dots) {
    const gx = Math.round(d.x / cellSize);
    const gy = Math.round(d.y / cellSize);
    hitGrid.set((gx << 12) | gy, d.regionIdx);
  }

  const cache: DotGridCache = { preset, step, dots, hitGrid, cellSize };
  gridCache.set(preset, cache);
  return cache;
}

export function lookupStateAtPoint(
  cache: DotGridCache,
  x: number,
  y: number
): string | null {
  const regions = getIndiaRegionPolygons();
  // Exact polygon test first (fast bbox reject across 36 regions)
  for (const reg of regions) {
    if (pointInRegion(x, y, reg)) {
      return reg.name;
    }
  }
  // Spatial lookup near dot radius for forgiving tiny-UT / edge hovering
  const gx = Math.round(x / cache.cellSize);
  const gy = Math.round(y / cache.cellSize);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const idx = cache.hitGrid.get(((gx + dx) << 12) | (gy + dy));
      if (idx !== undefined) {
        const reg = regions[idx];
        const distSq = (reg.cx - x) ** 2 + (reg.cy - y) ** 2;
        if (distSq <= (cache.step * 1.45) ** 2) {
          return reg.name;
        }
      }
    }
  }
  // Check if cursor is near any dot in hit cells
  let bestDistSq = (cache.step * 0.95) ** 2;
  let bestRegion: string | null = null;
  for (const d of cache.dots) {
    const dSq = (d.x - x) ** 2 + (d.y - y) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestRegion = d.regionName;
    }
  }
  return bestRegion;
}

const path2dCache = new Map<string, Path2D>();

export function strokeRegionOutline(
  ctx: CanvasRenderingContext2D,
  regionName: string
): void {
  const regions = getIndiaRegionPolygons();
  const entry = regions.find((r) => r.name === regionName);
  if (!entry) return;

  if (typeof Path2D !== "undefined") {
    let p = path2dCache.get(regionName);
    if (!p) {
      p = new Path2D(entry.svgPath);
      path2dCache.set(regionName, p);
    }
    ctx.stroke(p);
    return;
  }

  ctx.beginPath();
  for (const ring of entry.rings) {
    const pts = ring.points;
    if (pts.length < 4) continue;
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) {
      ctx.lineTo(pts[i], pts[i + 1]);
    }
    ctx.closePath();
  }
  ctx.stroke();
}
