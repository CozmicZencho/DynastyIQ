/** Matches `src-tauri/src/models/team_efficiency.rs`. */
import type { Team } from "./dynasty";

/** `rating` is a passer rating; `rate` is a count per play (broken tackles per carry). */
export type EfficiencyUnit = "yards" | "percent" | "perGame" | "rating" | "rate";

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
  /** Each counted game with the coach's box score, in week order, for the game charts. */
  byGame: GameEfficiency[];
  /** Yards per play of a typical FBS team: where the game chart's quadrants split. */
  typicalYardsPerPlay: number;
  /** Advanced measures for the team and its opponents (`models/advanced_efficiency.rs`), in table order. */
  advanced: AdvancedMeasure[];
}

export type AdvancedGroup = "scoring" | "ballSecurity" | "possession" | "fieldPosition";

/** `hundredths` and `tenths` are decimals shown to two and one places. */
export type AdvancedUnit = "hundredths" | "tenths" | "percent";

/** One advanced measure, for the coach's team and for its opponents (the defense's side). */
export interface AdvancedMeasure {
  key: string;
  group: AdvancedGroup;
  label: string;
  description: string;
  unit: AdvancedUnit;
  /** For the side that has the value; null for a style (tempo). The opponents' value reads the other way. */
  higherIsBetter: boolean | null;
  /** Null when no game had what it needs. */
  value: number | null;
  games: number;
  allowed: number | null;
  allowedGames: number;
}

/** One game: yards per play both ways, and the eight measures scored from that game alone. */
export interface GameEfficiency {
  gameId: number;
  week: number;
  /** "Week 3", "Conference Championship", "Bowl Week 1". */
  weekLabel: string;
  opponent: Team;
  /** From the coach's side; null until the game is played. */
  teamScore: number | null;
  opponentScore: number | null;
  /** Null when not recorded. */
  yardsPerPlay: number | null;
  /** Null without the opponent's box score. */
  yardsPerPlayAllowed: number | null;
  measures: EfficiencyMeasure[];
}
