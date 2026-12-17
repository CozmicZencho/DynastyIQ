//! Opponent pages and the rivalries of the coach's schools.

use tauri::State;

use super::database::DatabaseState;
use crate::database::opponents;
use crate::error::AppResult;
use crate::models::opponents::{OpponentReport, Opponents};

/// The coach's series against every opponent, and the rivalries of the schools
/// they led. `None` if the dynasty has no coach.
#[tauri::command]
pub async fn get_opponents(
    state: State<'_, DatabaseState>,
    dynasty_id: i64,
) -> AppResult<Option<Opponents>> {
    opponents::list(&state.get()?.pool().await, dynasty_id).await
}

/// One opponent's report. `None` if the dynasty has no coach.
#[tauri::command]
pub async fn get_opponent_report(
    state: State<'_, DatabaseState>,
    dynasty_id: i64,
    team_id: i64,
) -> AppResult<Option<OpponentReport>> {
    opponents::report(&state.get()?.pool().await, dynasty_id, team_id).await
}
