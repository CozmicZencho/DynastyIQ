import type { SeasonTotals, TeamSeasonStats } from "@/types/seasonStats";

import { invoke } from "./tauri";

/** The coach's team's season totals; all empty until saved. */
export function getSeasonTotals(seasonId: number): Promise<SeasonTotals> {
  return invoke<SeasonTotals>("get_season_totals", { seasonId });
}

/** Saves the coach's team's season totals, replacing what was there. */
export function saveSeasonTotals(seasonId: number, stats: TeamSeasonStats): Promise<SeasonTotals> {
  return invoke<SeasonTotals>("save_season_totals", { seasonId, stats });
}
