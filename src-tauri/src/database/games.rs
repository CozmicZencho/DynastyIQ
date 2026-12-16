//! Games: the schedule and final results.

use sqlx::SqlitePool;

use super::{found, ownership, same_dynasty};
use crate::error::{AppError, AppResult};
use crate::models::{Game, GameInput, GameResult, PeriodScore};

pub async fn create(pool: &SqlitePool, season_id: i64, input: GameInput) -> AppResult<Game> {
    let input = input.validated()?;
    check_schedule(pool, season_id, &input, None).await?;
    Ok(sqlx::query_as(
        "INSERT INTO game (season_id, week, phase, name, home_team_id, away_team_id, neutral_site, home_rank, away_rank)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *",
    )
    .bind(season_id)
    .bind(input.week)
    .bind(input.phase)
    .bind(&input.name)
    .bind(input.home_team_id)
    .bind(input.away_team_id)
    .bind(input.neutral_site)
    .bind(input.home_rank)
    .bind(input.away_rank)
    .fetch_one(pool)
    .await?)
}

pub async fn get(pool: &SqlitePool, id: i64) -> AppResult<Game> {
    let game = sqlx::query_as("SELECT * FROM game WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?;
    found(game, format!("Game {id}"))
}

/// A season's games in week order.
pub async fn list_for_season(pool: &SqlitePool, season_id: i64) -> AppResult<Vec<Game>> {
    Ok(
        sqlx::query_as("SELECT * FROM game WHERE season_id = ? ORDER BY week, id")
            .bind(season_id)
            .fetch_all(pool)
            .await?,
    )
}

/// Changes who, when, and where. Results and statistics are kept.
pub async fn update_schedule(pool: &SqlitePool, id: i64, input: GameInput) -> AppResult<Game> {
    let input = input.validated()?;
    let game = get(pool, id).await?;
    let teams_changed = (input.home_team_id, input.away_team_id)
        != (game.home_team_id, game.away_team_id)
        && (input.home_team_id, input.away_team_id) != (game.away_team_id, game.home_team_id);
    if teams_changed && game.status == crate::models::GameStatus::Final {
        return Err(AppError::Conflict(
            "Clear the game's result before changing its teams.".into(),
        ));
    }
    check_schedule(pool, game.season_id, &input, Some(id)).await?;
    Ok(sqlx::query_as(
        "UPDATE game SET week = ?, phase = ?, name = ?, home_team_id = ?, away_team_id = ?,
             neutral_site = ?, home_rank = ?, away_rank = ?
         WHERE id = ? RETURNING *",
    )
    .bind(input.week)
    .bind(input.phase)
    .bind(&input.name)
    .bind(input.home_team_id)
    .bind(input.away_team_id)
    .bind(input.neutral_site)
    .bind(input.home_rank)
    .bind(input.away_rank)
    .bind(id)
    .fetch_one(pool)
    .await?)
}

/// Sets both teams' ranks going into the game (1 to 25, or unranked).
pub async fn set_ranks(
    pool: &SqlitePool,
    id: i64,
    home_rank: Option<i64>,
    away_rank: Option<i64>,
) -> AppResult<Game> {
    get(pool, id).await?;
    Ok(
        sqlx::query_as("UPDATE game SET home_rank = ?, away_rank = ? WHERE id = ? RETURNING *")
            .bind(home_rank)
            .bind(away_rank)
            .bind(id)
            .fetch_one(pool)
            .await?,
    )
}

/// Records the final score, and optionally the score by period.
pub async fn record_result(pool: &SqlitePool, id: i64, result: GameResult) -> AppResult<Game> {
    let game = get(pool, id).await?;
    result.validate_for(&game)?;

    let mut tx = pool.begin().await?;
    sqlx::query(
        "UPDATE game SET status = 'final', home_score = ?, away_score = ?, overtime_periods = ? WHERE id = ?",
    )
    .bind(result.home_score)
    .bind(result.away_score)
    .bind(result.overtime_periods)
    .bind(id)
    .execute(&mut *tx)
    .await?;
    sqlx::query("DELETE FROM game_period_score WHERE game_id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    for score in &result.period_scores {
        sqlx::query(
            "INSERT INTO game_period_score (game_id, team_id, period, points) VALUES (?, ?, ?, ?)",
        )
        .bind(id)
        .bind(score.team_id)
        .bind(score.period)
        .bind(score.points)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    get(pool, id).await
}

/// Returns a game to "scheduled", removing its scores. Statistics are kept.
pub async fn clear_result(pool: &SqlitePool, id: i64) -> AppResult<Game> {
    get(pool, id).await?;
    let mut tx = pool.begin().await?;
    sqlx::query("UPDATE game SET status = 'scheduled', home_score = NULL, away_score = NULL, overtime_periods = 0 WHERE id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM game_period_score WHERE game_id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    get(pool, id).await
}

pub async fn period_scores(pool: &SqlitePool, game_id: i64) -> AppResult<Vec<PeriodScore>> {
    Ok(sqlx::query_as(
        "SELECT team_id, period, points FROM game_period_score WHERE game_id = ? ORDER BY team_id, period",
    )
    .bind(game_id)
    .fetch_all(pool)
    .await?)
}

/// Deletes a game with its statistics.
pub async fn delete(pool: &SqlitePool, id: i64) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM game WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found(format!("Game {id}")));
    }
    Ok(())
}

/// Both teams belong to the season's dynasty, and neither already plays that week.
async fn check_schedule(
    pool: &SqlitePool,
    season_id: i64,
    input: &GameInput,
    except: Option<i64>,
) -> AppResult<()> {
    let dynasty = ownership::season(pool, season_id).await?;
    same_dynasty(
        dynasty,
        ownership::team(pool, input.home_team_id).await?,
        "homeTeamId",
        "The home team",
    )?;
    same_dynasty(
        dynasty,
        ownership::team(pool, input.away_team_id).await?,
        "awayTeamId",
        "The away team",
    )?;

    for team_id in [input.home_team_id, input.away_team_id] {
        let busy: Option<String> = sqlx::query_scalar(
            "SELECT t.school_name FROM game g JOIN team t ON t.id = ?1
             WHERE g.season_id = ?2 AND g.week = ?3 AND (g.home_team_id = ?1 OR g.away_team_id = ?1)
               AND g.id IS NOT ?4
             LIMIT 1",
        )
        .bind(team_id)
        .bind(season_id)
        .bind(input.week)
        .bind(except)
        .fetch_optional(pool)
        .await?;
        if let Some(school) = busy {
            return Err(AppError::Conflict(format!(
                "{school} already has a game in week {}.",
                input.week
            )));
        }
    }
    Ok(())
}

/// Fails unless the team played in the game.
pub(crate) async fn ensure_team_in_game(
    pool: &SqlitePool,
    game_id: i64,
    team_id: i64,
) -> AppResult<Game> {
    let game = get(pool, game_id).await?;
    if team_id != game.home_team_id && team_id != game.away_team_id {
        return Err(AppError::validation(
            "teamId",
            "That team did not play in this game.",
        ));
    }
    Ok(game)
}
