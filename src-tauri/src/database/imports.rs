//! Fingerprints of imported screenshots, used to detect duplicate imports.

use sqlx::SqlitePool;

use super::games;
use crate::error::{AppError, AppResult};
use crate::models::{ScreenshotImport, ScreenshotImportInput};

pub async fn record(
    pool: &SqlitePool,
    game_id: i64,
    input: ScreenshotImportInput,
) -> AppResult<ScreenshotImport> {
    let input = input.validated()?;
    games::get(pool, game_id).await?;
    sqlx::query_as(
        "INSERT INTO screenshot_import (game_id, image_hash, screen_type, team_shown) VALUES (?, ?, ?, ?) RETURNING *",
    )
    .bind(game_id)
    .bind(&input.image_hash)
    .bind(input.screen_type)
    .bind(&input.team_shown)
    .fetch_one(pool)
    .await
    .map_err(|e| match AppError::from(e) {
        AppError::Duplicate(_) => AppError::Duplicate("This screenshot was already imported into this game.".into()),
        other => other,
    })
}

/// Earlier imports of the same image, in any game.
pub async fn find_by_hash(pool: &SqlitePool, image_hash: &str) -> AppResult<Vec<ScreenshotImport>> {
    Ok(sqlx::query_as(
        "SELECT * FROM screenshot_import WHERE image_hash = ? ORDER BY imported_at, id",
    )
    .bind(image_hash.trim().to_ascii_lowercase())
    .fetch_all(pool)
    .await?)
}

pub async fn list_for_game(pool: &SqlitePool, game_id: i64) -> AppResult<Vec<ScreenshotImport>> {
    Ok(
        sqlx::query_as(
            "SELECT * FROM screenshot_import WHERE game_id = ? ORDER BY imported_at, id",
        )
        .bind(game_id)
        .fetch_all(pool)
        .await?,
    )
}
