import type { PlayerInput, RosterEntryInput, RosterImportRow, SeasonRoster } from "@/types/roster";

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

/** Saves the rows of a roster read from screenshots, after review. Nothing is saved if any row is wrong. */
export function saveRosterImport(seasonId: number, rows: RosterImportRow[]): Promise<SeasonRoster> {
  return invoke<SeasonRoster>("save_roster_import", { seasonId, rows });
}
