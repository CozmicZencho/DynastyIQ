import type { PlayerProfiles } from "@/types/playerProfiles";

import { invoke } from "./tauri";

/** The coach's team's quarterback, running back, and receiver profiles for a season. */
export function getPlayerProfiles(seasonId: number): Promise<PlayerProfiles> {
  return invoke<PlayerProfiles>("get_player_profiles", { seasonId });
}
