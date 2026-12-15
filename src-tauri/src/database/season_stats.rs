//! Your team's season totals.

use sqlx::{AssertSqlSafe, SqlitePool};

use super::schedule::{coach_team_season_id, team_for_season};
use super::stats::upsert_sql;
use super::{roster, season_players, seasons};
use crate::error::AppResult;
use crate::models::{SeasonTotals, TEAM_SEASON_COLUMNS, TeamSeasonStats};

/// The coach's team's totals for a season; empty until saved.
pub async fn get(pool: &SqlitePool, season_id: i64) -> AppResult<SeasonTotals> {
    seasons::get(pool, season_id).await?;
    let team = team_for_season(pool, season_id)
        .await?
        .map(|(team, _)| team);
    let mut stats = TeamSeasonStats::default();
    let mut players = Default::default();
    let mut game_totals = Default::default();
    if let Some(team) = &team {
        game_totals = season_players::game_totals(pool, season_id, team.id).await?;
    }
    if let Some(team) = &team
        && let Some(team_season) = seasons::get_team_season(pool, team.id, season_id).await?
    {
        players = season_players::lines(pool, team_season.id).await?;
        let query = format!(
            "SELECT {} FROM team_season_stats WHERE team_season_id = ?",
            TEAM_SEASON_COLUMNS.join(", ")
        );
        if let Some(saved) = sqlx::query_as::<_, TeamSeasonStats>(AssertSqlSafe(query))
            .bind(team_season.id)
            .fetch_optional(pool)
            .await?
        {
            stats = saved;
        }
    }
    let season_roster = roster::get(pool, season_id).await?;
    Ok(SeasonTotals {
        season_id,
        team,
        stats,
        players,
        game_totals,
        roster: season_roster.players,
        returning: season_roster.returning,
    })
}

/// Saves the coach's team's totals for a season, replacing what was there.
pub async fn save(
    pool: &SqlitePool,
    season_id: i64,
    stats: TeamSeasonStats,
) -> AppResult<SeasonTotals> {
    stats.validate()?;
    let team_season_id = coach_team_season_id(pool, season_id, "season totals").await?;
    let mut query = sqlx::query(AssertSqlSafe(upsert_sql(
        "team_season_stats",
        &["team_season_id"],
        &TEAM_SEASON_COLUMNS,
    )))
    .bind(team_season_id);
    for value in stats.values() {
        query = query.bind(value);
    }
    query.execute(pool).await?;
    get(pool, season_id).await
}
