//! Seasons, teams, and the season schedule.

use tauri::State;

use super::database::DatabaseState;
use crate::database::{schedule, seasons, teams};
use crate::error::AppResult;
use crate::models::{Schedule, ScheduleRowInput, Season, Team};

/// A dynasty's seasons, oldest first.
#[tauri::command]
pub async fn list_seasons(
    state: State<'_, DatabaseState>,
    dynasty_id: i64,
) -> AppResult<Vec<Season>> {
    seasons::list_for_dynasty(&state.get()?.pool().await, dynasty_id).await
}

/// A dynasty's teams, by school name. Includes the generic FCS opponent.
#[tauri::command]
pub async fn list_teams(state: State<'_, DatabaseState>, dynasty_id: i64) -> AppResult<Vec<Team>> {
    teams::list_for_dynasty(&state.get()?.pool().await, dynasty_id).await
}

#[tauri::command]
pub async fn get_schedule(state: State<'_, DatabaseState>, season_id: i64) -> AppResult<Schedule> {
    schedule::get(&state.get()?.pool().await, season_id).await
}

/// Saves the schedule grid; see `database::schedule::save`. `discard` is set once the
/// user has confirmed removing games with statistics or clearing quarter scores.
#[tauri::command]
pub async fn save_schedule(
    state: State<'_, DatabaseState>,
    season_id: i64,
    rows: Vec<ScheduleRowInput>,
    has_week_15: Option<bool>,
    discard: Option<bool>,
) -> AppResult<Schedule> {
    let pool = state.get()?.pool().await;
    if discard.unwrap_or(false) {
        schedule::save_discarding(&pool, season_id, rows, has_week_15).await
    } else {
        schedule::save(&pool, season_id, rows, has_week_15).await
    }
}

/// The weeks of a season with the names the game uses.
#[tauri::command]
pub fn get_season_calendar() -> Vec<crate::models::CalendarWeek> {
    crate::models::season_calendar()
}
