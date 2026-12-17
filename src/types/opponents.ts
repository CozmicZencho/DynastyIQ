/** Matches `src-tauri/src/models/opponents.rs`. */
import type { Record } from "./career";
import type { CoachRole, Team } from "./dynasty";
import type { GamePhase, Location, Outcome } from "./schedule";
import type { ScoutedPlayer, TeamRatings } from "./scouting";

/** One game against an opponent, from the coach's side. */
export interface OpponentMeeting {
  gameId: number;
  seasonId: number;
  year: number;
  week: number;
  weekLabel: string;
  /** The coach's team in that game. */
  team: Team;
  role: CoachRole | null;
  location: Location;
  phase: GamePhase;
  name: string | null;
  teamRank: number | null;
  opponentRank: number | null;
  teamScore: number | null;
  opponentScore: number | null;
  /** Null until the game has been played. */
  outcome: Outcome | null;
  /** False for games after the coach was fired: shown, never counted. */
  coached: boolean;
  hasStats: boolean;
}

export interface Streak {
  outcome: Outcome;
  games: number;
}

/** A record against one team, from played games the coach coached. */
export interface Series {
  record: Record;
  pointsFor: number;
  pointsAgainst: number;
  streak: Streak | null;
  longestWinStreak: number;
  firstMeeting: OpponentMeeting | null;
  lastMeeting: OpponentMeeting | null;
  nextMeeting: OpponentMeeting | null;
  biggestWin: OpponentMeeting | null;
  biggestLoss: OpponentMeeting | null;
}

export interface OpponentSummary {
  opponent: Team;
  series: Series;
  /** Every game on the schedule against them, played or not. */
  meetings: number;
  rivalries: string[];
}

/** One of the coach's schools against its rival. */
export interface RivalrySeries {
  name: string;
  team: Team;
  /** Null when the dynasty has no team by that name. */
  opponent: Team | null;
  opponentName: string;
  /** The coach's latest school. */
  current: boolean;
  series: Series;
}

export interface Opponents {
  rivalries: RivalrySeries[];
  opponents: OpponentSummary[];
}

export interface OpponentScouting {
  seasonId: number;
  year: number;
  ratings: TeamRatings;
  /** The best players by overall. */
  players: ScoutedPlayer[];
  rosterSize: number;
}

export interface OpponentAverages {
  games: number;
  yardsFor: number | null;
  yardsAgainst: number | null;
  turnoverGames: number;
  /** Takeaways minus giveaways, per game. */
  turnoverMargin: number | null;
}

export interface SchoolSeries {
  team: Team;
  record: Record;
}

export interface OpponentReport {
  opponent: Team;
  series: Series;
  /** Oldest first. */
  meetings: OpponentMeeting[];
  bySchool: SchoolSeries[];
  rivalries: RivalrySeries[];
  averages: OpponentAverages;
  scouting: OpponentScouting | null;
}
