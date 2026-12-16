import type {
  Bracket,
  BracketImport,
  ImportedPoll,
  Poll,
  PollEntry,
  PlayoffResultInput,
  PlayoffRound,
  PlayoffSeed,
  RankMoment,
  SeasonRankings,
  TrackedPoll,
} from "@/types/rankings";

import { invoke } from "./tauri";

export function getRankings(seasonId: number): Promise<SeasonRankings> {
  return invoke<SeasonRankings>("get_rankings", { seasonId });
}

/** Chooses the polls a dynasty keeps; an empty list turns polls off. */
export function setTrackedPolls(dynastyId: number, polls: TrackedPoll[]): Promise<TrackedPoll[]> {
  return invoke<TrackedPoll[]>("set_tracked_polls", { dynastyId, polls });
}

/** Records the coach's team's preseason or final rank; null means unranked. */
export function saveTeamRank(seasonId: number, poll: Poll, moment: RankMoment, rank: number | null): Promise<SeasonRankings> {
  return invoke<SeasonRankings>("save_team_rank", { seasonId, poll, moment, rank });
}

/** Makes the coach's team's rank "not recorded" again. */
export function clearTeamRank(seasonId: number, poll: Poll, moment: RankMoment): Promise<SeasonRankings> {
  return invoke<SeasonRankings>("clear_team_rank", { seasonId, poll, moment });
}

/** Records a weekly Top 25, or the final one when `week` is null. */
export function savePollRelease(seasonId: number, poll: Poll, week: number | null, entries: PollEntry[]): Promise<SeasonRankings> {
  return invoke<SeasonRankings>("save_poll_release", { seasonId, poll, week, entries });
}

export function deletePollRelease(seasonId: number, poll: Poll, week: number | null): Promise<SeasonRankings> {
  return invoke<SeasonRankings>("delete_poll_release", { seasonId, poll, week });
}

export function getBracket(seasonId: number): Promise<Bracket> {
  return invoke<Bracket>("get_bracket", { seasonId });
}

export function savePlayoffSeeds(seasonId: number, seeds: PlayoffSeed[]): Promise<Bracket> {
  return invoke<Bracket>("save_playoff_seeds", { seasonId, seeds });
}

export function savePlayoffResult(
  seasonId: number,
  round: PlayoffRound,
  slot: number,
  input: PlayoffResultInput,
): Promise<Bracket> {
  return invoke<Bracket>("save_playoff_result", { seasonId, round, slot, input });
}

export function clearPlayoffResult(seasonId: number, round: PlayoffRound, slot: number): Promise<Bracket> {
  return invoke<Bracket>("clear_playoff_result", { seasonId, round, slot });
}

/** Removes the whole bracket: seeds and results. */
export function clearPlayoff(seasonId: number): Promise<Bracket> {
  return invoke<Bracket>("clear_playoff", { seasonId });
}

/**
 * Saves a Top 25 read from screenshots. Turns the poll on if it was off; the final poll also records your team's
 * final rank; `fillGameRanks` sets the ranks of your game that week where none are entered.
 */
export function saveImportedPoll(
  seasonId: number,
  poll: Poll,
  week: number | null,
  entries: PollEntry[],
  fillGameRanks: boolean,
): Promise<ImportedPoll> {
  return invoke<ImportedPoll>("save_imported_poll", { seasonId, poll, week, entries, fillGameRanks });
}

/** Replaces the season's bracket with one read from the CFP Bracket screen. */
export function saveImportedBracket(seasonId: number, bracketImport: BracketImport): Promise<Bracket> {
  return invoke<Bracket>("save_imported_bracket", { seasonId, bracketImport });
}
