import type {
  Career,
  CareerDashboard,
  DynastyOverview,
  LeaveJobInput,
  NewJobInput,
  SeasonDeletion,
} from "@/types/career";
import type { Season } from "@/types/schedule";

import { invoke } from "./tauri";

/** The dynasty's coach's career, or null if the dynasty has no coach. */
export function getCareer(dynastyId: number): Promise<Career | null> {
  return invoke<Career | null>("get_career", { dynastyId });
}

/** Adds the next season with an empty schedule. */
export function advanceSeason(dynastyId: number): Promise<Season> {
  return invoke<Season>("advance_season", { dynastyId });
}

/** What deleting a season would remove; fails if it isn't the latest season or is the first. */
export function getSeasonDeletion(seasonId: number): Promise<SeasonDeletion> {
  return invoke<SeasonDeletion>("get_season_deletion", { seasonId });
}

/** Deletes the dynasty's latest season and everything recorded in it. */
export function deleteSeason(seasonId: number): Promise<SeasonDeletion> {
  return invoke<SeasonDeletion>("delete_season", { seasonId });
}

/** The coach is hired at the end of a season; the job starts in Week 0 of the next. */
export function recordNewJob(coachId: number, input: NewJobInput): Promise<Career> {
  return invoke<Career>("record_new_job", { coachId, input });
}

/** Ends the current job: fired (possibly mid-season), resigned, or retired. */
export function leaveJob(coachId: number, input: LeaveJobInput): Promise<Career> {
  return invoke<Career>("leave_job", { coachId, input });
}

export function undoJobChange(coachId: number): Promise<Career> {
  return invoke<Career>("undo_job_change", { coachId });
}

/** The coach's career broken down into jobs, seasons, and games; null if the dynasty has no coach. */
export function getDynastyOverview(dynastyId: number): Promise<DynastyOverview | null> {
  return invoke<DynastyOverview | null>("get_dynasty_overview", { dynastyId });
}

/** Records by role, school, season, and kind of game, and titles; null if the dynasty has no coach. */
export function getCareerDashboard(dynastyId: number): Promise<CareerDashboard | null> {
  return invoke<CareerDashboard | null>("get_career_dashboard", { dynastyId });
}
