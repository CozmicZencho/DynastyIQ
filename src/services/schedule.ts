import type { Team } from "@/types/dynasty";
import type { CalendarWeek, Schedule, ScheduleRowInput, Season } from "@/types/schedule";

import { invoke } from "./tauri";

/** A dynasty's seasons, oldest first. */
export function listSeasons(dynastyId: number): Promise<Season[]> {
  return invoke<Season[]>("list_seasons", { dynastyId });
}

/** A dynasty's teams by school name, including the generic FCS opponent. */
export function listTeams(dynastyId: number): Promise<Team[]> {
  return invoke<Team[]>("list_teams", { dynastyId });
}

export function getSchedule(seasonId: number): Promise<Schedule> {
  return invoke<Schedule>("get_schedule", { seasonId });
}

/**
 * Saves the grid. A row without an opponent removes that week's game; weeks not sent are kept.
 * `hasWeek15`, when given, records whether the season has a Week 15. A game whose opponent changes keeps its box
 * score. `discard` is set once the user confirmed removing games with statistics or clearing quarter scores; without
 * it the backend refuses those changes.
 */
export function saveSchedule(
  seasonId: number,
  rows: ScheduleRowInput[],
  hasWeek15?: boolean,
  discard = false,
): Promise<Schedule> {
  return invoke<Schedule>("save_schedule", { seasonId, rows, hasWeek15: hasWeek15 ?? null, discard });
}

/** The weeks of a season with the names the game uses. */
export function getSeasonCalendar(): Promise<CalendarWeek[]> {
  return invoke<CalendarWeek[]>("get_season_calendar");
}
