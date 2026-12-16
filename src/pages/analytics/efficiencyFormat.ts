import type { EfficiencyUnit } from "@/types/teamEfficiency";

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
