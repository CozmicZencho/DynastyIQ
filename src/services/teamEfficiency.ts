import type { TeamEfficiency } from "@/types/teamEfficiency";

import { invoke } from "./tauri";

/** The coach's team's efficiency profile for a season, from the recorded box scores. */
export function getTeamEfficiency(seasonId: number): Promise<TeamEfficiency> {
  return invoke<TeamEfficiency>("get_team_efficiency", { seasonId });
}
