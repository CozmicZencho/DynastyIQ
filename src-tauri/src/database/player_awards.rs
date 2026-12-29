//! The individual awards the coach's players won in a season, saved whole.

use std::collections::HashSet;

use sqlx::SqlitePool;

use super::schedule::{coach_team_season_id, team_for_season};
use super::{roster, seasons};
use crate::error::{AppError, AppResult};
use crate::models::player_awards::{
    self, PlayerAward, PlayerAwardInput, SeasonPlayerAwards, order,
};

/// A season's awards won by the coach's players; empty until saved.
pub async fn get(pool: &SqlitePool, season_id: i64) -> AppResult<SeasonPlayerAwards> {
    seasons::get(pool, season_id).await?;
    let team = team_for_season(pool, season_id)
        .await?
        .map(|(team, _)| team);
    let mut awards = Vec::new();
    if let Some(team) = &team
        && let Some(team_season) = seasons::get_team_season(pool, team.id, season_id).await?
    {
        awards = sqlx::query_as::<_, PlayerAward>(
            "SELECT a.award, a.player_id, p.first_name, p.last_name,
                    COALESCE(ps.position, p.position) AS position
             FROM player_award a
             JOIN player p ON p.id = a.player_id
             LEFT JOIN player_season ps
                 ON ps.player_id = a.player_id AND ps.team_season_id = a.team_season_id
             WHERE a.team_season_id = ?",
        )
        .bind(team_season.id)
        .fetch_all(pool)
        .await?;
    }
    awards.sort_by_key(|a| order(&a.award));
    Ok(SeasonPlayerAwards {
        season_id,
        team,
        awards,
    })
}

/// Saves the awards the coach's players won in a season, replacing every
/// award saved before. Every row is checked before anything is written; each
/// winner must be on that season's roster. Error fields name the row, like
/// `awards.2.playerId`.
pub async fn save(
    pool: &SqlitePool,
    season_id: i64,
    awards: Vec<PlayerAwardInput>,
) -> AppResult<SeasonPlayerAwards> {
    player_awards::validate(&awards)?;
    let season_roster = roster::get(pool, season_id).await?;
    let year = season_roster.season.year;
    let on_roster: HashSet<i64> = season_roster.players.iter().map(|e| e.player_id).collect();
    for (row, award) in awards.iter().enumerate() {
        if !on_roster.contains(&award.player_id) {
            return Err(AppError::validation(
                format!("awards.{row}.playerId"),
                format!("Choose a player on the {year} roster. Add them to the roster first."),
            ));
        }
    }
    let team_season_id = coach_team_season_id(pool, season_id, "individual award").await?;

    let mut tx = pool.begin().await?;
    sqlx::query("DELETE FROM player_award WHERE team_season_id = ?")
        .bind(team_season_id)
        .execute(&mut *tx)
        .await?;
    for award in &awards {
        sqlx::query("INSERT INTO player_award (team_season_id, award, player_id) VALUES (?, ?, ?)")
            .bind(team_season_id)
            .bind(award.award.trim())
            .bind(award.player_id)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    get(pool, season_id).await
}
