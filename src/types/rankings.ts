/** Matches `src-tauri/src/models/poll.rs` and `playoff.rs`. */
import type { Team } from "./dynasty";
import type { Season } from "./schedule";

export type Poll = "ap" | "coaches" | "cfp";
export type RankMoment = "preseason" | "final";
export type PlayoffRound = "first_round" | "quarterfinal" | "semifinal" | "championship";

export interface TrackedPoll {
  poll: Poll;
  /** Whether the whole final Top 25 is recorded, not only the coach's team. */
  finalTop25: boolean;
}

export interface TeamSeasonRank {
  teamSeasonId: number;
  poll: Poll;
  moment: RankMoment;
  /** Null means the team was unranked. */
  rank: number | null;
}

export interface PollEntry {
  rank: number;
  teamId: number;
}

/** A recorded Top 25: a weekly poll, or the final poll when `week` is null. */
export interface PollRelease {
  id: number;
  seasonId: number;
  poll: Poll;
  week: number | null;
  entries: PollEntry[];
}

export interface SeasonRankings {
  season: Season;
  team: Team | null;
  polls: TrackedPoll[];
  teamRanks: TeamSeasonRank[];
  releases: PollRelease[];
}

export interface PlayoffSeed {
  seed: number;
  teamId: number;
}

export interface PlayoffResult {
  seasonId: number;
  round: PlayoffRound;
  slot: number;
  winnerTeamId: number;
  winnerScore: number | null;
  loserScore: number | null;
  bowlName: string | null;
  gameId: number | null;
}

export interface PlayoffResultInput {
  winnerTeamId: number;
  winnerScore: number | null;
  loserScore: number | null;
  bowlName: string | null;
  gameId: number | null;
}

export interface BracketTeam {
  teamId: number;
  seed: number;
}

export interface BracketGame {
  round: PlayoffRound;
  slot: number;
  /** Null until the team is known (seeded, or the winner of an earlier game). */
  teams: [BracketTeam | null, BracketTeam | null];
  result: PlayoffResult | null;
}

export interface Bracket {
  seeds: PlayoffSeed[];
  games: BracketGame[];
}
