/** Matches `src-tauri/src/models/season_stats.rs`. */
import type { Team } from "./dynasty";
import type { ReturningPlayer, RosterEntry } from "./roster";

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
  /** Players' season totals; empty until saved. */
  players: SeasonPlayerLines;
  /** What the recorded game lines add up to for each player; `games` counts the lines. Defense is empty. */
  gameTotals: SeasonPlayerLines;
  /** What the team's recorded games add up to; `games` counts games with a final score. Sacks are always null. */
  teamGameTotals: TeamSeasonStats;
  /** That season's roster, to choose players from. */
  roster: RosterEntry[];
  /** Last season's players not on this roster yet. */
  returning: ReturningPlayer[];
}

/** The season player tables. Matches `SEASON_CATEGORIES` in `src-tauri/src/models/season_players.rs`. */
export type SeasonCategory = "passing" | "rushing" | "receiving" | "defense";

/** One player's season line in one category, keyed like the columns in `seasonPlayerColumns.ts`. */
export interface SeasonPlayerLine {
  playerId: number;
  values: Record<string, number | null>;
}

export type SeasonPlayerLines = Record<SeasonCategory, SeasonPlayerLine[]>;
