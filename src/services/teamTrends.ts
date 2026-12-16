import type { TeamTrends } from "@/types/teamTrends";

import { invoke } from "./tauri";

/** The coach's team's scoring, yards, and turnover margin, season by season. */
export function getTeamTrends(dynastyId: number): Promise<TeamTrends> {
  return invoke<TeamTrends>("get_team_trends", { dynastyId });
}
