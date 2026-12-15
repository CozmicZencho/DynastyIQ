/** Matches `src-tauri/src/models/season_stats.rs`. */
import type { Team } from "./dynasty";

/** Your team's totals for one season, as the game's season tables show them. Every value is optional. */
export interface TeamSeasonStats {
  games: number | null;
  points: number | null;
  totalYards: number | null;
  passYards: number | null;
  passTds: number | null;
  rushYards: number | null;
  rushTds: number | null;
  firstDowns: number | null;
  pointsAllowed: number | null;
  yardsAllowed: number | null;
  passYardsAllowed: number | null;
  rushYardsAllowed: number | null;
  sacks: number | null;
  interceptionsThrown: number | null;
  fumblesLost: number | null;
  interceptions: number | null;
  fumblesRecovered: number | null;
}

export type SeasonStatField = keyof TeamSeasonStats;

export interface SeasonTotals {
  seasonId: number;
  /** The coach's team that season; null when the coach had no job. */
  team: Team | null;
  /** All null until saved. */
  stats: TeamSeasonStats;
}
