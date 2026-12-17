import rawMapData from "./india-map-paths.json";

export interface IndiaMapRegionGeometry {
  code: string;
  name: string;
  d: string;
  cx: number;
  cy: number;
  area: number;
}

export interface IndiaMapDataset {
  source: string;
  viewBox: string;
  width: number;
  height: number;
  regions: IndiaMapRegionGeometry[];
}

export interface LandscapeMapResearcherRecord {
  id: string;
  slug: string;
  full_name: string;
  state: string;
  city: string;
  institution_id: string;
  institution_name: string;
  institution_slug: string;
  primary_field: string;
  h_index: number;
  cited_by_count: number;
  preliminary_score: number | null;
  overall_rank: number | null;
}

export const INDIA_MAP_GEOMETRY = rawMapData as IndiaMapDataset;

/**
 * Single authoritative mapping table from dataset `state` strings to official
 * 36 State & UT region names in `india-map-paths.json`.
 */
export const DATA_STATE_TO_MAP_NAME: Record<string, string> = {
  "andaman and nicobar islands": "Andaman and Nicobar Islands",
  "andaman & nicobar islands": "Andaman and Nicobar Islands",
  "andaman and nicobar": "Andaman and Nicobar Islands",
  "andhra pradesh": "Andhra Pradesh",
  "arunachal pradesh": "Arunachal Pradesh",
  "assam": "Assam",
  "bihar": "Bihar",
  "chandigarh": "Chandigarh",
  "chhattisgarh": "Chhattisgarh",
  "dadra and nagar haveli and daman and diu":
    "Dadra and Nagar Haveli and Daman and Diu",
  "dadra & nagar haveli and daman & diu":
    "Dadra and Nagar Haveli and Daman and Diu",
  "dadra and nagar haveli": "Dadra and Nagar Haveli and Daman and Diu",
  "dadara & nagar havelli": "Dadra and Nagar Haveli and Daman and Diu",
  "daman and diu": "Dadra and Nagar Haveli and Daman and Diu",
  "daman & diu": "Dadra and Nagar Haveli and Daman and Diu",
  "delhi": "Delhi",
  "nct of delhi": "Delhi",
  "new delhi": "Delhi",
  "goa": "Goa",
  "gujarat": "Gujarat",
  "haryana": "Haryana",
  "himachal pradesh": "Himachal Pradesh",
  "jammu & kashmir": "Jammu and Kashmir",
  "jammu and kashmir": "Jammu and Kashmir",
  "jharkhand": "Jharkhand",
  "karnataka": "Karnataka",
  "kerala": "Kerala",
  "ladakh": "Ladakh",
  "lakshadweep": "Lakshadweep",
  "madhya pradesh": "Madhya Pradesh",
  "maharashtra": "Maharashtra",
  "manipur": "Manipur",
  "meghalaya": "Meghalaya",
  "mizoram": "Mizoram",
  "nagaland": "Nagaland",
  "odisha": "Odisha",
  "orissa": "Odisha",
  "puducherry": "Puducherry",
  "pondicherry": "Puducherry",
  "punjab": "Punjab",
  "rajasthan": "Rajasthan",
  "sikkim": "Sikkim",
  "tamil nadu": "Tamil Nadu",
  "tamilnadu": "Tamil Nadu",
  "telangana": "Telangana",
  "tripura": "Tripura",
  "uttar pradesh": "Uttar Pradesh",
  "uttarakhand": "Uttarakhand",
  "uttaranchal": "Uttarakhand",
  "west bengal": "West Bengal",
};

const REGION_NAME_SET = new Set(
  INDIA_MAP_GEOMETRY.regions.map((r) => r.name)
);

/**
 * Resolves a dataset state label to its matching map region name,
 * or `null` if it does not correspond to a geographic Indian State/UT.
 */
export function resolveMapRegionName(
  dataState: string | null | undefined
): string | null {
  if (!dataState) return null;
  const trimmed = dataState.trim();
  if (!trimmed) return null;
  if (REGION_NAME_SET.has(trimmed)) return trimmed;
  const normalized = trimmed.toLowerCase().replace(/\s+/g, " ");
  return DATA_STATE_TO_MAP_NAME[normalized] ?? null;
}

