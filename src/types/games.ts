/** Matches `src-tauri/src/models/game_page.rs` and `stats.rs`. */
import type { Team } from "./dynasty";
import type { ScheduleGame, Season } from "./schedule";

export type GameStatus = "scheduled" | "final";

/** One team's box score. Every statistic is optional: null means not recorded. */
export interface TeamGameStats {
  gameId: number;
  teamId: number;
  firstDowns: number | null;
  totalOffense: number | null;
  totalPlays: number | null;
  rushAttempts: number | null;
  rushYards: number | null;
  rushTds: number | null;
  completions: number | null;
  passAttempts: number | null;
  passTds: number | null;
  passingYards: number | null;
  thirdDownConversions: number | null;
  thirdDownAttempts: number | null;
  fourthDownConversions: number | null;
  fourthDownAttempts: number | null;
  twoPointConversions: number | null;
  twoPointAttempts: number | null;
  redZoneTds: number | null;
  redZoneFgs: number | null;
  redZonePct: number | null;
  turnovers: number | null;
  fumblesLost: number | null;
  interceptionsThrown: number | null;
  puntReturnYards: number | null;
  kickReturnYards: number | null;
  totalYards: number | null;
  punts: number | null;
  puntAverage: number | null;
  penalties: number | null;
  penaltyYards: number | null;
  timeOfPossessionSeconds: number | null;
}

export type StatKey = Exclude<keyof TeamGameStats, "gameId" | "teamId">;

export interface PeriodScore {
  teamId: number;
  /** 1–4 for quarters, 5 on for overtimes. */
  period: number;
  points: number;
}

export interface GamePage {
  season: Season;
  week: number;
  weekLabel: string;
  /** The coach's team in this game. */
  team: Team;
  game: ScheduleGame;
  status: GameStatus;
  overtimePeriods: number;
  /** Empty when not recorded. */
  teamPeriods: PeriodScore[];
  opponentPeriods: PeriodScore[];
  teamStats: TeamGameStats | null;
  opponentStats: TeamGameStats | null;
}

/** Both scores empty marks the game as not played yet. */
export interface GameScoreInput {
  teamScore: number | null;
  opponentScore: number | null;
  overtimePeriods: number;
  /** Points in each period, in order; null for a period not recorded. */
  teamPeriods: (number | null)[];
  opponentPeriods: (number | null)[];
}
