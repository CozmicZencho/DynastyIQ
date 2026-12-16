/** Matches `src-tauri/src/models/records_book.rs`. */
import type { Team } from "./dynasty";
import type { Location, Outcome } from "./schedule";

export type RecordFormat = "count" | "decimal" | "rank" | "signed";

export interface RecordPlayer {
  id: number;
  firstName: string | null;
  lastName: string;
  position: string | null;
}

/** The game a single-game record was set in, from the coach's team's side. */
export interface RecordGame {
  id: number;
  weekLabel: string;
  opponent: Team;
  location: Location;
  teamScore: number | null;
  opponentScore: number | null;
  opponentRank: number | null;
  outcome: Outcome | null;
}

export interface RecordEntry {
  /** 1 for the record itself; tied values share a rank. */
  rank: number;
  value: number;
  /** The season, or the first season of a career or streak. */
  year: number;
  /** The last season of a career or streak, when it differs from `year`. */
  lastYear: number | null;
  school: Team;
  player: RecordPlayer | null;
  game: RecordGame | null;
  /** Where the value came from, when it isn't plain. */
  note: string | null;
}

export interface RecordCategory {
  key: string;
  label: string;
  format: RecordFormat;
  lowerIsBetter: boolean;
  /** Best first: at most five, more when tied for fifth. */
  entries: RecordEntry[];
}

export interface RecordSection {
  key: string;
  title: string;
  records: RecordCategory[];
}

export interface RecordsBook {
  /** The program shown; null for the coach's whole career. */
  school: Team | null;
  /** Every school the coach has coached, in order. */
  schools: Team[];
  seasons: number;
  games: number;
  sections: RecordSection[];
}
