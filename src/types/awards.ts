/** Matches `src-tauri/src/models/all_americans.rs` and `recognized_all_americans.rs`. */
import type { Team } from "./dynasty";
import type { RecognizedScreen } from "./recognition";
import type { ClassYear } from "./roster";

/** Which All-American team a list is, as the screen's right-hand label shows it. */
export type AllAmericanTeam = "first" | "second" | "freshman" | "preseason_first" | "preseason_second";

export interface AllAmericanRowInput {
  position: string;
  /** The full name the screen shows ("Alex Lopez"). */
  name: string;
  /** The team's rank as the screen showed it. */
  rank: number | null;
  classYear: ClassYear | null;
  redshirted: boolean;
}

/** A whole list of the coach's players to save: replaces the season's list with the same scope and team. */
export interface AllAmericanListInput {
  seasonId: number;
  /** "National" or a conference. */
  scope: string;
  team: AllAmericanTeam;
  rows: AllAmericanRowInput[];
}

export interface AllAmerican {
  id: number;
  position: string;
  name: string;
  rank: number | null;
  classYear: ClassYear | null;
  redshirted: boolean;
}

export interface AllAmericanList {
  scope: string;
  team: AllAmericanTeam;
  /** In the game's position order. */
  rows: AllAmerican[];
}

/** A season's lists of the coach's players: National first, then conferences by name. */
export interface SeasonAllAmericans {
  seasonId: number;
  /** The coach's team that season; null when the coach had no team. */
  team: Team | null;
  lists: AllAmericanList[];
}

export interface RecognizedAllAmericanRow {
  row: AllAmericanRowInput;
  /** The school as the screen showed it. */
  schoolShown: string | null;
  /** The school didn't match any team, so the player may not be the coach's. */
  schoolUnmatched: boolean;
  /** How sure the reader was of each value, keyed like `row`. */
  confidence: Partial<Record<string, number>>;
  /** Values to check; `field` is null for the whole row. */
  issues: { field: string | null; message: string }[];
}

export interface RecognizedAllAmericanList {
  /** "National" or a conference; null when not read. */
  scope: string | null;
  scopeShown: string | null;
  team: AllAmericanTeam | null;
  rows: RecognizedAllAmericanRow[];
  issues: string[];
}

export interface RecognizedAllAmericans {
  screens: RecognizedScreen[];
  lists: RecognizedAllAmericanList[];
}

/** Matches `src-tauri/src/models/player_awards.rs`. An award to save, and which of the coach's players won it. */
export interface PlayerAwardInput {
  /** A key from `AWARDS` in `lib/playerAwards.ts`. */
  award: string;
  playerId: number;
}

/** A saved individual award, with the winner's name as the roster has it. */
export interface PlayerAward {
  award: string;
  playerId: number;
  firstName: string | null;
  lastName: string;
  /** The player's position that season, else their usual one. */
  position: string | null;
}

/** A season's individual awards won by the coach's players, Heisman first. */
export interface SeasonPlayerAwards {
  seasonId: number;
  /** The coach's team that season; null when the coach had no team. */
  team: Team | null;
  awards: PlayerAward[];
}
