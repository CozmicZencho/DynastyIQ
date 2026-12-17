//! The game page.

use tauri::State;

use super::database::DatabaseState;
use crate::database::game_page;
use crate::error::AppResult;
use crate::models::{GamePage, GameScoreInput, PlayerLinesInput, TeamGameStats};

/// One of the coach's team's games, with its scores and box scores.
#[tauri::command]
pub async fn get_game(state: State<'_, DatabaseState>, game_id: i64) -> AppResult<GamePage> {
    game_page::get(&state.get()?.pool().await, game_id).await
}

#[tauri::command]
pub async fn save_game_score(
    state: State<'_, DatabaseState>,
    game_id: i64,
    input: GameScoreInput,
) -> AppResult<GamePage> {
    game_page::save_score(&state.get()?.pool().await, game_id, input).await
}

#[tauri::command]
pub async fn save_box_scores(
    state: State<'_, DatabaseState>,
    game_id: i64,
    team: TeamGameStats,
    opponent: TeamGameStats,
) -> AppResult<GamePage> {
    game_page::save_box_scores(&state.get()?.pool().await, game_id, team, opponent).await
}

/// Replaces the coach's team's passing, rushing and receiving lines.
#[tauri::command]
pub async fn save_player_lines(
    state: State<'_, DatabaseState>,
    game_id: i64,
    lines: PlayerLinesInput,
) -> AppResult<GamePage> {
    game_page::save_player_lines(&state.get()?.pool().await, game_id, lines).await
}

/// The records and career highs the game holds now, for the corner messages
/// shown after a save.
#[tauri::command]
pub async fn get_game_moments(
    state: State<'_, DatabaseState>,
    game_id: i64,
) -> AppResult<Vec<crate::models::game_moments::GameMoment>> {
    crate::database::game_moments::get(&state.get()?.pool().await, game_id).await
}
