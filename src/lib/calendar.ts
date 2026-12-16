import type { Season } from "@/types/schedule";

/** The week some years of the game skip; see `Season.hasWeek15`. */
export const WEEK_15 = 15;

/** Whether a week is shown: Week 15 is left out of a season that skips it, unless it has a game. */
export function weekShown(season: Season, week: number, hasGame: boolean): boolean {
  return week !== WEEK_15 || season.hasWeek15 || hasGame;
}
