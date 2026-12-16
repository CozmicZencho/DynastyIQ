import type { AllAmericanListInput, AllAmericanTeam, SeasonAllAmericans } from "@/types/awards";

import { invoke } from "./tauri";

/** A season's All-American lists, with the coach's own players marked. */
export function getAllAmericans(seasonId: number): Promise<SeasonAllAmericans> {
  return invoke<SeasonAllAmericans>("get_all_americans", { seasonId });
}

/** Saves one list, replacing the season's list with the same scope and team. */
export function saveAllAmericanList(list: AllAmericanListInput): Promise<SeasonAllAmericans> {
  return invoke<SeasonAllAmericans>("save_all_american_list", { list });
}

export function deleteAllAmericanList(
  seasonId: number,
  scope: string,
  team: AllAmericanTeam,
): Promise<SeasonAllAmericans> {
  return invoke<SeasonAllAmericans>("delete_all_american_list", { seasonId, scope, team });
}
