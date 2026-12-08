//! Team details and the other names the game uses for teams.

use tauri::State;

use super::database::DatabaseState;
use crate::database::teams;
use crate::error::AppResult;
use crate::models::{Team, TeamAlias, TeamInput};

/// Changes a team's names or conference.
#[tauri::command]
pub async fn update_team(
    state: State<'_, DatabaseState>,
    team_id: i64,
    input: TeamInput,
) -> AppResult<Team> {
    teams::update(&state.get()?.pool().await, team_id, input).await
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
