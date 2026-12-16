//! The coach's career: advancing seasons and changing jobs.

use tauri::State;

use super::database::DatabaseState;
use crate::database::career;
use crate::error::AppResult;
use crate::models::{Career, LeaveJobInput, NewJobInput, Season};

/// The dynasty's coach's career, or null if the dynasty has no coach.
#[tauri::command]
pub async fn get_career(
    state: State<'_, DatabaseState>,
    dynasty_id: i64,
) -> AppResult<Option<Career>> {
    career::get(&state.get()?.pool().await, dynasty_id).await
}

/// Adds the next season, with an empty schedule.
#[tauri::command]
pub async fn advance_season(state: State<'_, DatabaseState>, dynasty_id: i64) -> AppResult<Season> {
    career::advance_season(&state.get()?.pool().await, dynasty_id).await
}

#[tauri::command]
pub async fn record_new_job(
    state: State<'_, DatabaseState>,
    coach_id: i64,
    input: NewJobInput,
) -> AppResult<Career> {
    career::new_job(&state.get()?.pool().await, coach_id, input).await
}

#[tauri::command]
pub async fn leave_job(
    state: State<'_, DatabaseState>,
    coach_id: i64,
    input: LeaveJobInput,
) -> AppResult<Career> {
    career::leave_job(&state.get()?.pool().await, coach_id, input).await
}

#[tauri::command]
pub async fn undo_job_change(state: State<'_, DatabaseState>, coach_id: i64) -> AppResult<Career> {
    career::undo_last_change(&state.get()?.pool().await, coach_id).await
}

/// The coach's career broken down into jobs, seasons, and games. `None` if the dynasty has no coach.
#[tauri::command]
pub async fn get_dynasty_overview(
    state: State<'_, DatabaseState>,
    dynasty_id: i64,
) -> AppResult<Option<crate::models::DynastyOverview>> {
    crate::database::overview::get(&state.get()?.pool().await, dynasty_id).await
}

/// The coaching career dashboard: records by role, school, season, and kind of game,
/// and titles. `None` if the dynasty has no coach.
#[tauri::command]
pub async fn get_career_dashboard(
    state: State<'_, DatabaseState>,
    dynasty_id: i64,
) -> AppResult<Option<crate::models::CareerDashboard>> {
    crate::database::career_dashboard::get(&state.get()?.pool().await, dynasty_id).await
}

/// What deleting a season would remove. Fails when the season can't be deleted
/// (it isn't the latest, or it is the dynasty's first).
#[tauri::command]
pub async fn get_season_deletion(
    state: State<'_, DatabaseState>,
    season_id: i64,
) -> AppResult<crate::models::SeasonDeletion> {
    crate::database::season_deletion::preview(&state.get()?.pool().await, season_id).await
}

/// Deletes the dynasty's latest season and everything recorded in it.
#[tauri::command]
pub async fn delete_season(
    state: State<'_, DatabaseState>,
    season_id: i64,
) -> AppResult<crate::models::SeasonDeletion> {
    crate::database::season_deletion::delete(&state.get()?.pool().await, season_id).await
}

/// The records book: the best games, seasons, and careers of one of the coach's
/// programs (`team_id`), or of the whole career (null). `None` if the dynasty has no coach.
#[tauri::command]
pub async fn get_records_book(
    state: State<'_, DatabaseState>,
    dynasty_id: i64,
    team_id: Option<i64>,
) -> AppResult<Option<crate::models::records_book::RecordsBook>> {
    crate::database::records_book::get(&state.get()?.pool().await, dynasty_id, team_id).await
}
