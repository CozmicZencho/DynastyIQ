//! The coaching career dashboard, worked out from the dynasty overview and the playoff bracket.

use std::collections::HashMap;

use sqlx::SqlitePool;

use super::overview;
use crate::error::AppResult;
use crate::models::{CareerDashboard, career_dashboard};

/// The coach's career split by role, school, season, and kind of game.
/// `None` if the dynasty has no coach.
pub async fn get(pool: &SqlitePool, dynasty_id: i64) -> AppResult<Option<CareerDashboard>> {
    let Some(overview) = overview::get(pool, dynasty_id).await? else {
        return Ok(None);
    };
    let champions: HashMap<i64, i64> = sqlx::query_as(
        "SELECT r.season_id, r.winner_team_id FROM playoff_result r
         JOIN season s ON s.id = r.season_id
         WHERE s.dynasty_id = ? AND r.round = 'championship'",
    )
    .bind(dynasty_id)
    .fetch_all(pool)
    .await?
    .into_iter()
    .collect();
    Ok(Some(career_dashboard(overview, &champions)))
}
