//! Awards: a season's All-American lists and individual awards.

use tauri::State;

use super::database::DatabaseState;
use crate::database::{all_americans, player_awards};
use crate::error::AppResult;
use crate::models::all_americans::{AllAmericanListInput, AllAmericanTeam, SeasonAllAmericans};
use crate::models::player_awards::{PlayerAwardInput, SeasonPlayerAwards};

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

#[tauri::command]
pub async fn get_player_awards(
    state: State<'_, DatabaseState>,
    season_id: i64,
) -> AppResult<SeasonPlayerAwards> {
    player_awards::get(&state.get()?.pool().await, season_id).await
}

/// Saves the season's individual awards, replacing the ones saved before.
#[tauri::command]
pub async fn save_player_awards(
    state: State<'_, DatabaseState>,
    season_id: i64,
    awards: Vec<PlayerAwardInput>,
) -> AppResult<SeasonPlayerAwards> {
    player_awards::save(&state.get()?.pool().await, season_id, awards).await
}
