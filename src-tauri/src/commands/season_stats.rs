//! Your team's season totals.

use tauri::State;

use super::database::DatabaseState;
use crate::database::season_stats;
use crate::error::AppResult;
use crate::models::{SeasonTotals, TeamSeasonStats};

#[tauri::command]
pub async fn get_season_totals(
    state: State<'_, DatabaseState>,
    season_id: i64,
) -> AppResult<SeasonTotals> {
    season_stats::get(&state.get()?.pool().await, season_id).await
}

/// Saves the coach's team's season totals, replacing what was there.
#[tauri::command]
pub async fn save_season_totals(
    state: State<'_, DatabaseState>,
    season_id: i64,
    stats: TeamSeasonStats,
) -> AppResult<SeasonTotals> {
    season_stats::save(&state.get()?.pool().await, season_id, stats).await
}
