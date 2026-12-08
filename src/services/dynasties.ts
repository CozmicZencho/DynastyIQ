import type { DynastyInput, DynastySummary, FbsTeam, StartDynastyInput } from "@/types/dynasty";

import { invoke } from "./tauri";

/** The teams a dynasty can be started with, grouped by conference in the order given. */
export function listFbsTeams(): Promise<FbsTeam[]> {
  return invoke<FbsTeam[]>("list_fbs_teams");
}

/** Every dynasty, most recently used first. */
export function listDynasties(): Promise<DynastySummary[]> {
  return invoke<DynastySummary[]>("list_dynasties");
}

/** Creates the dynasty with all FBS teams, its first season, the coach, and the coach's first job. */
export function startDynasty(input: StartDynastyInput): Promise<DynastySummary> {
  return invoke<DynastySummary>("start_dynasty", { input });
}

/** Marks a dynasty as the one in use. */
export function selectDynasty(id: number): Promise<DynastySummary> {
  return invoke<DynastySummary>("select_dynasty", { id });
}

export function updateDynasty(id: number, input: DynastyInput): Promise<DynastySummary> {
  return invoke<DynastySummary>("update_dynasty", { id, input });
}

/** Deletes a dynasty and everything in it. */
export function deleteDynasty(id: number): Promise<void> {
  return invoke<void>("delete_dynasty", { id });
}
