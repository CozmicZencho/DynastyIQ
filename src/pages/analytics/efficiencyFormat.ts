import type { AdvancedGroup, AdvancedMeasure, AdvancedUnit, EfficiencyUnit } from "@/types/teamEfficiency";

/** "7.4 yds", "42.1%", "+0.8", "152.3" (rating), "0.24" (rate), or "—" when not recorded. Calculated for display, never stored. */
export function measureText(value: number | null, unit: EfficiencyUnit): string {
  if (value === null) return "—";
  switch (unit) {
    case "yards":
      return `${value.toFixed(1)} yds`;
    case "percent":
      return `${value.toFixed(1)}%`;
    case "perGame":
      return `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)}`;
    case "rating":
      return value.toFixed(1);
    case "rate":
      return value.toFixed(2);
  }
}

/** The 0–100 score, rounded, or "—". */
export function scoreText(score: number | null): string {
  return score === null ? "—" : String(Math.round(score));
}

/** The value is past the benchmark that scores 100 (more than 10.0 yards per attempt, say): the score stops at 100. */
export function beyondBest(measure: { value: number | null; worst: number; best: number }): boolean {
  if (measure.value === null) return false;
  return measure.best > measure.worst ? measure.value > measure.best : measure.value < measure.best;
}

export const ADVANCED_GROUP_LABELS: Record<AdvancedGroup, string> = {
  scoring: "Scoring",
  ballSecurity: "Ball security",
  possession: "Possession",
  fieldPosition: "Field position and discipline",
};

/** "0.42", "12.8", "38%", or "—". */
export function advancedText(value: number | null, unit: AdvancedUnit): string {
  if (value === null) return "—";
  switch (unit) {
    case "hundredths":
      return value.toFixed(2);
    case "tenths":
      return value.toFixed(1);
    case "percent":
      return `${Math.round(value)}%`;
  }
}

/** The value rounded as shown, so values that read the same never show an edge. */
function shown(value: number, unit: AdvancedUnit): number {
  return unit === "hundredths" ? Math.round(value * 100) : unit === "tenths" ? Math.round(value * 10) : Math.round(value);
}

/** Who has the edge on a measure: the coach's team, its opponents, or neither (a tie, a style, or a value missing). */
export function advancedEdge(m: AdvancedMeasure): "team" | "opponents" | null {
  if (m.higherIsBetter === null || m.value === null || m.allowed === null) return null;
  const ours = shown(m.value, m.unit);
  const theirs = shown(m.allowed, m.unit);
  if (ours === theirs) return null;
  return ours > theirs === m.higherIsBetter ? "team" : "opponents";
}

/** The gap between the team and its opponents, in the team's favor when positive: "+0.12", "−4 pts", or "—". */
export function advancedEdgeText(m: AdvancedMeasure): string {
  const edge = advancedEdge(m);
  if (m.higherIsBetter === null || m.value === null || m.allowed === null) return "—";
  if (edge === null) return "Even";
  const gap = Math.abs(m.value - m.allowed);
  const sign = edge === "team" ? "+" : "−";
  if (m.unit === "percent") return `${sign}${Math.round(gap)} pts`;
  return `${sign}${gap.toFixed(m.unit === "hundredths" ? 2 : 1)}`;
}
