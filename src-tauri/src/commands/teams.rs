//! Team details and the other names the game uses for teams.

use tauri::State;

use super::database::DatabaseState;
use crate::database::teams;
use crate::error::AppResult;
use crate::models::{
    ConferenceMoveInput, CustomTeamInput, Team, TeamAlias, TeamConference, TeamInput,
};

/// Changes a team's names or conference.
#[tauri::command]
pub async fn update_team(
    state: State<'_, DatabaseState>,
    team_id: i64,
    input: TeamInput,
) -> AppResult<Team> {
    teams::update(&state.get()?.pool().await, team_id, input).await
}

/// Puts a custom team (the game's Team Builder) in the place of a school.
#[tauri::command]
pub async fn replace_with_custom_team(
    state: State<'_, DatabaseState>,
    team_id: i64,
    input: CustomTeamInput,
) -> AppResult<Team> {
    teams::replace_with_custom(&state.get()?.pool().await, team_id, input).await
}

/// Brings back the school a custom team replaced.
#[tauri::command]
pub async fn restore_replaced_school(
    state: State<'_, DatabaseState>,
    team_id: i64,
) -> AppResult<Team> {
    teams::restore_replaced(&state.get()?.pool().await, team_id).await
}

/// Adds a school to a dynasty, in a conference from a season on.
#[tauri::command]
pub async fn add_team(
    state: State<'_, DatabaseState>,
    dynasty_id: i64,
    input: TeamInput,
    from_year: Option<i64>,
) -> AppResult<Team> {
    teams::add(&state.get()?.pool().await, dynasty_id, input, from_year).await
}

/// Every team's conference in a season, and which teams moved going into it.
#[tauri::command]
pub async fn list_team_conferences(
    state: State<'_, DatabaseState>,
    dynasty_id: i64,
    year: i64,
) -> AppResult<Vec<TeamConference>> {
    teams::list_conferences(&state.get()?.pool().await, dynasty_id, year).await
}

/// Moves a team to a conference from a season on (conference realignment).
#[tauri::command]
pub async fn move_team_conference(
    state: State<'_, DatabaseState>,
    team_id: i64,
    input: ConferenceMoveInput,
) -> AppResult<Vec<TeamConference>> {
    teams::move_conference(&state.get()?.pool().await, team_id, input).await
}

/// Every other name recorded in a dynasty.
#[tauri::command]
pub async fn list_team_aliases(
    state: State<'_, DatabaseState>,
    dynasty_id: i64,
) -> AppResult<Vec<TeamAlias>> {
    teams::list_aliases_for_dynasty(&state.get()?.pool().await, dynasty_id).await
}

#[tauri::command]
pub async fn add_team_alias(
    state: State<'_, DatabaseState>,
    team_id: i64,
    alias: String,
) -> AppResult<TeamAlias> {
    teams::add_alias(&state.get()?.pool().await, team_id, &alias).await
}

#[tauri::command]
pub async fn remove_team_alias(state: State<'_, DatabaseState>, alias_id: i64) -> AppResult<()> {
    teams::remove_alias(&state.get()?.pool().await, alias_id).await
}
