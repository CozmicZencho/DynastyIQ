//! Your team's season totals.

use tauri::State;

use super::database::DatabaseState;
use crate::database::{season_players, season_stats};
use crate::error::AppResult;
use crate::models::season_players::SeasonPlayerLines;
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

/// Saves the coach's team's players' season totals, replacing every line saved before.
#[tauri::command]
pub async fn save_season_player_totals(
    state: State<'_, DatabaseState>,
    season_id: i64,
    players: SeasonPlayerLines,
) -> AppResult<SeasonTotals> {
    season_players::save(&state.get()?.pool().await, season_id, players).await
}

/// The coach's team's efficiency profile for a season, from the recorded box scores.
#[tauri::command]
pub async fn get_team_efficiency(
    state: State<'_, DatabaseState>,
    season_id: i64,
) -> AppResult<crate::models::TeamEfficiency> {
    crate::database::team_efficiency::get(&state.get()?.pool().await, season_id).await
}

/// The coach's team's quarterback, running back, and receiver profiles for a season.
#[tauri::command]
pub async fn get_player_profiles(
    state: State<'_, DatabaseState>,
    season_id: i64,
) -> AppResult<crate::models::player_profiles::PlayerProfiles> {
    crate::database::player_profiles::get(&state.get()?.pool().await, season_id).await
}

/// The coach's team's scoring, yards, and turnover margin, season by season.
#[tauri::command]
pub async fn get_team_trends(
    state: State<'_, DatabaseState>,
    dynasty_id: i64,
) -> AppResult<crate::models::team_trends::TeamTrends> {
    crate::database::team_trends::get(&state.get()?.pool().await, dynasty_id).await
}

/// The coach's team's record and play in each kind of game, by quarter, and on third and fourth down.
#[tauri::command]
pub async fn get_situations(
    state: State<'_, DatabaseState>,
    season_id: i64,
) -> AppResult<crate::models::situations::SeasonSituations> {
    crate::database::situations::get(&state.get()?.pool().await, season_id).await
}

/// How much the coach's team ran and passed, season by season.
#[tauri::command]
pub async fn get_offensive_identity(
    state: State<'_, DatabaseState>,
    dynasty_id: i64,
) -> AppResult<crate::models::situations::OffensiveIdentity> {
    crate::database::situations::offensive_identity(&state.get()?.pool().await, dynasty_id).await
}

/// The coach's players' national ranks for a season.
#[tauri::command]
pub async fn get_national_ranks(
    state: State<'_, DatabaseState>,
    season_id: i64,
) -> AppResult<crate::models::national_ranks::NationalRanks> {
    crate::database::national_ranks::get(&state.get()?.pool().await, season_id).await
}

/// Saves the coach's players' national ranks for a season, replacing every rank saved before.
#[tauri::command]
pub async fn save_national_ranks(
    state: State<'_, DatabaseState>,
    season_id: i64,
    ranks: Vec<crate::models::national_ranks::NationalRank>,
) -> AppResult<crate::models::national_ranks::NationalRanks> {
    crate::database::national_ranks::save(&state.get()?.pool().await, season_id, ranks).await
}
