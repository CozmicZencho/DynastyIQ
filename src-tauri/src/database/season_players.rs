//! Players' season totals for the coach's team.

use std::collections::HashSet;

use sqlx::{AssertSqlSafe, Row, SqlitePool};

use serde_json::{Map, Value};

use super::schedule::{coach_team_season_id, team_for_season};
use super::{roster, season_stats, seasons};
use crate::error::{AppError, AppResult};
use crate::models::season_players::{
    SEASON_CATEGORIES, SeasonPlayerLine, SeasonPlayerLines, season_number,
};
use crate::models::season_sums::player_overages;
use crate::models::{SeasonTotals, recognized::camel_case};

/// The saved season lines of a team-season, each category in the order saved.
pub async fn lines(pool: &SqlitePool, team_season_id: i64) -> AppResult<SeasonPlayerLines> {
    let mut lines = SeasonPlayerLines::default();
    for category in &SEASON_CATEGORIES {
        let columns: Vec<String> = category
            .columns
            .iter()
            .map(|c| format!("CAST({0} AS REAL) AS {0}", c.field))
            .collect();
        let query = format!(
            "SELECT player_id, {} FROM {} WHERE team_season_id = ? ORDER BY rowid",
            columns.join(", "),
            category.table
        );
        let rows = sqlx::query(AssertSqlSafe(query))
            .bind(team_season_id)
            .fetch_all(pool)
            .await?;
        let found = lines.category_mut(category.name);
        for row in rows {
            let mut line = SeasonPlayerLine {
                player_id: row.try_get(0)?,
                ..Default::default()
            };
            for (i, column) in category.columns.iter().enumerate() {
                let value: Option<f64> = row.try_get(i + 1)?;
                line.values.insert(
                    camel_case(column.field),
                    value.map_or(serde_json::Value::Null, season_number),
                );
            }
            found.push(line);
        }
    }
    Ok(lines)
}

/// What the coach's team's recorded games add up to for each player, to compare
/// with the season totals: the sums of the game lines, the longest `long`, and
/// `games`, the number of game lines. `except_game` leaves one game out.
pub async fn game_totals(
    pool: &SqlitePool,
    season_id: i64,
    team_id: i64,
    except_game: Option<i64>,
) -> AppResult<SeasonPlayerLines> {
    let mut totals = SeasonPlayerLines::default();
    for category in &SEASON_CATEGORIES {
        let Some(table) = category.game_table else {
            continue;
        };
        let columns: Vec<String> = category
            .from_games
            .iter()
            .map(|c| {
                let sum = if *c == "long" { "MAX" } else { "SUM" };
                format!("CAST({sum}(l.{c}) AS REAL)")
            })
            .collect();
        let query = format!(
            "SELECT l.player_id, COUNT(*), {} FROM {table} l JOIN game g ON g.id = l.game_id \
             WHERE g.season_id = ? AND l.team_id = ? AND l.game_id != ? \
             GROUP BY l.player_id ORDER BY l.player_id",
            columns.join(", ")
        );
        let rows = sqlx::query(AssertSqlSafe(query))
            .bind(season_id)
            .bind(team_id)
            .bind(except_game.unwrap_or(-1))
            .fetch_all(pool)
            .await?;
        let found = totals.category_mut(category.name);
        for row in rows {
            let mut line = SeasonPlayerLine {
                player_id: row.try_get(0)?,
                ..Default::default()
            };
            let games: i64 = row.try_get(1)?;
            line.values.insert("games".into(), games.into());
            for (i, column) in category.from_games.iter().enumerate() {
                let value: Option<f64> = row.try_get(i + 2)?;
                line.values.insert(
                    camel_case(column),
                    value.map_or(serde_json::Value::Null, season_number),
                );
            }
            found.push(line);
        }
    }
    Ok(totals)
}

/// Saves the coach's team's players' season totals, replacing every line saved
/// before. Empty lines are dropped. Error fields name the category and row,
/// like `rushing.2.carries`.
pub async fn save(
    pool: &SqlitePool,
    season_id: i64,
    input: SeasonPlayerLines,
) -> AppResult<SeasonTotals> {
    let season_roster = roster::get(pool, season_id).await?;
    let year = season_roster.season.year;
    let on_roster: HashSet<i64> = season_roster.players.iter().map(|e| e.player_id).collect();
    // The recorded games, and the lines saved before: a changed value may not fall below its games.
    let (games, previous) = match team_for_season(pool, season_id).await? {
        Some((team, _)) => {
            let previous = match seasons::get_team_season(pool, team.id, season_id).await? {
                Some(team_season) => lines(pool, team_season.id).await?,
                None => SeasonPlayerLines::default(),
            };
            (game_totals(pool, season_id, team.id, None).await?, previous)
        }
        None => Default::default(),
    };
    let mut prepared = Vec::new();
    for category in &SEASON_CATEGORIES {
        let mut seen = HashSet::new();
        for (row, line) in input.category(category.name).iter().enumerate() {
            let values = category.checked_values(row, line)?;
            if values.iter().all(Option::is_none) {
                continue;
            }
            let field = format!("{}.{row}.playerId", category.name);
            if !on_roster.contains(&line.player_id) {
                return Err(AppError::validation(
                    field,
                    format!(
                        "That player is not on the {year} roster. Add them to the roster first."
                    ),
                ));
            }
            if !seen.insert(line.player_id) {
                return Err(AppError::validation(
                    field,
                    format!("That player already has a {} line.", category.name),
                ));
            }
            let find = |all: &SeasonPlayerLines| {
                all.category(category.name)
                    .iter()
                    .find(|l| l.player_id == line.player_id)
                    .map(|l| l.values.clone())
                    .unwrap_or_default()
            };
            let typed: Map<String, Value> = category
                .columns
                .iter()
                .zip(&values)
                .filter_map(|(c, v)| v.map(|v| (camel_case(c.field), season_number(v))))
                .collect();
            let before = find(&previous);
            let changed = |key: &str| typed.get(key) != before.get(key);
            if let Some(over) = player_overages(category, &typed, &find(&games))
                .into_iter()
                .find(|o| changed(&o.field))
            {
                return Err(AppError::validation(
                    format!("{}.{row}.{}", category.name, over.field),
                    over.season_message(),
                ));
            }
            prepared.push((category, line.player_id, values));
        }
    }
    let team_season_id = coach_team_season_id(pool, season_id, "player season totals").await?;

    let mut tx = pool.begin().await?;
    for category in &SEASON_CATEGORIES {
        sqlx::query(AssertSqlSafe(format!(
            "DELETE FROM {} WHERE team_season_id = ?",
            category.table
        )))
        .bind(team_season_id)
        .execute(&mut *tx)
        .await?;
    }
    for (category, player_id, values) in prepared {
        let columns: Vec<&str> = category.columns.iter().map(|c| c.field).collect();
        let query = format!(
            "INSERT INTO {} (team_season_id, player_id, {}) VALUES (?, ?, {})",
            category.table,
            columns.join(", "),
            vec!["?"; columns.len()].join(", ")
        );
        let mut insert = sqlx::query(AssertSqlSafe(query))
            .bind(team_season_id)
            .bind(player_id);
        for value in values {
            insert = insert.bind(value);
        }
        insert.execute(&mut *tx).await?;
    }
    tx.commit().await?;
    season_stats::get(pool, season_id).await
}
