/** Matches `src-tauri/src/models/player.rs`. */
import type { Team } from "./dynasty";
import type { Season } from "./schedule";

export type ClassYear = "FR" | "SO" | "JR" | "SR";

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
}