export const BLUE_CLASSES = [
  { fill: "#f1f7fd", darkText: true },  // Class 1: --blue-xl (very light)
  { fill: "#dcebfa", darkText: true },  // Class 2: --blue-l
  { fill: "#6eaee3", darkText: true },  // Class 3: mid blue
  { fill: "#0067c0", darkText: false }, // Class 4: --blue
  { fill: "#003a6e", darkText: false }, // Class 5: --blue-darker
] as const;

export const MAP_NEUTRAL_GREY = "#e7e9ec"; // --border

export interface SteppedClass {
  index: number;
  min: number;
  max: number;
  count: number;
  fill: string;
  darkText: boolean;
}

/**
 * Computes up to 5 balanced, non-overlapping stepped classes from positive values
 * using a tie-preserving 1D dynamic-programming quantile partition.
 * Guarantees similar state counts per class without splitting tied values.
 */
export function computeSteppedClasses(values: number[]): SteppedClass[] {
  const pos = values.filter((v) => v > 0).sort((a, b) => a - b);
  if (pos.length === 0) return [];

  const runs: Array<{ val: number; count: number }> = [];
  for (const v of pos) {
    const last = runs[runs.length - 1];
    if (last && last.val === v) {
      last.count += 1;
    } else {
      runs.push({ val: v, count: 1 });
    }
  }

  const m = runs.length;
  const n = pos.length;

  if (m <= 5) {
    const stopPick: Record<number, number[]> = {
      1: [3],
      2: [1, 4],
      3: [0, 2, 4],
      4: [0, 1, 3, 4],
      5: [0, 1, 2, 3, 4],
    };
    const picks = stopPick[m];
    return runs.map((run, idx) => {
      const stop = BLUE_CLASSES[picks[idx]];
      return {
        index: idx,
        min: run.val,
        max: run.val,
        count: run.count,
        fill: stop.fill,
        darkText: stop.darkText,
      };
    });
  }

  const numClasses = 5;
  const target = n / numClasses;
  const pref = new Array<number>(m + 1).fill(0);
  for (let i = 0; i < m; i++) {
    pref[i + 1] = pref[i] + runs[i].count;
  }

  const INF = 1e18;
  const dp: number[][] = Array.from({ length: numClasses + 1 }, () =>
    new Array<number>(m + 1).fill(INF)
  );
  const prev: number[][] = Array.from({ length: numClasses + 1 }, () =>
    new Array<number>(m + 1).fill(-1)
  );
  dp[0][0] = 0;

  for (let k = 1; k <= numClasses; k++) {
    for (let j = k; j <= m; j++) {
      for (let i = k - 1; i < j; i++) {
        const cnt = pref[j] - pref[i];
        const diff = cnt - target;
        const cost = dp[k - 1][i] + diff * diff;
        if (cost < dp[k][j]) {
          dp[k][j] = cost;
          prev[k][j] = i;
        }
      }
    }
  }

  const cuts: Array<{ start: number; end: number }> = [];
  let cur = m;
  for (let k = numClasses; k >= 1; k--) {
    const p = prev[k][cur];
    cuts.push({ start: p, end: cur - 1 });
    cur = p;
  }
  cuts.reverse();

  return cuts.map((c, idx) => {
    const stop = BLUE_CLASSES[idx];
    return {
      index: idx,
      min: runs[c.start].val,
      max: runs[c.end].val,
      count: pref[c.end + 1] - pref[c.start],
      fill: stop.fill,
      darkText: stop.darkText,
    };
  });
}

export function classifyValue(
  value: number,
  classes: SteppedClass[]
): SteppedClass | null {
  if (value <= 0 || classes.length === 0) return null;
  for (const cls of classes) {
    if (value >= cls.min && value <= cls.max) return cls;
  }
  return classes[classes.length - 1];
}
