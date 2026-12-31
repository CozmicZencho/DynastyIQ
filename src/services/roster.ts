import type { PlayerInput, RosterEntryInput, RosterImportRow, SeasonRoster } from "@/types/roster";
import type { TeamRatings } from "@/types/scouting";

import { invoke } from "./tauri";

/** The coach's team's roster for a season, and who could return from the season before. */
export function getRoster(seasonId: number): Promise<SeasonRoster> {
  return invoke<SeasonRoster>("get_roster", { seasonId });
}

/** Adds a player who is new to the dynasty. */
export function addRosterPlayer(seasonId: number, player: PlayerInput, entry: RosterEntryInput): Promise<SeasonRoster> {
  return invoke<SeasonRoster>("add_roster_player", { seasonId, player, entry });
}

/** Adds a returning player, or changes a player's roster entry. */
export function saveRosterEntry(seasonId: number, playerId: number, entry: RosterEntryInput): Promise<SeasonRoster> {
  return invoke<SeasonRoster>("save_roster_entry", { seasonId, playerId, entry });
}

export function renamePlayer(seasonId: number, playerId: number, player: PlayerInput): Promise<SeasonRoster> {
  return invoke<SeasonRoster>("rename_player", { seasonId, playerId, player });
}

/** Takes a player off a season's roster. */
export function removeRosterEntry(seasonId: number, entryId: number): Promise<SeasonRoster> {
  return invoke<SeasonRoster>("remove_roster_entry", { seasonId, entryId });
}

/**
 * Saves the rows of a roster read from screenshots, after review, and the team ratings read with them (a rating left
 * null keeps what was saved). Nothing is saved if any row is wrong.
 */
export function saveRosterImport(
  seasonId: number,
  rows: RosterImportRow[],
  ratings: TeamRatings = { overall: null, offense: null, defense: null },
): Promise<SeasonRoster> {
  return invoke<SeasonRoster>("save_roster_import", { seasonId, rows, ratings });
}

/** Sets the coach's team's overall, offense and defense ratings for a season; a null one is cleared. */
export function saveTeamRatings(seasonId: number, ratings: TeamRatings): Promise<SeasonRoster> {
  return invoke<SeasonRoster>("save_team_ratings", { seasonId, ratings });
}
