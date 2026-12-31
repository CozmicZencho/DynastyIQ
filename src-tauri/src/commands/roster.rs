//! The coach's team's roster for a season.

use tauri::State;

use super::database::DatabaseState;
use crate::database::roster;
use crate::error::AppResult;
use crate::models::{PlayerInput, RosterEntryInput, RosterImportRow, SeasonRoster, TeamRatings};

#[tauri::command]
pub async fn get_roster(
    state: State<'_, DatabaseState>,
    season_id: i64,
) -> AppResult<SeasonRoster> {
    roster::get(&state.get()?.pool().await, season_id).await
}

/// Adds a player who is new to the dynasty.
#[tauri::command]
pub async fn add_roster_player(
    state: State<'_, DatabaseState>,
    season_id: i64,
    player: PlayerInput,
    entry: RosterEntryInput,
) -> AppResult<SeasonRoster> {
    roster::add_new_player(&state.get()?.pool().await, season_id, player, entry).await
}

/// Adds a returning player, or changes a player's roster entry.
#[tauri::command]
pub async fn save_roster_entry(
    state: State<'_, DatabaseState>,
    season_id: i64,
    player_id: i64,
    entry: RosterEntryInput,
) -> AppResult<SeasonRoster> {
    roster::save_entry(&state.get()?.pool().await, season_id, player_id, entry).await
}

#[tauri::command]
pub async fn rename_player(
    state: State<'_, DatabaseState>,
    season_id: i64,
    player_id: i64,
    player: PlayerInput,
) -> AppResult<SeasonRoster> {
    roster::rename_player(&state.get()?.pool().await, season_id, player_id, player).await
}

/// Takes a player off a season's roster.
#[tauri::command]
pub async fn remove_roster_entry(
    state: State<'_, DatabaseState>,
    season_id: i64,
    entry_id: i64,
) -> AppResult<SeasonRoster> {
    let pool = state.get()?.pool().await;
    roster::remove_entry(&pool, entry_id).await?;
    roster::get(&pool, season_id).await
}

/// Saves the rows of a roster read from screenshots, after the user reviewed them, and the
/// team ratings read with them (a rating not read keeps what was saved).
#[tauri::command]
pub async fn save_roster_import(
    state: State<'_, DatabaseState>,
    season_id: i64,
    rows: Vec<RosterImportRow>,
    ratings: Option<TeamRatings>,
) -> AppResult<SeasonRoster> {
    roster::save_import(
        &state.get()?.pool().await,
        season_id,
        rows,
        ratings.unwrap_or_default(),
    )
    .await
}

/// Sets the coach's team's overall, offense and defense ratings for a season.
#[tauri::command]
pub async fn save_team_ratings(
    state: State<'_, DatabaseState>,
    season_id: i64,
    ratings: TeamRatings,
) -> AppResult<SeasonRoster> {
    roster::save_ratings(&state.get()?.pool().await, season_id, ratings).await
}
