//! Awards: a season's All-American lists.

use tauri::State;

use super::database::DatabaseState;
use crate::database::all_americans;
use crate::error::AppResult;
use crate::models::all_americans::{AllAmericanListInput, AllAmericanTeam, SeasonAllAmericans};

#[tauri::command]
pub async fn get_all_americans(
    state: State<'_, DatabaseState>,
    season_id: i64,
) -> AppResult<SeasonAllAmericans> {
    all_americans::get(&state.get()?.pool().await, season_id).await
}

/// Saves one list, replacing the season's list with the same scope and team.
#[tauri::command]
pub async fn save_all_american_list(
    state: State<'_, DatabaseState>,
    list: AllAmericanListInput,
) -> AppResult<SeasonAllAmericans> {
    all_americans::save_list(&state.get()?.pool().await, list).await
}

#[tauri::command]
pub async fn delete_all_american_list(
    state: State<'_, DatabaseState>,
    season_id: i64,
    scope: String,
    team: AllAmericanTeam,
) -> AppResult<SeasonAllAmericans> {
    all_americans::delete_list(&state.get()?.pool().await, season_id, &scope, team).await
}
