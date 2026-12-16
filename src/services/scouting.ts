import type { ScoutedRoster, ScoutedRosterInput, ScoutedRosterSummary } from "@/types/scouting";

import { invoke } from "./tauri";

/** The teams with a roster saved for a season, other than yours. */
export function listScoutedRosters(seasonId: number): Promise<ScoutedRosterSummary[]> {
  return invoke<ScoutedRosterSummary[]>("list_scouted_rosters", { seasonId });
}

/** A team's roster for a season; empty when nothing is saved. */
export function getScoutedRoster(seasonId: number, teamId: number): Promise<ScoutedRoster> {
  return invoke<ScoutedRoster>("get_scouted_roster", { seasonId, teamId });
}

/** Saves a team's roster for a season whole, replacing the one saved before. */
export function saveScoutedRoster(seasonId: number, teamId: number, roster: ScoutedRosterInput): Promise<ScoutedRoster> {
  return invoke<ScoutedRoster>("save_scouted_roster", { seasonId, teamId, roster });
}

export function deleteScoutedRoster(seasonId: number, teamId: number): Promise<void> {
  return invoke<void>("delete_scouted_roster", { seasonId, teamId });
}
