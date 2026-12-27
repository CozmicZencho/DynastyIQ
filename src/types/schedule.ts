/** Matches `src-tauri/src/models/schedule.rs` and `calendar.rs`. */
import type { CoachRole, Team } from "./dynasty";

export type GamePhase = "regular_season" | "conference_championship" | "bowl" | "playoff";
export type WeekKind = "regular_season" | "conference_championship" | "bowl";
export type Location = "home" | "away" | "neutral";
export type Outcome = "win" | "loss";

export interface CalendarWeek {
  week: number;
  label: string;
  kind: WeekKind;
}

export interface Season {
  id: number;
  dynastyId: number;
  year: number;
  dynastyYear: number;
  /** False in years of the game that skip Week 15 (Week 14 is followed by the conference championships). */
  hasWeek15: boolean;
}

export interface ScheduleGame {
  id: number;
  opponent: Team;
  location: Location;
  phase: GamePhase;
  name: string | null;
  teamRank: number | null;
  opponentRank: number | null;
  teamScore: number | null;
  opponentScore: number | null;
  /** Null until the game has been played. */
  outcome: Outcome | null;
  simulated: boolean;
  conferenceGame: boolean;
  hasStats: boolean;
  /** Quarter-by-quarter scores are recorded; they must add up to the final score. */
  hasPeriodScores: boolean;
  /** False for games after the coach was fired: shown, but not in the coach's record. */
  coached: boolean;
}

export interface ScheduleWeek {
  week: number;
  label: string;
  kind: WeekKind;
  game: ScheduleGame | null;
}

export interface Schedule {
  season: Season;
  /** The coach's team that season; null if the coach had no job. */
  team: Team | null;
  role: CoachRole | null;
  weeks: ScheduleWeek[];
  wins: number;
  losses: number;
}

/** One week of the schedule grid. No opponent means no game that week. */
export interface ScheduleRowInput {
  week: number;
  opponentId: number | null;
  location: Location;
  phase: GamePhase | null;
  name: string | null;
  teamRank: number | null;
  opponentRank: number | null;
  teamScore: number | null;
  opponentScore: number | null;
  simulated: boolean;
}
