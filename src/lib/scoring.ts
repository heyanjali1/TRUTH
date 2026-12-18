export interface ScoringWeightComponent {
  id: string;
  label: string;
  weight: number;
  tone: "darker" | "dark" | "primary" | "light";
}

/**
 * Authoritative weights matching scripts/pipeline/collect_scopus_demo.py
 * (0.45 h-index + 0.35 log-citations + 0.10 2021-2025 works + 0.10 capped CPP)
 */
export const SCOPUS_SCORING_WEIGHTS: readonly ScoringWeightComponent[] = [
  {
    id: "h_index",
    label: "Within-Field Calculated h-index Percentile",
    weight: 0.45,
    tone: "darker",
  },
  {
    id: "citations",
    label: "Within-Field Log(Citations) Percentile",
    weight: 0.35,
    tone: "dark",
  },
  {
    id: "recent_works",
    label: "2021–2025 Works Percentile",
    weight: 0.1,
    tone: "primary",
  },
  {
    id: "cpp",
    label: "Capped Citations/Paper Percentile",
    weight: 0.1,
    tone: "light",
  },
] as const;

/**
 * Authoritative weights matching scripts/pipeline/collect_india_researchers.py
 * (0.40 h-index + 0.35 log-citations + 0.15 5-yr velocity + 0.10 capped CPP)
 */
export const OPENALEX_SCORING_WEIGHTS: readonly ScoringWeightComponent[] = [
  {
    id: "h_index",
    label: "Within-Field h-index Percentile",
    weight: 0.4,
    tone: "darker",
  },
  {
    id: "citations",
    label: "Within-Field Log(Citations) Percentile",
    weight: 0.35,
    tone: "dark",
  },
  {
    id: "recent_velocity",
    label: "5-Year Citation Velocity Percentile",
    weight: 0.15,
    tone: "primary",
  },
  {
    id: "cpp",
    label: "Capped Citations/Paper Percentile",
    weight: 0.1,
    tone: "light",
  },
] as const;

export function getScoringWeights(
  dataSource?: string
): readonly ScoringWeightComponent[] {
  return dataSource === "Scopus"
    ? SCOPUS_SCORING_WEIGHTS
    : OPENALEX_SCORING_WEIGHTS;
}
