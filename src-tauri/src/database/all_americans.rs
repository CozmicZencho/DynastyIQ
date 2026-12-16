//! A season's All-American lists, each saved whole. Only the coach's team's
//! players are kept.

use sqlx::SqlitePool;

use super::schedule::team_for_season;
use super::seasons;
use crate::error::{AppError, AppResult};
use crate::models::ClassYear;
use crate::models::all_americans::{
    AllAmerican, AllAmericanList, AllAmericanListInput, AllAmericanTeam, SeasonAllAmericans,
    position_rank, scope_name, sort_lists,
};

#[derive(sqlx::FromRow)]
struct Row {
    id: i64,
    scope: String,
    team: AllAmericanTeam,
    position: String,
    name: String,
    rank: Option<i64>,
    class_year: Option<ClassYear>,
    redshirted: bool,
}

/// A season's lists of the coach's players.
pub async fn get(pool: &SqlitePool, season_id: i64) -> AppResult<SeasonAllAmericans> {
    seasons::get(pool, season_id).await?;
    let team = team_for_season(pool, season_id)
        .await?
        .map(|(team, _)| team);
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT id, scope, team, position, name, rank, class_year, redshirted
         FROM all_american WHERE season_id = ? ORDER BY scope, team, slot",
    )
    .bind(season_id)
    .fetch_all(pool)
    .await?;

    let mut lists: Vec<AllAmericanList> = Vec::new();
    for row in rows {
        let entry = AllAmerican {
            id: row.id,
            position: row.position,
            name: row.name,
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

/// Saves a list of the coach's players, replacing the list with the same
/// season, scope and team. Every row is checked before anything is written;
/// a list with no rows is removed.
pub async fn save_list(
    pool: &SqlitePool,
    input: AllAmericanListInput,
) -> AppResult<SeasonAllAmericans> {
    let input = input.validated()?;
    let season = seasons::get(pool, input.season_id).await?;
    let Some((team, _)) = team_for_season(pool, input.season_id).await? else {
        return Err(AppError::Conflict(format!(
            "The coach had no team in {}, so there are no All-Americans to record.",
            season.year
        )));
    };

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
        .bind(team.id)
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
