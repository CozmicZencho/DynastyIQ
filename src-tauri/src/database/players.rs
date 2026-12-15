//! Players and season rosters.

use sqlx::{AssertSqlSafe, SqlitePool};

use super::{found, ownership, same_dynasty};
use crate::error::{AppError, AppResult};
use crate::models::{
    CareerSeason, Player, PlayerInput, RosterEntry, RosterEntryInput, check_career,
};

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
    check_fits_career(pool, player_id, team_season_id, &input).await?;
    let id = write_roster_entry(pool, player_id, team_season_id, &input).await?;
    get_roster_entry(pool, id).await
}

/// Writes a roster entry that has been validated and checked. Returns its id.
pub(crate) async fn write_roster_entry<'c, E>(
    executor: E,
    player_id: i64,
    team_season_id: i64,
    input: &RosterEntryInput,
) -> AppResult<i64>
where
    E: sqlx::Executor<'c, Database = sqlx::Sqlite>,
{
    Ok(sqlx::query_scalar(
        "INSERT INTO player_season (player_id, team_season_id, jersey_number, class_year, redshirting, redshirted,
                                    position, overall, nil, dev_trait)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (player_id, team_season_id) DO UPDATE SET
             jersey_number = excluded.jersey_number, class_year = excluded.class_year,
             redshirting = excluded.redshirting, redshirted = excluded.redshirted,
             position = excluded.position, overall = excluded.overall,
             nil = excluded.nil, dev_trait = excluded.dev_trait
         RETURNING id",
    )
    .bind(player_id)
    .bind(team_season_id)
    .bind(input.jersey_number)
    .bind(input.class_year)
    .bind(input.redshirting)
    .bind(input.redshirted)
    .bind(&input.position)
    .bind(input.overall)
    .bind(input.nil)
    .bind(input.dev_trait)
    .fetch_one(executor)
    .await?)
}

/// Checks the entry against the player's other seasons: one team per year,
/// and a career that fits together (see [`check_career`]).
pub(crate) async fn check_fits_career(
    pool: &SqlitePool,
    player_id: i64,
    team_season_id: i64,
    input: &RosterEntryInput,
) -> AppResult<()> {
    let year: i64 = sqlx::query_scalar(
        "SELECT s.year FROM team_season ts JOIN season s ON s.id = ts.season_id WHERE ts.id = ?",
    )
    .bind(team_season_id)
    .fetch_one(pool)
    .await?;
    let others: Vec<(i64, String, CareerSeason)> = sqlx::query_as::<_, (i64, String, i64, Option<crate::models::ClassYear>, bool, bool)>(
        "SELECT ps.team_season_id, t.school_name, s.year, ps.class_year, ps.redshirting, ps.redshirted
         FROM player_season ps
         JOIN team_season ts ON ts.id = ps.team_season_id
         JOIN team t ON t.id = ts.team_id
         JOIN season s ON s.id = ts.season_id
         WHERE ps.player_id = ? AND ps.team_season_id <> ?",
    )
    .bind(player_id)
    .bind(team_season_id)
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|(ts, school, year, class_year, redshirting, redshirted)| {
        (ts, school, CareerSeason { year, class_year, redshirting, redshirted })
    })
    .collect();

    if let Some((_, school, _)) = others.iter().find(|(_, _, s)| s.year == year) {
        return Err(AppError::Conflict(format!(
            "The player is already on {school}'s {year} roster."
        )));
    }
    let mut career: Vec<CareerSeason> = others.into_iter().map(|(_, _, s)| s).collect();
    career.push(CareerSeason {
        year,
        class_year: input.class_year,
        redshirting: input.redshirting,
        redshirted: input.redshirted,
    });
    check_career(&career)
}

const SELECT_ROSTER: &str = "SELECT ps.*, p.first_name, p.last_name FROM player_season ps JOIN player p ON p.id = ps.player_id";

pub async fn get_roster_entry(pool: &SqlitePool, id: i64) -> AppResult<RosterEntry> {
    let entry = sqlx::query_as(AssertSqlSafe(format!("{SELECT_ROSTER} WHERE ps.id = ?")))
        .bind(id)
        .fetch_optional(pool)
        .await?;
    found(entry, format!("Roster entry {id}"))
}

/// A team's roster for one season, by jersey number.
pub async fn roster(pool: &SqlitePool, team_season_id: i64) -> AppResult<Vec<RosterEntry>> {
    Ok(sqlx::query_as(AssertSqlSafe(format!(
        "{SELECT_ROSTER} WHERE ps.team_season_id = ? ORDER BY ps.jersey_number IS NULL, ps.jersey_number, p.last_name"
    )))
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
