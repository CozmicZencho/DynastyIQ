//! Players and season rosters.

use sqlx::SqlitePool;

use super::{found, ownership, same_dynasty};
use crate::error::{AppError, AppResult};
use crate::models::{Player, PlayerInput, RosterEntry, RosterEntryInput};

pub async fn create(pool: &SqlitePool, dynasty_id: i64, input: PlayerInput) -> AppResult<Player> {
    let input = input.validated()?;
    ownership::dynasty(pool, dynasty_id).await?;
    Ok(sqlx::query_as(
        "INSERT INTO player (dynasty_id, first_name, last_name, position) VALUES (?, ?, ?, ?) RETURNING *",
    )
    .bind(dynasty_id)
    .bind(&input.first_name)
    .bind(&input.last_name)
    .bind(&input.position)
    .fetch_one(pool)
    .await?)
}

pub async fn get(pool: &SqlitePool, id: i64) -> AppResult<Player> {
    let player = sqlx::query_as("SELECT * FROM player WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?;
    found(player, format!("Player {id}"))
}

pub async fn list_for_dynasty(pool: &SqlitePool, dynasty_id: i64) -> AppResult<Vec<Player>> {
    Ok(sqlx::query_as(
        "SELECT * FROM player WHERE dynasty_id = ? ORDER BY last_name COLLATE NOCASE, first_name COLLATE NOCASE, id",
    )
    .bind(dynasty_id)
    .fetch_all(pool)
    .await?)
}

pub async fn update(pool: &SqlitePool, id: i64, input: PlayerInput) -> AppResult<Player> {
    let input = input.validated()?;
    let player = sqlx::query_as(
        "UPDATE player SET first_name = ?, last_name = ?, position = ? WHERE id = ? RETURNING *",
    )
    .bind(&input.first_name)
    .bind(&input.last_name)
    .bind(&input.position)
    .bind(id)
    .fetch_optional(pool)
    .await?;
    found(player, format!("Player {id}"))
}

/// Deletes a player with their roster entries and statistics.
pub async fn delete(pool: &SqlitePool, id: i64) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM player WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found(format!("Player {id}")));
    }
    Ok(())
}

/// Adds a player to a team's roster for a season, or updates their entry.
pub async fn save_roster_entry(
    pool: &SqlitePool,
    player_id: i64,
    team_season_id: i64,
    input: RosterEntryInput,
) -> AppResult<RosterEntry> {
    let input = input.validated()?;
    let dynasty = ownership::team_season(pool, team_season_id).await?;
    same_dynasty(
        dynasty,
        ownership::player(pool, player_id).await?,
        "playerId",
        "The player",
    )?;
    let id: i64 = sqlx::query_scalar(
        "INSERT INTO player_season (player_id, team_season_id, jersey_number, class_year, redshirt, position, overall)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (player_id, team_season_id) DO UPDATE SET
             jersey_number = excluded.jersey_number, class_year = excluded.class_year,
             redshirt = excluded.redshirt, position = excluded.position, overall = excluded.overall
         RETURNING id",
    )
    .bind(player_id)
    .bind(team_season_id)
    .bind(input.jersey_number)
    .bind(input.class_year)
    .bind(input.redshirt)
    .bind(&input.position)
    .bind(input.overall)
    .fetch_one(pool)
    .await?;
    get_roster_entry(pool, id).await
}

const SELECT_ROSTER: &str = "SELECT ps.*, p.first_name, p.last_name FROM player_season ps JOIN player p ON p.id = ps.player_id";

pub async fn get_roster_entry(pool: &SqlitePool, id: i64) -> AppResult<RosterEntry> {
    let entry = sqlx::query_as(&format!("{SELECT_ROSTER} WHERE ps.id = ?"))
        .bind(id)
        .fetch_optional(pool)
        .await?;
    found(entry, format!("Roster entry {id}"))
}

/// A team's roster for one season, by jersey number.
pub async fn roster(pool: &SqlitePool, team_season_id: i64) -> AppResult<Vec<RosterEntry>> {
    Ok(sqlx::query_as(&format!(
        "{SELECT_ROSTER} WHERE ps.team_season_id = ? ORDER BY ps.jersey_number IS NULL, ps.jersey_number, p.last_name"
    ))
    .bind(team_season_id)
    .fetch_all(pool)
    .await?)
}

pub async fn remove_roster_entry(pool: &SqlitePool, id: i64) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM player_season WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found(format!("Roster entry {id}")));
    }
    Ok(())
}
