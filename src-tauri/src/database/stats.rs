//! Team box scores and player statistic lines. Saving replaces any earlier
//! values for the same team (or player) in the same game.

use sqlx::{AssertSqlSafe, SqlitePool};

use super::{games, ownership, same_dynasty};
use crate::error::{AppError, AppResult};
use crate::models::{PassingLine, ReceivingLine, RushingLine, TeamGameStats};

/// `INSERT ... ON CONFLICT (keys) DO UPDATE SET` for every non-key column.
pub(crate) fn upsert_sql(table: &str, keys: &[&str], columns: &[&str]) -> String {
    let all: Vec<&str> = keys.iter().chain(columns).copied().collect();
    let placeholders = vec!["?"; all.len()].join(", ");
    let updates: Vec<String> = columns
        .iter()
        .map(|c| format!("{c} = excluded.{c}"))
        .collect();
    format!(
        "INSERT INTO {table} ({}) VALUES ({placeholders}) ON CONFLICT ({}) DO UPDATE SET {}",
        all.join(", "),
        keys.join(", "),
        updates.join(", ")
    )
}

const TEAM_STATS_COLUMNS: [&str; 30] = [
    "first_downs",
    "total_offense",
    "total_plays",
    "rush_attempts",
    "rush_yards",
    "rush_tds",
    "completions",
    "pass_attempts",
    "pass_tds",
    "passing_yards",
    "third_down_conversions",
    "third_down_attempts",
    "fourth_down_conversions",
    "fourth_down_attempts",
    "two_point_conversions",
    "two_point_attempts",
    "red_zone_tds",
    "red_zone_fgs",
    "red_zone_pct",
    "turnovers",
    "fumbles_lost",
    "interceptions_thrown",
    "punt_return_yards",
    "kick_return_yards",
    "total_yards",
    "punts",
    "punt_average",
    "penalties",
    "penalty_yards",
    "time_of_possession_seconds",
];

pub async fn save_team_stats(pool: &SqlitePool, stats: &TeamGameStats) -> AppResult<TeamGameStats> {
    stats.validate()?;
    games::ensure_team_in_game(pool, stats.game_id, stats.team_id).await?;
    let s = stats;
    sqlx::query(AssertSqlSafe(upsert_sql(
        "game_team_stats",
        &["game_id", "team_id"],
        &TEAM_STATS_COLUMNS,
    )))
    .bind(s.game_id)
    .bind(s.team_id)
    .bind(s.first_downs)
    .bind(s.total_offense)
    .bind(s.total_plays)
    .bind(s.rush_attempts)
    .bind(s.rush_yards)
    .bind(s.rush_tds)
    .bind(s.completions)
    .bind(s.pass_attempts)
    .bind(s.pass_tds)
    .bind(s.passing_yards)
    .bind(s.third_down_conversions)
    .bind(s.third_down_attempts)
    .bind(s.fourth_down_conversions)
    .bind(s.fourth_down_attempts)
    .bind(s.two_point_conversions)
    .bind(s.two_point_attempts)
    .bind(s.red_zone_tds)
    .bind(s.red_zone_fgs)
    .bind(s.red_zone_pct)
    .bind(s.turnovers)
    .bind(s.fumbles_lost)
    .bind(s.interceptions_thrown)
    .bind(s.punt_return_yards)
    .bind(s.kick_return_yards)
    .bind(s.total_yards)
    .bind(s.punts)
    .bind(s.punt_average)
    .bind(s.penalties)
    .bind(s.penalty_yards)
    .bind(s.time_of_possession_seconds)
    .execute(pool)
    .await?;
    Ok(
        sqlx::query_as("SELECT * FROM game_team_stats WHERE game_id = ? AND team_id = ?")
            .bind(stats.game_id)
            .bind(stats.team_id)
            .fetch_one(pool)
            .await?,
    )
}

/// Both teams' box scores for a game (home team first when both are recorded).
pub async fn team_stats_for_game(pool: &SqlitePool, game_id: i64) -> AppResult<Vec<TeamGameStats>> {
    Ok(sqlx::query_as(
        "SELECT s.* FROM game_team_stats s JOIN game g ON g.id = s.game_id
         WHERE s.game_id = ? ORDER BY (s.team_id = g.home_team_id) DESC",
    )
    .bind(game_id)
    .fetch_all(pool)
    .await?)
}

pub async fn delete_team_stats(pool: &SqlitePool, game_id: i64, team_id: i64) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM game_team_stats WHERE game_id = ? AND team_id = ?")
        .bind(game_id)
        .bind(team_id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found("That box score"));
    }
    Ok(())
}

/// The player must be in the game's dynasty and the team must have played in the game.
async fn check_player_line(
    pool: &SqlitePool,
    game_id: i64,
    player_id: i64,
    team_id: i64,
) -> AppResult<()> {
    games::ensure_team_in_game(pool, game_id, team_id).await?;
    let dynasty = ownership::game(pool, game_id).await?;
    same_dynasty(
        dynasty,
        ownership::player(pool, player_id).await?,
        "playerId",
        "The player",
    )
}

