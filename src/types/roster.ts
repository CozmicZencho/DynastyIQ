/** Matches `src-tauri/src/models/player.rs`. */
import type { Team } from "./dynasty";
import type { Season } from "./schedule";
import type { TeamRatings } from "./scouting";

export type ClassYear = "FR" | "SO" | "JR" | "SR";

/** How fast a player develops, as the roster's DEV icon shows it. Matches `DevTrait` in `models/enums.rs`. */
export type DevTrait = "normal" | "impact" | "star" | "elite";

export interface RosterEntry {
  id: number;
  playerId: number;
  teamSeasonId: number;
  jerseyNumber: number | null;
  classYear: ClassYear | null;
  /** This is the season the player sits out to save a year of eligibility. */
  redshirting: boolean;
  /** The player already used their redshirt; the class shows "(RS)". */
  redshirted: boolean;
  position: string | null;
  overall: number | null;
  /** NIL paid to the player this season, as the roster's NIL column shows it. */
  nil: number | null;
  devTrait: DevTrait | null;
  firstName: string | null;
  lastName: string;
}

export interface RosterEntryInput {
  jerseyNumber: number | null;
  classYear: ClassYear | null;
  redshirting: boolean;
  redshirted: boolean;
  position: string | null;
  overall: number | null;
  nil: number | null;
  devTrait: DevTrait | null;
}

export interface PlayerInput {
  firstName: string | null;
  lastName: string;
  position: string | null;
}

export interface ReturningPlayer {
  /** The player's entry on last season's roster. */
  lastSeason: RosterEntry;
  /** The suggested entry for this season: one class up, or "(RS)" after a redshirt year. */
  suggested: RosterEntryInput;
}

export interface SeasonRoster {
  season: Season;
  /** The coach's team that season; null if the coach had no job. */
  team: Team | null;
  players: RosterEntry[];
  returning: ReturningPlayer[];
  /** The team's overall, offense and defense ratings that season; each null until saved. */
  ratings: TeamRatings;
}

/** One row of a roster read from screenshots, to save: a player already in the dynasty, or a new one. */
export interface RosterImportRow {
  playerId: number | null;
  player: PlayerInput | null;
  entry: RosterEntryInput;
}
