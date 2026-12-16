/** Matches `src-tauri/src/models/career.rs`. */
import type { Coach, CoachRole, Team } from "./dynasty";
import type { TeamSeasonRank } from "./rankings";
import type { GamePhase, Outcome, Schedule, Season } from "./schedule";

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

/** Matches `src-tauri/src/models/career_dashboard.rs`. */
export interface CareerSplits {
  overall: Record;
  /** Games against teams in the coach's team's conference, as the schedule counts them. */
  conference: Record;
  regularSeason: Record;
  conferenceChampionship: Record;
  bowl: Record;
  playoff: Record;
  /** Against teams ranked in the Top 25 at kickoff. */
  vsRanked: Record;
  vsTop10: Record;
  home: Record;
  away: Record;
  neutral: Record;
  /** Some coached game has a rank entered for either team. Without one, the ranked records say nothing. */
  ranksRecorded: boolean;
}

export interface RoleRecord {
  role: CoachRole;
  seasons: number;
  record: Record;
  conferenceTitles: number;
  nationalTitles: number;
}

export interface SchoolRecord {
  team: Team;
  /** In the order they were held. */
  roles: CoachRole[];
  firstYear: number;
  /** Null while the coach still works there. */
  lastYear: number | null;
  seasons: number;
  record: Record;
  conferenceTitles: number;
  nationalTitles: number;
}

export interface CoachingSeason {
  seasonId: number;
  year: number;
  team: Team;
  role: CoachRole;
  record: Record;
  conferenceRecord: Record;
  /** The first poll with a recorded final rank; a null `rank` means unranked. */
  finalRank: TeamSeasonRank | null;
  conferenceTitle: boolean;
  /** Won the playoff final: the bracket's winner, or with none entered, a won playoff game in Bowl Week 4. */
  nationalTitle: boolean;
  /** Fired or resigned during this season. */
  leftDuringSeason: boolean;
}

export interface PostseasonGame {
  gameId: number;
  year: number;
  team: Team;
  role: CoachRole;
  phase: GamePhase;
  name: string | null;
  opponent: Team;
  teamRank: number | null;
  opponentRank: number | null;
  teamScore: number | null;
  opponentScore: number | null;
  outcome: Outcome | null;
}

export interface CareerDashboard {
  coach: Coach;
  splits: CareerSplits;
  byRole: RoleRecord[];
  bySchool: SchoolRecord[];
  /** Oldest first. */
  seasons: CoachingSeason[];
  /** Oldest first. */
  postseason: PostseasonGame[];
}

/** What deleting a season removes, shown before the user confirms. Only the latest season, never the first. */
export interface SeasonDeletion {
  season: Season;
  /** Games on the schedule, played or not, with their box scores and player lines. */
  games: number;
  /** Players on that season's rosters. */
  rosterPlayers: number;
  /** Of those, players in no other season, who are removed from the dynasty. */
  playersRemoved: number;
  polls: number;
  /** Players on All-American lists. */
  allAmericans: number;
  playoff: boolean;
  seasonTotals: boolean;
  /** Other teams' rosters kept for scouting. */
  scoutedRosters: number;
  /** How the coach's jobs change, in words. */
  jobChanges: string[];
}
