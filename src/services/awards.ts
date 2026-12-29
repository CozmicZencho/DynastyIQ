import type {
  AllAmericanListInput,
  AllAmericanTeam,
  PlayerAwardInput,
  SeasonAllAmericans,
  SeasonPlayerAwards,
} from "@/types/awards";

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

/** The individual awards the coach's players won in a season, Heisman first. */
export function getPlayerAwards(seasonId: number): Promise<SeasonPlayerAwards> {
  return invoke<SeasonPlayerAwards>("get_player_awards", { seasonId });
}

/** Saves a season's individual awards, replacing the ones saved before. */
export function savePlayerAwards(seasonId: number, awards: PlayerAwardInput[]): Promise<SeasonPlayerAwards> {
  return invoke<SeasonPlayerAwards>("save_player_awards", { seasonId, awards });
}
