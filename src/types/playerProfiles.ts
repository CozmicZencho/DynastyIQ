/** Matches `src-tauri/src/models/player_profiles.rs`. */
import type { Team } from "./dynasty";
import type { EfficiencyMeasure } from "./teamEfficiency";

/** One axis of a player's radar. `games` counts the game lines used; 0 when from season totals. */
export interface PlayerMeasure extends EfficiencyMeasure {
  /** The value came from the saved season totals, not from summed game lines. */
  fromSeasonTotals: boolean;
}

/** One player's radar in one category. */
export interface PlayerProfile {
  playerId: number;
  firstName: string | null;
  lastName: string;
  /** The roster position that season, or the player's usual one. */
  position: string | null;
  /** Pass attempts, carries, or catches. */
  volume: number;
  /** Five measures, in the order the chart goes around. */
  measures: PlayerMeasure[];
}

/** A season's player profiles for the coach's team; each list is by volume, most first. */
export interface PlayerProfiles {
  seasonId: number;
  year: number;
  /** Null when the coach had no team that season. */
  team: Team | null;
  quarterbacks: PlayerProfile[];
  runningBacks: PlayerProfile[];
  receivers: PlayerProfile[];
}
