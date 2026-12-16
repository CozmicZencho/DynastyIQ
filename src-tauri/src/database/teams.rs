//! Teams and the other names the game uses for them.

use sqlx::SqlitePool;

use super::{found, ownership};
use crate::error::{AppError, AppResult};
use crate::models::validate::required_text;
use crate::models::{FCS_TEAM_NAME, Team, TeamAlias, TeamInput};

pub async fn create(pool: &SqlitePool, dynasty_id: i64, input: TeamInput) -> AppResult<Team> {
    let input = input.validated()?;
    ownership::dynasty(pool, dynasty_id).await?;
    sqlx::query_as(
        "INSERT INTO team (dynasty_id, school_name, nickname, abbreviation, conference)
         VALUES (?, ?, ?, ?, ?) RETURNING *",
    )
    .bind(dynasty_id)
    .bind(&input.school_name)
    .bind(&input.nickname)
    .bind(&input.abbreviation)
    .bind(&input.conference)
    .fetch_one(pool)
    .await
    .map_err(|e| duplicate_school(e, &input.school_name))
}

pub async fn get(pool: &SqlitePool, id: i64) -> AppResult<Team> {
    let team = sqlx::query_as("SELECT * FROM team WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?;
    found(team, format!("Team {id}"))
}

pub async fn list_for_dynasty(pool: &SqlitePool, dynasty_id: i64) -> AppResult<Vec<Team>> {
    Ok(sqlx::query_as(
        "SELECT * FROM team WHERE dynasty_id = ? ORDER BY school_name COLLATE NOCASE",
    )
    .bind(dynasty_id)
    .fetch_all(pool)
    .await?)
}

/// Changes a team's names and conference. The generic FCS opponent has no conference.
pub async fn update(pool: &SqlitePool, id: i64, input: TeamInput) -> AppResult<Team> {
    let input = input.validated()?;
    if input.conference.is_some() && get(pool, id).await?.fcs {
        return Err(AppError::validation(
            "conference",
            "The FCS opponent does not have an FBS conference.",
        ));
    }
    let team = sqlx::query_as(
        "UPDATE team SET school_name = ?, nickname = ?, abbreviation = ?, conference = ?
         WHERE id = ? RETURNING *",
    )
    .bind(&input.school_name)
    .bind(&input.nickname)
    .bind(&input.abbreviation)
    .bind(&input.conference)
    .bind(id)
    .fetch_optional(pool)
    .await
    .map_err(|e| duplicate_school(e, &input.school_name))?;
    found(team, format!("Team {id}"))
}

pub async fn delete(pool: &SqlitePool, id: i64) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM team WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found(format!("Team {id}")));
    }
    Ok(())
}

/// Adds another name for a team, such as "TERPS". A name can only belong to one team in a dynasty.
pub async fn add_alias(pool: &SqlitePool, team_id: i64, alias: &str) -> AppResult<TeamAlias> {
    let alias = required_text("alias", "a name", alias, 60)?;
    let dynasty_id = ownership::team(pool, team_id).await?;
    if let Some(other) = find_by_name(pool, dynasty_id, &alias).await?
        && other.id != team_id
    {
        return Err(AppError::Conflict(format!(
            "\"{alias}\" is already used for {}.",
            other.school_name
        )));
    }
    sqlx::query_as("INSERT INTO team_alias (team_id, alias) VALUES (?, ?) RETURNING *")
        .bind(team_id)
        .bind(&alias)
        .fetch_one(pool)
        .await
        .map_err(|e| match AppError::from(e) {
            AppError::Duplicate(_) => {
                AppError::Duplicate(format!("\"{alias}\" is already listed for this team."))
            }
            other => other,
        })
}

pub async fn list_aliases(pool: &SqlitePool, team_id: i64) -> AppResult<Vec<TeamAlias>> {
    Ok(
        sqlx::query_as("SELECT * FROM team_alias WHERE team_id = ? ORDER BY alias COLLATE NOCASE")
            .bind(team_id)
            .fetch_all(pool)
            .await?,
    )
}

/// Every other name in a dynasty, for every team.
pub async fn list_aliases_for_dynasty(
    pool: &SqlitePool,
    dynasty_id: i64,
) -> AppResult<Vec<TeamAlias>> {
    Ok(sqlx::query_as(
        "SELECT a.* FROM team_alias a JOIN team t ON t.id = a.team_id
         WHERE t.dynasty_id = ? ORDER BY a.alias COLLATE NOCASE",
    )
    .bind(dynasty_id)
    .fetch_all(pool)
    .await?)
}

pub async fn remove_alias(pool: &SqlitePool, alias_id: i64) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM team_alias WHERE id = ?")
        .bind(alias_id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found(format!("Team name {alias_id}")));
    }
    Ok(())
}

/// Finds a team by school name, nickname (if no other team has it), abbreviation, or alias,
/// ignoring case. The game names its stand-in FCS schools by region ("FCS East",
/// "FCS Northwest"); any name that starts with the word FCS is the generic FCS opponent.
/// Used to match the names shown on game screens.
pub async fn find_by_name(
    pool: &SqlitePool,
    dynasty_id: i64,
    name: &str,
) -> AppResult<Option<Team>> {
    let name = name.trim();
    let name = if is_fcs_name(name) {
        FCS_TEAM_NAME
    } else {
        name
    };
    Ok(sqlx::query_as(
        "SELECT t.* FROM team t
         WHERE t.dynasty_id = ?1 AND (
             t.school_name = ?2 COLLATE NOCASE OR
             -- Many teams share a nickname (Tigers, Bulldogs); only a unique one identifies a team.
             (t.nickname = ?2 COLLATE NOCASE AND (SELECT count(*) FROM team o
                 WHERE o.dynasty_id = ?1 AND o.nickname = ?2 COLLATE NOCASE) = 1) OR
             t.abbreviation = ?2 COLLATE NOCASE OR
             EXISTS (SELECT 1 FROM team_alias a WHERE a.team_id = t.id AND a.alias = ?2 COLLATE NOCASE))
         ORDER BY (t.school_name = ?2 COLLATE NOCASE) DESC, t.id
         LIMIT 1",
    )
    .bind(dynasty_id)
    .bind(name)
    .fetch_optional(pool)
    .await?)
}

/// Whether a name shown on a game screen stands for an FCS school: "FCS" on its own
/// or followed by a region, such as "FCS East".
pub fn is_fcs_name(name: &str) -> bool {
    let mut words = name.split_whitespace();
    words
        .next()
        .is_some_and(|first| first.eq_ignore_ascii_case(FCS_TEAM_NAME))
}

fn duplicate_school(error: sqlx::Error, school: &str) -> AppError {
    match AppError::from(error) {
        AppError::Duplicate(_) => {
            AppError::Duplicate(format!("{school} is already in this dynasty."))
        }
        other => other,
    }
}
