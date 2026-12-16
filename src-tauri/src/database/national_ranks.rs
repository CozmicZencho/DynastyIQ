//! The coach's players' national ranks for a season, saved whole.

use std::collections::HashSet;

use sqlx::SqlitePool;

use super::schedule::{coach_team_season_id, team_for_season};
use super::{roster, seasons};
use crate::error::{AppError, AppResult};
use crate::models::national_ranks::{self, NationalRank, NationalRanks};

/// A season's national ranks of the coach's players; empty until saved.
pub async fn get(pool: &SqlitePool, season_id: i64) -> AppResult<NationalRanks> {
    seasons::get(pool, season_id).await?;
    let team = team_for_season(pool, season_id)
        .await?
        .map(|(team, _)| team);
    let mut ranks = Vec::new();
    if let Some(team) = &team
        && let Some(team_season) = seasons::get_team_season(pool, team.id, season_id).await?
    {
        ranks = sqlx::query_as::<_, NationalRank>(
            "SELECT player_id, stat, rank FROM player_national_rank WHERE team_season_id = ?",
        )
        .bind(team_season.id)
        .fetch_all(pool)
        .await?;
    }
    national_ranks::sort(&mut ranks);
    Ok(NationalRanks {
        season_id,
        team,
        ranks,
    })
}

/// Saves the coach's players' national ranks for a season, replacing every
/// rank saved before. Every row is checked before anything is written; error
/// fields name the row, like `ranks.2.playerId`.
pub async fn save(
    pool: &SqlitePool,
    season_id: i64,
    ranks: Vec<NationalRank>,
) -> AppResult<NationalRanks> {
    national_ranks::validate(&ranks)?;
    let season_roster = roster::get(pool, season_id).await?;
    let year = season_roster.season.year;
    let on_roster: HashSet<i64> = season_roster.players.iter().map(|e| e.player_id).collect();
    for (row, rank) in ranks.iter().enumerate() {
        if !on_roster.contains(&rank.player_id) {
            return Err(AppError::validation(
                format!("ranks.{row}.playerId"),
                format!("That player is not on the {year} roster. Add them to the roster first."),
            ));
        }
    }
    let team_season_id = coach_team_season_id(pool, season_id, "national ranks").await?;

    let mut tx = pool.begin().await?;
    sqlx::query("DELETE FROM player_national_rank WHERE team_season_id = ?")
        .bind(team_season_id)
        .execute(&mut *tx)
        .await?;
    for rank in &ranks {
        sqlx::query(
            "INSERT INTO player_national_rank (team_season_id, player_id, stat, rank)
             VALUES (?, ?, ?, ?)",
        )
        .bind(team_season_id)
        .bind(rank.player_id)
        .bind(rank.stat)
        .bind(rank.rank)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    get(pool, season_id).await
}
