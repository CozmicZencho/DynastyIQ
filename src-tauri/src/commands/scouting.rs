//! Other teams' rosters for scouting, kept apart from the coach's roster.

use tauri::State;

use super::database::DatabaseState;
use crate::database::scouting;
use crate::error::AppResult;
use crate::models::scouting::{ScoutedRoster, ScoutedRosterInput, ScoutedRosterSummary};

/// The teams with a roster saved for a season.
#[tauri::command]
pub async fn list_scouted_rosters(
    state: State<'_, DatabaseState>,
    season_id: i64,
) -> AppResult<Vec<ScoutedRosterSummary>> {
    scouting::list(&state.get()?.pool().await, season_id).await
}

#[tauri::command]
pub async fn get_scouted_roster(
    state: State<'_, DatabaseState>,
    season_id: i64,
    team_id: i64,
) -> AppResult<ScoutedRoster> {
    scouting::get(&state.get()?.pool().await, season_id, team_id).await
}

/// Saves a team's roster for a season whole, replacing the one saved before.
#[tauri::command]
pub async fn save_scouted_roster(
    state: State<'_, DatabaseState>,
    season_id: i64,
    team_id: i64,
    roster: ScoutedRosterInput,
) -> AppResult<ScoutedRoster> {
    scouting::save(&state.get()?.pool().await, season_id, team_id, roster).await
}

#[tauri::command]
pub async fn delete_scouted_roster(
    state: State<'_, DatabaseState>,
    season_id: i64,
    team_id: i64,
) -> AppResult<()> {
    scouting::delete(&state.get()?.pool().await, season_id, team_id).await
}
