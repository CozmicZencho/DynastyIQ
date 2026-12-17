import type { OffensiveIdentity, SeasonSituations } from "@/types/situations";

import { invoke } from "./tauri";

/** The coach's team's record and play in each kind of game, by quarter, and on third and fourth down. */
export function getSituations(seasonId: number): Promise<SeasonSituations> {
  return invoke<SeasonSituations>("get_situations", { seasonId });
}

/** How much the coach's team ran and passed, season by season. */
export function getOffensiveIdentity(dynastyId: number): Promise<OffensiveIdentity> {
  return invoke<OffensiveIdentity>("get_offensive_identity", { dynastyId });
}
