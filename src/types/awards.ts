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
  schoolId: number | null;
  /** The school's rank as the screen showed it. */
  rank: number | null;
  classYear: ClassYear | null;
  redshirted: boolean;
}

/** A whole list to save: replaces the season's list with the same scope and team. */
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
  school: Team;
  rank: number | null;
  classYear: ClassYear | null;
  redshirted: boolean;
  /** The player plays for the coach's team that season. */
  own: boolean;
}

export interface AllAmericanList {
  scope: string;
  team: AllAmericanTeam;
  /** In the game's position order. */
  rows: AllAmerican[];
}

/** A season's lists: National first, then conferences by name. */
export interface SeasonAllAmericans {
  seasonId: number;
  /** The coach's team that season, whose players are marked. */
  team: Team | null;
  lists: AllAmericanList[];
}

export interface RecognizedAllAmericanRow {
  /** The row read; `schoolId` is null when the school wasn't matched. */
  row: AllAmericanRowInput;
  /** The school as the screen showed it. */
  schoolShown: string | null;
  own: boolean;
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
