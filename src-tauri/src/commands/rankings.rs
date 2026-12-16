//! Polls, the coach's team's ranks, recorded Top 25s, and the playoff bracket.

use tauri::State;

use super::database::DatabaseState;
use crate::database::{playoffs, polls, schedule};
use crate::error::AppResult;
use crate::models::{
    Bracket, BracketImport, PlayoffResultInput, PlayoffRound, PlayoffSeed, Poll, PollEntry,
    RankMoment, SeasonRankings, TrackedPoll,
};

#[tauri::command]
pub async fn get_rankings(
    state: State<'_, DatabaseState>,
    season_id: i64,
) -> AppResult<SeasonRankings> {
    polls::season_rankings(&state.get()?.pool().await, season_id).await
}

/// Chooses the polls a dynasty keeps.
#[tauri::command]
pub async fn set_tracked_polls(
    state: State<'_, DatabaseState>,
    dynasty_id: i64,
    polls: Vec<TrackedPoll>,
) -> AppResult<Vec<TrackedPoll>> {
    polls::set_tracked(&state.get()?.pool().await, dynasty_id, &polls).await
}

/// Records the coach's team's preseason or final rank; `rank: None` means unranked.
#[tauri::command]
pub async fn save_team_rank(
    state: State<'_, DatabaseState>,
    season_id: i64,
    poll: Poll,
    moment: RankMoment,
    rank: Option<i64>,
) -> AppResult<SeasonRankings> {
    let pool = state.get()?.pool().await;
    let team_season = schedule::coach_team_season_id(&pool, season_id, "rank").await?;
    polls::save_team_rank(&pool, team_season, poll, moment, rank).await?;
    polls::season_rankings(&pool, season_id).await
}

/// Makes the coach's team's rank "not recorded" again.
#[tauri::command]
pub async fn clear_team_rank(
    state: State<'_, DatabaseState>,
    season_id: i64,
    poll: Poll,
    moment: RankMoment,
) -> AppResult<SeasonRankings> {
    let pool = state.get()?.pool().await;
    let team_season = schedule::coach_team_season_id(&pool, season_id, "rank").await?;
    polls::clear_team_rank(&pool, team_season, poll, moment).await?;
    polls::season_rankings(&pool, season_id).await
}

/// Records a weekly Top 25, or the final one when `week` is empty.
#[tauri::command]
pub async fn save_poll_release(
    state: State<'_, DatabaseState>,
    season_id: i64,
    poll: Poll,
    week: Option<i64>,
    entries: Vec<PollEntry>,
) -> AppResult<SeasonRankings> {
    let pool = state.get()?.pool().await;
    polls::save_release(&pool, season_id, poll, week, &entries).await?;
    polls::season_rankings(&pool, season_id).await
}

#[tauri::command]
pub async fn delete_poll_release(
    state: State<'_, DatabaseState>,
    season_id: i64,
    poll: Poll,
    week: Option<i64>,
) -> AppResult<SeasonRankings> {
    let pool = state.get()?.pool().await;
    polls::delete_release(&pool, season_id, poll, week).await?;
    polls::season_rankings(&pool, season_id).await
}

async fn bracket(pool: &sqlx::SqlitePool, season_id: i64) -> AppResult<Bracket> {
    Ok(Bracket {
        seeds: playoffs::seeds(pool, season_id).await?,
        games: playoffs::bracket(pool, season_id).await?,
    })
}

#[tauri::command]
pub async fn get_bracket(state: State<'_, DatabaseState>, season_id: i64) -> AppResult<Bracket> {
    bracket(&state.get()?.pool().await, season_id).await
}

#[tauri::command]
pub async fn save_playoff_seeds(
    state: State<'_, DatabaseState>,
    season_id: i64,
    seeds: Vec<PlayoffSeed>,
) -> AppResult<Bracket> {
    let pool = state.get()?.pool().await;
    playoffs::save_seeds(&pool, season_id, &seeds).await?;
    bracket(&pool, season_id).await
}

#[tauri::command]
pub async fn save_playoff_result(
    state: State<'_, DatabaseState>,
    season_id: i64,
    round: PlayoffRound,
    slot: i64,
    input: PlayoffResultInput,
) -> AppResult<Bracket> {
    let pool = state.get()?.pool().await;
    playoffs::save_result(&pool, season_id, round, slot, input).await?;
    bracket(&pool, season_id).await
}

#[tauri::command]
pub async fn clear_playoff_result(
    state: State<'_, DatabaseState>,
    season_id: i64,
    round: PlayoffRound,
    slot: i64,
) -> AppResult<Bracket> {
    let pool = state.get()?.pool().await;
    playoffs::clear_result(&pool, season_id, round, slot).await?;
    bracket(&pool, season_id).await
}

/// Removes the whole bracket: seeds and results.
#[tauri::command]
pub async fn clear_playoff(state: State<'_, DatabaseState>, season_id: i64) -> AppResult<Bracket> {
    let pool = state.get()?.pool().await;
    playoffs::clear(&pool, season_id).await?;
    bracket(&pool, season_id).await
}

/// What saving a Top 25 read from screenshots changed.
#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedPoll {
    pub rankings: SeasonRankings,
    /// The coach's games whose ranks at kickoff were set from the poll.
    pub ranked_game_ids: Vec<i64>,
}

/// Saves a Top 25 read from screenshots (see `polls::import_release`).
#[tauri::command]
pub async fn save_imported_poll(
    state: State<'_, DatabaseState>,
    season_id: i64,
    poll: Poll,
    week: Option<i64>,
    entries: Vec<PollEntry>,
    fill_game_ranks: bool,
) -> AppResult<ImportedPoll> {
    let pool = state.get()?.pool().await;
    let ranked_game_ids =
        polls::import_release(&pool, season_id, poll, week, &entries, fill_game_ranks).await?;
    Ok(ImportedPoll {
        rankings: polls::season_rankings(&pool, season_id).await?,
        ranked_game_ids,
    })
}

/// Replaces the bracket with one read from the CFP Bracket screen (see `playoffs::import`).
#[tauri::command]
pub async fn save_imported_bracket(
    state: State<'_, DatabaseState>,
    season_id: i64,
    bracket_import: BracketImport,
) -> AppResult<Bracket> {
    let pool = state.get()?.pool().await;
    playoffs::import(&pool, season_id, bracket_import).await?;
    bracket(&pool, season_id).await
}
