//! Seasons, and each team's details for a season.

use sqlx::{AssertSqlSafe, SqlitePool};

use super::{found, ownership, same_dynasty};
use crate::error::{AppError, AppResult};
use crate::models::dynasty::{MAX_YEAR, MIN_YEAR};
use crate::models::validate::in_range;
use crate::models::{Season, TeamSeason, TeamSeasonInput};

const SELECT_SEASON: &str =
    "SELECT s.id, s.dynasty_id, s.year, s.year - d.start_year + 1 AS dynasty_year,
                                    s.has_week_15
                             FROM season s JOIN dynasty d ON d.id = s.dynasty_id";

pub async fn create(pool: &SqlitePool, dynasty_id: i64, year: i64) -> AppResult<Season> {
    in_range("year", "the year", year, MIN_YEAR, MAX_YEAR)?;
    let start_year: Option<i64> = sqlx::query_scalar("SELECT start_year FROM dynasty WHERE id = ?")
        .bind(dynasty_id)
        .fetch_optional(pool)
        .await?;
    let start_year = found(start_year, format!("Dynasty {dynasty_id}"))?;
    if year < start_year {
        return Err(AppError::validation(
            "year",
            format!("The dynasty starts in {start_year}."),
        ));
    }
    let id: i64 =
        sqlx::query_scalar("INSERT INTO season (dynasty_id, year) VALUES (?, ?) RETURNING id")
            .bind(dynasty_id)
            .bind(year)
            .fetch_one(pool)
            .await
            .map_err(|e| match AppError::from(e) {
                AppError::Duplicate(_) => {
                    AppError::Duplicate(format!("The {year} season already exists."))
                }
                other => other,
            })?;
    get(pool, id).await
}

pub async fn get(pool: &SqlitePool, id: i64) -> AppResult<Season> {
    let season = sqlx::query_as(AssertSqlSafe(format!("{SELECT_SEASON} WHERE s.id = ?")))
        .bind(id)
        .fetch_optional(pool)
        .await?;
    found(season, format!("Season {id}"))
}

pub async fn list_for_dynasty(pool: &SqlitePool, dynasty_id: i64) -> AppResult<Vec<Season>> {
    Ok(sqlx::query_as(AssertSqlSafe(format!(
        "{SELECT_SEASON} WHERE s.dynasty_id = ? ORDER BY s.year"
    )))
    .bind(dynasty_id)
    .fetch_all(pool)
    .await?)
}

/// Deletes a season with its games. Coaching stints that start or end in it are deleted too.
pub async fn delete(pool: &SqlitePool, id: i64) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM season WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found(format!("Season {id}")));
    }
    Ok(())
}

/// Creates or updates a team's details for a season.
pub async fn save_team_season(
    pool: &SqlitePool,
    team_id: i64,
    season_id: i64,
    input: TeamSeasonInput,
) -> AppResult<TeamSeason> {
    let input = input.validated()?;
    let dynasty = ownership::season(pool, season_id).await?;
    same_dynasty(
        dynasty,
        ownership::team(pool, team_id).await?,
        "teamId",
        "The team",
    )?;
    Ok(sqlx::query_as(
        "INSERT INTO team_season (team_id, season_id, conference, conference_champion, national_champion,
                                  overall_rating, offense_rating, defense_rating)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (team_id, season_id) DO UPDATE SET
             conference = excluded.conference, conference_champion = excluded.conference_champion,
             national_champion = excluded.national_champion, overall_rating = excluded.overall_rating,
             offense_rating = excluded.offense_rating, defense_rating = excluded.defense_rating
         RETURNING *",
    )
    .bind(team_id)
    .bind(season_id)
    .bind(&input.conference)
    .bind(input.conference_champion)
    .bind(input.national_champion)
    .bind(input.overall_rating)
    .bind(input.offense_rating)
    .bind(input.defense_rating)
    .fetch_one(pool)
    .await?)
}

pub async fn get_team_season(
    pool: &SqlitePool,
    team_id: i64,
    season_id: i64,
) -> AppResult<Option<TeamSeason>> {
    Ok(
        sqlx::query_as("SELECT * FROM team_season WHERE team_id = ? AND season_id = ?")
            .bind(team_id)
            .bind(season_id)
            .fetch_optional(pool)
            .await?,
    )
}

pub async fn list_team_seasons(pool: &SqlitePool, season_id: i64) -> AppResult<Vec<TeamSeason>> {
    Ok(
        sqlx::query_as("SELECT * FROM team_season WHERE season_id = ? ORDER BY id")
            .bind(season_id)
            .fetch_all(pool)
            .await?,
    )
}
