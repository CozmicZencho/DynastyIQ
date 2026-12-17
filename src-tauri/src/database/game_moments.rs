//! A game's moments (records set and career highs), for the corner messages
//! shown after a save on the game page. The rules are in `models::game_moments`.

use sqlx::SqlitePool;

use super::records_book;
use crate::error::{AppError, AppResult};
use crate::models::game_moments::{GameMoment, game_moments};

/// The records and career highs game `game_id` holds now. Empty when the game
/// isn't a coached game with a final score, or the dynasty has no coach.
pub async fn get(pool: &SqlitePool, game_id: i64) -> AppResult<Vec<GameMoment>> {
    let dynasty_id: i64 = sqlx::query_scalar(
        "SELECT s.dynasty_id FROM game g JOIN season s ON s.id = g.season_id WHERE g.id = ?",
    )
    .bind(game_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::not_found("game"))?;
    let Some(data) = records_book::gather(pool, dynasty_id).await? else {
        return Ok(Vec::new());
    };
    Ok(game_moments(game_id, &data.seasons, &data.players))
}
