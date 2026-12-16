/** Matches `src-tauri/src/models/team_trends.rs`. */
import type { Team } from "./dynasty";

/** Where a season's value came from: the saved season totals, or the recorded games. */
export type TrendSource = "seasonTotals" | "games";

/** One per-game value of a season. */
export interface TrendValue {
  /** Per game; null when nothing recorded it. */
  value: number | null;
  /** Games it is worked out over. */
  games: number;
  /** Null with the value. */
  source: TrendSource | null;
}

export interface SeasonTrend {
  seasonId: number;
  year: number;
  /** The coach's team that season; null when the coach had no job. */
  team: Team | null;
  /** Coached games played to a final score. */
  wins: number;
  losses: number;
  points: TrendValue;
  pointsAllowed: TrendValue;
  yards: TrendValue;
  yardsAllowed: TrendValue;
  passYards: TrendValue;
  rushYards: TrendValue;
  /** Takeaways minus giveaways, per game. */
  turnoverMargin: TrendValue;
}

export interface TeamTrends {
  /** Oldest first. */
  seasons: SeasonTrend[];
}
