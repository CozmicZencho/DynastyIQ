//! Dynasties: starting, listing, switching, renaming, and deleting them.

use tauri::State;

use super::database::DatabaseState;
use crate::database::dynasties;
use crate::error::AppResult;
use crate::models::{DynastyInput, DynastySummary, FBS_TEAMS, FbsTeam, StartDynastyInput};

/// The teams a dynasty can be started with.
#[tauri::command]
pub fn list_fbs_teams() -> Vec<FbsTeam> {
    FBS_TEAMS.to_vec()
}

/// Every dynasty, most recently used first.
#[tauri::command]
pub async fn list_dynasties(state: State<'_, DatabaseState>) -> AppResult<Vec<DynastySummary>> {
    dynasties::list_summaries(&state.get()?.pool().await).await
}

#[tauri::command]
pub async fn get_dynasty(state: State<'_, DatabaseState>, id: i64) -> AppResult<DynastySummary> {
    let pool = state.get()?.pool().await;
    let dynasty = dynasties::get(&pool, id).await?;
    dynasties::summary(&pool, dynasty).await
}

#[tauri::command]
pub async fn start_dynasty(
    state: State<'_, DatabaseState>,
    input: StartDynastyInput,
) -> AppResult<DynastySummary> {
    dynasties::start(&state.get()?.pool().await, input).await
}

/// Marks a dynasty as the one in use, so it lists first.
#[tauri::command]
pub async fn select_dynasty(state: State<'_, DatabaseState>, id: i64) -> AppResult<DynastySummary> {
    let pool = state.get()?.pool().await;
    dynasties::touch(&pool, id).await?;
    let dynasty = dynasties::get(&pool, id).await?;
    dynasties::summary(&pool, dynasty).await
}

#[tauri::command]
pub async fn update_dynasty(
    state: State<'_, DatabaseState>,
    id: i64,
    input: DynastyInput,
) -> AppResult<DynastySummary> {
    let pool = state.get()?.pool().await;
    let dynasty = dynasties::update(&pool, id, input).await?;
    dynasties::summary(&pool, dynasty).await
}

#[tauri::command]
pub async fn delete_dynasty(state: State<'_, DatabaseState>, id: i64) -> AppResult<()> {
    dynasties::delete(&state.get()?.pool().await, id).await
}
