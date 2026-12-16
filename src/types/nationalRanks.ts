/** Matches `src-tauri/src/models/national_ranks.rs` and `recognized_leaders.rs`. */
import type { Team } from "./dynasty";
import type { NameMatch, RecognizedScreen } from "./recognition";

/** A statistic players are ranked by nationally. Matches `NationalStat` and `NATIONAL_STATS` in `lib/nationalStats.ts`. */
export type NationalStat =
  | "passing_yards"
  | "passing_tds"
  | "rushing_yards"
  | "rushing_tds"
  | "receptions"
  | "receiving_yards"
  | "receiving_tds"
  | "tackles"
  | "tackles_for_loss"
  | "sacks"
  | "interceptions";

/** One of the coach's players' national rank in one statistic. */
export interface NationalRank {
  playerId: number;
  stat: NationalStat;
  rank: number;
}

/** A season's national ranks of the coach's players. */
export interface NationalRanks {
  seasonId: number;
  /** The coach's team that season; null when the coach had no job. */
  team: Team | null;
  /** By statistic, then rank. */
  ranks: NationalRank[];
}

/** One of the coach's players on a national list, as read from a screenshot. */
export interface RecognizedRank {
  stat: NationalStat;
  /** Counted from the top of the list; rows with the same value share a rank. */
  rank: number;
  screenName: string;
  position: string | null;
  player: NameMatch;
  /** The value ranked, as the screen shows it. */
  value: number | null;
  /** Things to check, as sentences. */
  issues: string[];
}

export interface RecognizedNationalRanks {
  screens: RecognizedScreen[];
  /** The statistics whose lists were read; applying the read replaces these statistics' ranks. */
  stats: NationalStat[];
  ranks: RecognizedRank[];
  notes: string[];
}
