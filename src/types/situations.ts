/** Matches `src-tauri/src/models/situations.rs`. */
import type { Record } from "./career";
import type { Team } from "./dynasty";

export type SplitKind =
  | "all"
  | "home"
  | "away"
  | "neutral"
  | "conference"
  | "nonConference"
  | "vsRanked"
  | "vsTop10"
  | "vsUnranked"
  | "close"
  | "clear"
  | "blowout"
  | "overtime"
  | "postseason";

/** Made out of tried, summed over the games that recorded both. */
export interface Conversions {
  made: number;
  attempts: number;
  games: number;
}

export interface SplitLine {
  kind: SplitKind;
  record: Record;
  /** Per game. */
  points: number | null;
  pointsAllowed: number | null;
  yardsPerPlay: number | null;
  yardsPerPlayAllowed: number | null;
  /** 0 to 100. */
  thirdDown: number | null;
  /** Takeaways minus giveaways per game. */
  turnoverMargin: number | null;
  /** Games with the coach's team's box score. */
  boxScores: number;
}

export interface PeriodLine {
  /** "Q1" to "Q4", or "OT". */
  label: string;
  points: number | null;
  pointsAllowed: number | null;
  games: number;
}

export type Moment = "halftime" | "afterThird";
export type Standing = "leading" | "tied" | "trailing";

export interface StandingLine {
  moment: Moment;
  standing: Standing;
  record: Record;
}

export interface Downs {
  thirdDown: Conversions;
  fourthDown: Conversions;
  twoPoint: Conversions;
  thirdDownAllowed: Conversions;
  fourthDownAllowed: Conversions;
  twoPointAllowed: Conversions;
}

export interface SeasonSituations {
  seasonId: number;
  year: number;
  /** Null when the coach had no job. */
  team: Team | null;
  /** Coached games played to a final score. */
  games: number;
  /** Without a rank entered, the ranked splits are left out. */
  ranksRecorded: boolean;
  /** Splits without a game are left out. */
  splits: SplitLine[];
  periods: PeriodLine[];
  standings: StandingLine[];
  downs: Downs;
  closeMargin: number;
  blowoutMargin: number;
}

export type OffenseStyle = "runFirst" | "balanced" | "passFirst";

export interface SeasonIdentity {
  seasonId: number;
  year: number;
  team: Team | null;
  games: number;
  rushPlays: number;
  passPlays: number;
  rushYards: number;
  passYards: number;
  rushTds: number;
  passTds: number;
  /** 0 to 100. */
  runShare: number | null;
  runYardShare: number | null;
  yardsPerCarry: number | null;
  yardsPerAttempt: number | null;
  playsPerGame: number | null;
  /** Seconds per game. */
  possessionSeconds: number | null;
  style: OffenseStyle | null;
}

export interface OffensiveIdentity {
  /** Oldest first. */
  seasons: SeasonIdentity[];
  runFirstShare: number;
  passFirstShare: number;
}
