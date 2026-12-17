import type { GamePage, GameScoreInput, PlayerLinesInput, TeamGameStats } from "@/types/games";
import type { GameMoment } from "@/types/moments";

import { invoke } from "./tauri";

/** One of the coach's team's games, with its scores and box scores. */
export function getGame(gameId: number): Promise<GamePage> {
  return invoke<GamePage>("get_game", { gameId });
}

/** Records the final score from your team's side. Empty scores mark the game as not played. */
export function saveGameScore(gameId: number, input: GameScoreInput): Promise<GamePage> {
  return invoke<GamePage>("save_game_score", { gameId, input });
}

/** Saves both box scores. A box score with nothing in it is removed. */
export function saveBoxScores(
  gameId: number,
  team: Partial<TeamGameStats>,
  opponent: Partial<TeamGameStats>,
): Promise<GamePage> {
  return invoke<GamePage>("save_box_scores", { gameId, team, opponent });
}

/** Replaces your team's passing, rushing and receiving lines. */
export function savePlayerLines(gameId: number, lines: PlayerLinesInput): Promise<GamePage> {
  return invoke<GamePage>("save_player_lines", { gameId, lines });
}

/** The records and career highs the game holds now, for the corner messages shown after a save. */
export function getGameMoments(gameId: number): Promise<GameMoment[]> {
  return invoke<GameMoment[]>("get_game_moments", { gameId });
}
