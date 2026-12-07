//! Coaches. Single-player dynasties have one; the schema allows more.

use sqlx::SqlitePool;

use super::{found, ownership};
use crate::error::{AppError, AppResult};
use crate::models::{Coach, CoachInput};

pub async fn create(pool: &SqlitePool, dynasty_id: i64, input: CoachInput) -> AppResult<Coach> {
    let input = input.validated()?;
    ownership::dynasty(pool, dynasty_id).await?;
    Ok(sqlx::query_as(
        "INSERT INTO coach (dynasty_id, first_name, last_name, archetype, notes)
         VALUES (?, ?, ?, ?, ?) RETURNING *",
    )
    .bind(dynasty_id)
    .bind(&input.first_name)
    .bind(&input.last_name)
    .bind(&input.archetype)
    .bind(&input.notes)
    .fetch_one(pool)
    .await?)
}

pub async fn get(pool: &SqlitePool, id: i64) -> AppResult<Coach> {
    let coach = sqlx::query_as("SELECT * FROM coach WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?;
    found(coach, format!("Coach {id}"))
}

pub async fn list_for_dynasty(pool: &SqlitePool, dynasty_id: i64) -> AppResult<Vec<Coach>> {
    Ok(
        sqlx::query_as("SELECT * FROM coach WHERE dynasty_id = ? ORDER BY id")
            .bind(dynasty_id)
            .fetch_all(pool)
            .await?,
    )
}

pub async fn update(pool: &SqlitePool, id: i64, input: CoachInput) -> AppResult<Coach> {
    let input = input.validated()?;
    let coach = sqlx::query_as(
        "UPDATE coach SET first_name = ?, last_name = ?, archetype = ?, notes = ? WHERE id = ? RETURNING *",
    )
    .bind(&input.first_name)
    .bind(&input.last_name)
    .bind(&input.archetype)
    .bind(&input.notes)
    .bind(id)
    .fetch_optional(pool)
    .await?;
    found(coach, format!("Coach {id}"))
}

pub async fn delete(pool: &SqlitePool, id: i64) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM coach WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found(format!("Coach {id}")));
    }
    Ok(())
}
