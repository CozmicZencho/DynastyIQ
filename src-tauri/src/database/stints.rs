//! Coaching stints: which team a coach led, in which role, and when.
//!
//! A coach's stints may not overlap: a new job starts after the previous one ends.

use sqlx::{AssertSqlSafe, SqlitePool};

use super::{found, ownership, same_dynasty, seasons};
use crate::error::{AppError, AppResult};
use crate::models::dynasty::{CalendarPoint, ensure_end_after_start, spans_overlap, validate_week};
use crate::models::{CoachingStint, NewCoachingStint, StintEnd};

const SELECT_STINT: &str = "SELECT cs.*, ss.year AS start_year, es.year AS end_year
                            FROM coaching_stint cs
                            JOIN season ss ON ss.id = cs.start_season_id
                            LEFT JOIN season es ON es.id = cs.end_season_id";

pub async fn create(
    pool: &SqlitePool,
    coach_id: i64,
    input: NewCoachingStint,
) -> AppResult<CoachingStint> {
    validate_week("startWeek", input.start_week)?;
    let dynasty = ownership::coach(pool, coach_id).await?;
    same_dynasty(
        dynasty,
        ownership::team(pool, input.team_id).await?,
        "teamId",
        "The team",
    )?;
    same_dynasty(
        dynasty,
        ownership::season(pool, input.start_season_id).await?,
        "startSeasonId",
        "The season",
    )?;

    if super::teams::get(pool, input.team_id).await?.fcs {
        return Err(AppError::validation(
            "teamId",
            "The FCS opponent cannot be the coach's team.",
        ));
    }

    let start = CalendarPoint {
        year: seasons::get(pool, input.start_season_id).await?.year,
        week: input.start_week,
    };
    ensure_no_overlap(pool, coach_id, None, start, None).await?;

    let id: i64 = sqlx::query_scalar(
        "INSERT INTO coaching_stint (coach_id, team_id, role, start_season_id, start_week)
         VALUES (?, ?, ?, ?, ?) RETURNING id",
    )
    .bind(coach_id)
    .bind(input.team_id)
    .bind(input.role)
    .bind(input.start_season_id)
    .bind(input.start_week)
    .fetch_one(pool)
    .await?;
    get(pool, id).await
}

pub async fn get(pool: &SqlitePool, id: i64) -> AppResult<CoachingStint> {
    let stint = sqlx::query_as(AssertSqlSafe(format!("{SELECT_STINT} WHERE cs.id = ?")))
        .bind(id)
        .fetch_optional(pool)
        .await?;
    found(stint, format!("Coaching stint {id}"))
}

/// A coach's stints in order, oldest first.
pub async fn list_for_coach(pool: &SqlitePool, coach_id: i64) -> AppResult<Vec<CoachingStint>> {
    Ok(sqlx::query_as(AssertSqlSafe(format!(
        "{SELECT_STINT} WHERE cs.coach_id = ? ORDER BY ss.year, cs.start_week, cs.id"
    )))
    .bind(coach_id)
    .fetch_all(pool)
    .await?)
}

/// The stint that has not ended yet, if any.
pub async fn current(pool: &SqlitePool, coach_id: i64) -> AppResult<Option<CoachingStint>> {
    Ok(list_for_coach(pool, coach_id)
        .await?
        .into_iter()
        .find(CoachingStint::is_current))
}

/// Ends a stint (or changes when and why it ended).
pub async fn end(pool: &SqlitePool, id: i64, input: StintEnd) -> AppResult<CoachingStint> {
    validate_week("endWeek", input.end_week)?;
    let stint = get(pool, id).await?;
    let dynasty = ownership::coach(pool, stint.coach_id).await?;
    same_dynasty(
        dynasty,
        ownership::season(pool, input.end_season_id).await?,
        "endSeasonId",
        "The season",
    )?;

    let start = CalendarPoint {
        year: stint.start_year,
        week: stint.start_week,
    };
    let end = CalendarPoint {
        year: seasons::get(pool, input.end_season_id).await?.year,
        week: input.end_week,
    };
    ensure_end_after_start(start, end)?;
    ensure_no_overlap(pool, stint.coach_id, Some(id), start, Some(end)).await?;

    sqlx::query(
        "UPDATE coaching_stint SET end_season_id = ?, end_week = ?, end_reason = ? WHERE id = ?",
    )
    .bind(input.end_season_id)
    .bind(input.end_week)
    .bind(input.end_reason)
    .bind(id)
    .execute(pool)
    .await?;
    get(pool, id).await
}

pub async fn delete(pool: &SqlitePool, id: i64) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM coaching_stint WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found(format!("Coaching stint {id}")));
    }
    Ok(())
}

pub(crate) async fn ensure_no_overlap(
    pool: &SqlitePool,
    coach_id: i64,
    except: Option<i64>,
    start: CalendarPoint,
    end: Option<CalendarPoint>,
) -> AppResult<()> {
    for other in list_for_coach(pool, coach_id).await? {
        if Some(other.id) == except {
            continue;
        }
        let other_start = CalendarPoint {
            year: other.start_year,
            week: other.start_week,
        };
        let other_end = other
            .end_year
            .zip(other.end_week)
            .map(|(year, week)| CalendarPoint { year, week });
        if spans_overlap((start, end), (other_start, other_end)) {
            let message = if other.is_current() {
                "The coach's current job must end before a new one starts.".to_owned()
            } else {
                let years = match other.end_year {
                    Some(end) if end == other.start_year => end.to_string(),
                    Some(end) => format!("{}–{end}", other.start_year),
                    None => format!("{}–present", other.start_year),
                };
                format!("This overlaps the coach's {years} job.")
            };
            return Err(AppError::Conflict(message));
        }
    }
    Ok(())
}
