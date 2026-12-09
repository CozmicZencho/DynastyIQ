/** Matches `src-tauri/src/models/career.rs`. */
import type { Coach, CoachRole, Team } from "./dynasty";
import type { TeamSeasonRank } from "./rankings";
import type { Schedule } from "./schedule";

export type StintEndReason = "hired_away" | "promoted" | "fired" | "resigned" | "retired";
export type LeaveReason = "fired" | "resigned" | "retired";

export interface CoachingStint {
  id: number;
  coachId: number;
  teamId: number;
  role: CoachRole;
  startSeasonId: number;
  startWeek: number;
  endSeasonId: number | null;
  endWeek: number | null;
  endReason: StintEndReason | null;
  startYear: number;
  endYear: number | null;
}

export interface Record {
  wins: number;
  losses: number;
}

export interface CareerJob {
  stint: CoachingStint;
  team: Team;
  record: Record;
}

export interface Career {
  coach: Coach;
  /** Oldest first. */
  jobs: CareerJob[];
  record: Record;
  /** What "undo" would undo, in words; null when there is nothing to undo. */
  lastChange: string | null;
}

export interface NewJobInput {
  hiredInSeasonId: number;
  teamId: number;
  role: CoachRole;
}

export interface LeaveJobInput {
  seasonId: number;
  week: number;
  reason: LeaveReason;
}

/** One season in the dynasty overview. */
export interface OverviewSeason {
  schedule: Schedule;
  /** The coach's team's recorded preseason and final ranks. */
  ranks: TeamSeasonRank[];
}

/** A stretch of seasons at one job, or without a job (`job` is null). */
export interface OverviewJob {
  job: CareerJob | null;
  /** Oldest first. */
  seasons: OverviewSeason[];
}

export interface DynastyOverview {
  coach: Coach;
  record: Record;
  /** Oldest first. */
  jobs: OverviewJob[];
}
