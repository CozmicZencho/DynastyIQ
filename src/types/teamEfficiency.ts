/** Matches `src-tauri/src/models/team_efficiency.rs`. */
import type { Team } from "./dynasty";

export type EfficiencyUnit = "yards" | "percent" | "perGame";

/** One axis of the profile, scored 0–100 against fixed benchmarks (higher is always better). */
export interface EfficiencyMeasure {
  key: string;
  label: string;
  /** How the value is worked out, in plain English. */
  description: string;
  unit: EfficiencyUnit;
  /** Null when no game had what it needs. */
  value: number | null;
  score: number | null;
  /** The value that scores 0. */
  worst: number;
  /** The value that scores 100. */
  best: number;
  /** Games that counted toward this measure. */
  games: number;
}

export interface TeamEfficiency {
  seasonId: number;
  year: number;
  /** The coach's team that season; null when the coach had no job. */
  team: Team | null;
  /** Games with the coach's team's box score recorded. */
  games: number;
  /** In the order the chart goes around. */
  measures: EfficiencyMeasure[];
}