pub async fn save_passing(pool: &SqlitePool, line: &PassingLine) -> AppResult<PassingLine> {
    line.validate()?;
    check_player_line(pool, line.game_id, line.player_id, line.team_id).await?;
    sqlx::query(AssertSqlSafe(upsert_sql(
        "player_game_passing",
        &["game_id", "player_id"],
        &[
            "team_id",
            "rating",
            "yards",
            "tds",
            "interceptions",
            "long",
            "sacks",
            "completions",
            "attempts",
        ],
    )))
    .bind(line.game_id)
    .bind(line.player_id)
    .bind(line.team_id)
    .bind(line.rating)
    .bind(line.yards)
    .bind(line.tds)
    .bind(line.interceptions)
    .bind(line.long)
    .bind(line.sacks)
    .bind(line.completions)
    .bind(line.attempts)
    .execute(pool)
    .await?;
    Ok(
        sqlx::query_as("SELECT * FROM player_game_passing WHERE game_id = ? AND player_id = ?")
            .bind(line.game_id)
            .bind(line.player_id)
            .fetch_one(pool)
            .await?,
    )
}

pub async fn save_rushing(pool: &SqlitePool, line: &RushingLine) -> AppResult<RushingLine> {
    line.validate()?;
    check_player_line(pool, line.game_id, line.player_id, line.team_id).await?;
    sqlx::query(AssertSqlSafe(upsert_sql(
        "player_game_rushing",
        &["game_id", "player_id"],
        &[
            "team_id",
            "carries",
            "yards",
            "tds",
            "fumbles",
            "broken_tackles",
            "yards_after_contact",
            "long",
            "runs_20_plus",
        ],
    )))
    .bind(line.game_id)
    .bind(line.player_id)
    .bind(line.team_id)
    .bind(line.carries)
    .bind(line.yards)
    .bind(line.tds)
    .bind(line.fumbles)
    .bind(line.broken_tackles)
    .bind(line.yards_after_contact)
    .bind(line.long)
    .bind(line.runs_20_plus)
    .execute(pool)
    .await?;
    Ok(
        sqlx::query_as("SELECT * FROM player_game_rushing WHERE game_id = ? AND player_id = ?")
            .bind(line.game_id)
            .bind(line.player_id)
            .fetch_one(pool)
            .await?,
    )
}

pub async fn save_receiving(pool: &SqlitePool, line: &ReceivingLine) -> AppResult<ReceivingLine> {
    line.validate()?;
    check_player_line(pool, line.game_id, line.player_id, line.team_id).await?;
    sqlx::query(AssertSqlSafe(upsert_sql(
        "player_game_receiving",
        &["game_id", "player_id"],
        &[
            "team_id",
            "receptions",
            "yards",
            "tds",
            "run_after_catch",
            "long",
            "drops",
        ],
    )))
    .bind(line.game_id)
    .bind(line.player_id)
    .bind(line.team_id)
    .bind(line.receptions)
    .bind(line.yards)
    .bind(line.tds)
    .bind(line.run_after_catch)
    .bind(line.long)
    .bind(line.drops)
    .execute(pool)
    .await?;
    Ok(
        sqlx::query_as("SELECT * FROM player_game_receiving WHERE game_id = ? AND player_id = ?")
            .bind(line.game_id)
            .bind(line.player_id)
            .fetch_one(pool)
            .await?,
    )
}

/// Player lines for a game, most yards first.
pub async fn passing_for_game(pool: &SqlitePool, game_id: i64) -> AppResult<Vec<PassingLine>> {
    Ok(sqlx::query_as(
        "SELECT * FROM player_game_passing WHERE game_id = ? ORDER BY yards DESC, player_id",
    )
    .bind(game_id)
    .fetch_all(pool)
    .await?)
}

pub async fn rushing_for_game(pool: &SqlitePool, game_id: i64) -> AppResult<Vec<RushingLine>> {
    Ok(sqlx::query_as(
        "SELECT * FROM player_game_rushing WHERE game_id = ? ORDER BY yards DESC, player_id",
    )
    .bind(game_id)
    .fetch_all(pool)
    .await?)
}

pub async fn receiving_for_game(pool: &SqlitePool, game_id: i64) -> AppResult<Vec<ReceivingLine>> {
    Ok(sqlx::query_as(
        "SELECT * FROM player_game_receiving WHERE game_id = ? ORDER BY yards DESC, player_id",
    )
    .bind(game_id)
    .fetch_all(pool)
    .await?)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PlayerStatCategory {
    Passing,
    Rushing,
    Receiving,
}

pub async fn delete_player_line(
    pool: &SqlitePool,
    category: PlayerStatCategory,
    game_id: i64,
    player_id: i64,
) -> AppResult<()> {
    let table = match category {
        PlayerStatCategory::Passing => "player_game_passing",
        PlayerStatCategory::Rushing => "player_game_rushing",
        PlayerStatCategory::Receiving => "player_game_receiving",
    };
    let result = sqlx::query(AssertSqlSafe(format!(
        "DELETE FROM {table} WHERE game_id = ? AND player_id = ?"
    )))
    .bind(game_id)
    .bind(player_id)
    .execute(pool)
    .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found("That statistic line"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn upsert_sql_updates_every_non_key_column() {
        assert_eq!(
            upsert_sql("t", &["a", "b"], &["c", "d"]),
            "INSERT INTO t (a, b, c, d) VALUES (?, ?, ?, ?) ON CONFLICT (a, b) DO UPDATE SET c = excluded.c, d = excluded.d"
        );
    }
}
