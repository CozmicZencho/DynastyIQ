//! Dynasties. Deleting a dynasty deletes everything in it.

use sqlx::SqlitePool;

use super::found;
use crate::error::{AppError, AppResult};
use crate::models::{Dynasty, DynastyInput};

pub async fn create(pool: &SqlitePool, input: DynastyInput) -> AppResult<Dynasty> {
    let input = input.validated()?;
    Ok(sqlx::query_as(
        "INSERT INTO dynasty (name, game_title, start_year) VALUES (?, ?, ?) RETURNING *",
    )
    .bind(&input.name)
    .bind(&input.game_title)
    .bind(input.start_year)
    .fetch_one(pool)
    .await?)
}

pub async fn get(pool: &SqlitePool, id: i64) -> AppResult<Dynasty> {
    let dynasty = sqlx::query_as("SELECT * FROM dynasty WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?;
    found(dynasty, format!("Dynasty {id}"))
}

/// Most recently changed first.
pub async fn list(pool: &SqlitePool) -> AppResult<Vec<Dynasty>> {
    Ok(
        sqlx::query_as("SELECT * FROM dynasty ORDER BY updated_at DESC, id DESC")
            .fetch_all(pool)
            .await?,
    )
}

pub async fn update(pool: &SqlitePool, id: i64, input: DynastyInput) -> AppResult<Dynasty> {
    let input = input.validated()?;
    let earliest: Option<i64> =
        sqlx::query_scalar("SELECT min(year) FROM season WHERE dynasty_id = ?")
            .bind(id)
            .fetch_one(pool)
            .await?;
    if let Some(year) = earliest.filter(|&y| y < input.start_year) {
        return Err(AppError::validation(
            "startYear",
            format!("The dynasty already has a {year} season, so it cannot start after {year}."),
        ));
    }
    let dynasty = sqlx::query_as(
        "UPDATE dynasty SET name = ?, game_title = ?, start_year = ?,
             updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
         WHERE id = ? RETURNING *",
    )
    .bind(&input.name)
    .bind(&input.game_title)
    .bind(input.start_year)
    .bind(id)
    .fetch_optional(pool)
    .await?;
    found(dynasty, format!("Dynasty {id}"))
}

/// Marks a dynasty as changed, so recently used dynasties list first.
pub async fn touch(pool: &SqlitePool, id: i64) -> AppResult<()> {
    sqlx::query(
        "UPDATE dynasty SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?",
    )
    .bind(id)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn delete(pool: &SqlitePool, id: i64) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM dynasty WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found(format!("Dynasty {id}")));
    }
    Ok(())
}
