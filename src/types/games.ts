/** Matches `src-tauri/src/models/game_page.rs` and `stats.rs`. */
import type { Team } from "./dynasty";
import type { ReturningPlayer, RosterEntry } from "./roster";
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
  /** Your team's player lines. */
  passing: PassingLine[];
  rushing: RushingLine[];
  receiving: ReceivingLine[];
  /** That season's roster, to choose players from. */
  roster: RosterEntry[];
  /** Last season's players not on this roster yet. */
  returning: ReturningPlayer[];
  /** Statistics that don't agree, to review. Never blocks saving. */
  checks: StatCheck[];
  /** Your other games against this opponent, oldest first. */
  meetings: Meeting[];
}

export interface StatCheck {
  area: "box_score" | StatCategory;
  /** Whose statistics: your team's or the opponent's. */
  side: "team" | "opponent";
  /** The statistic, as the box score or player line names it (for example "totalOffense"). */
  field: string;
  message: string;
}

/** Another game against the same opponent, from your team's side then. */
export interface Meeting {
  year: number;
  weekLabel: string;
  /** Your team in that game; it changes when the coach changes jobs. */
  team: Team;
  game: ScheduleGame;
}

export type StatCategory = "passing" | "rushing" | "receiving";

interface LineBase {
  gameId: number;
  playerId: number;
  teamId: number;
}

export interface PassingLine extends LineBase {
  rating: number | null;
  yards: number | null;
  tds: number | null;
  interceptions: number | null;
  long: number | null;
  sacks: number | null;
  completions: number | null;
  attempts: number | null;
}

export interface RushingLine extends LineBase {
  carries: number | null;
  yards: number | null;
  tds: number | null;
  fumbles: number | null;
  brokenTackles: number | null;
  yardsAfterContact: number | null;
  long: number | null;
  runs20Plus: number | null;
}

export interface ReceivingLine extends LineBase {
  receptions: number | null;
  yards: number | null;
  tds: number | null;
  runAfterCatch: number | null;
  long: number | null;
  drops: number | null;
}

/** A line as sent: the player and any statistics. The game and team are filled in by the backend. */
export type PlayerLineInput = { playerId: number } & Record<string, number | null>;

/** Saving replaces every line already recorded; a line with no statistics is left out. */
export type PlayerLinesInput = Record<StatCategory, PlayerLineInput[]>;

/** Both scores empty marks the game as not played yet. */
export interface GameScoreInput {
  teamScore: number | null;
  opponentScore: number | null;
  overtimePeriods: number;
  /** Points in each period, in order; null for a period not recorded. */
  teamPeriods: (number | null)[];
  opponentPeriods: (number | null)[];
  /** Each team's Top 25 rank going into the game; null means unranked. */
  teamRank: number | null;
  opponentRank: number | null;
}
