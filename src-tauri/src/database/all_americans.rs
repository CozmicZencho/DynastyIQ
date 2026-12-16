//! A season's All-American lists, each saved whole.

use std::collections::HashMap;

use sqlx::SqlitePool;

use super::schedule::team_for_season;
use super::{ownership, same_dynasty, seasons, teams};
use crate::error::{AppError, AppResult};
use crate::models::all_americans::{
    AllAmerican, AllAmericanList, AllAmericanListInput, AllAmericanTeam, SeasonAllAmericans,
    position_rank, scope_name, sort_lists,
};
use crate::models::{ClassYear, Team};

#[derive(sqlx::FromRow)]
struct Row {
    id: i64,
    scope: String,
    team: AllAmericanTeam,
    position: String,
    name: String,
    school_id: i64,
    rank: Option<i64>,
    class_year: Option<ClassYear>,
    redshirted: bool,
}

/// A season's lists, with the coach's own players marked.
pub async fn get(pool: &SqlitePool, season_id: i64) -> AppResult<SeasonAllAmericans> {
    let season = seasons::get(pool, season_id).await?;
    let team = team_for_season(pool, season_id)
        .await?
        .map(|(team, _)| team);
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT id, scope, team, position, name, school_id, rank, class_year, redshirted
         FROM all_american WHERE season_id = ? ORDER BY scope, team, slot",
    )
    .bind(season_id)
    .fetch_all(pool)
    .await?;
    let schools: HashMap<i64, Team> = teams::list_for_dynasty(pool, season.dynasty_id)
        .await?
        .into_iter()
        .map(|t| (t.id, t))
        .collect();

    let mut lists: Vec<AllAmericanList> = Vec::new();
    for row in rows {
        let Some(school) = schools.get(&row.school_id).cloned() else {
            continue;
        };
        let entry = AllAmerican {
            id: row.id,
            own: team.as_ref().is_some_and(|t| t.id == school.id),
            position: row.position,
            name: row.name,
            school,
            rank: row.rank,
            class_year: row.class_year,
            redshirted: row.redshirted,
        };
        match lists
            .iter_mut()
            .find(|l| l.scope == row.scope && l.team == row.team)
        {
            Some(list) => list.rows.push(entry),
            None => lists.push(AllAmericanList {
                scope: row.scope,
                team: row.team,
                rows: vec![entry],
            }),
        }
    }
    for list in &mut lists {
        // Stable: rows at the same position keep their saved order.
        list.rows.sort_by_key(|r| position_rank(&r.position));
    }
    sort_lists(&mut lists);
    Ok(SeasonAllAmericans {
        season_id,
        team,
        lists,
    })
}

/// Saves a list, replacing the list with the same season, scope and team.
/// Every row is checked before anything is written.
pub async fn save_list(
    pool: &SqlitePool,
    input: AllAmericanListInput,
) -> AppResult<SeasonAllAmericans> {
    let input = input.validated()?;
    let dynasty = ownership::season(pool, input.season_id).await?;
    for (index, row) in input.rows.iter().enumerate() {
        let school_id = row.school_id.expect("validated rows have a school");
        let field = format!("rows.{index}.schoolId");
        let owner = ownership::team(pool, school_id)
            .await
            .map_err(|_| AppError::validation(&field, "That school isn't in this dynasty."))?;
        same_dynasty(dynasty, owner, &field, "That school")?;
    }

    let mut tx = pool.begin().await?;
    sqlx::query("DELETE FROM all_american WHERE season_id = ? AND scope = ? AND team = ?")
        .bind(input.season_id)
        .bind(&input.scope)
        .bind(input.team)
        .execute(&mut *tx)
        .await?;
    for (slot, row) in input.rows.iter().enumerate() {
        sqlx::query(
            "INSERT INTO all_american
                 (season_id, scope, team, slot, position, name, school_id, rank, class_year, redshirted)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(input.season_id)
        .bind(&input.scope)
        .bind(input.team)
        .bind(slot as i64)
        .bind(&row.position)
        .bind(&row.name)
        .bind(row.school_id)
        .bind(row.rank)
        .bind(row.class_year)
        .bind(row.redshirted)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    get(pool, input.season_id).await
}

/// Deletes a whole list.
pub async fn delete_list(
    pool: &SqlitePool,
    season_id: i64,
    scope: &str,
    team: AllAmericanTeam,
) -> AppResult<SeasonAllAmericans> {
    seasons::get(pool, season_id).await?;
    let scope = scope_name(scope).ok_or_else(|| AppError::not_found("That All-American list"))?;
    sqlx::query("DELETE FROM all_american WHERE season_id = ? AND scope = ? AND team = ?")
        .bind(season_id)
        .bind(scope)
        .bind(team)
        .execute(pool)
        .await?;
    get(pool, season_id).await
}
