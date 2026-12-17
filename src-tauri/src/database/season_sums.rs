//! What the coach's team's recorded games add up to, and the check that keeps
//! them from adding up to more than the saved season totals (see
//! `models/season_sums.rs`).

use std::collections::HashMap;

use serde_json::{Map, Value};
use sqlx::{AssertSqlSafe, SqlitePool};

use super::{games, season_players, seasons, stats};
use crate::error::AppResult;
use crate::models::season_players::{SEASON_CATEGORIES, SeasonPlayerLines};
use crate::models::season_sums::{
    Overage, add_game_line, player_overage_added, team_overage_added, team_sums,
};
use crate::models::team_trends::TrendGame;
use crate::models::{Game, GameStatus, TEAM_SEASON_COLUMNS, TeamSeasonStats};

/// The team's saved season totals, if any were saved.
pub async fn saved_team_stats(
    pool: &SqlitePool,
    season_id: i64,
    team_id: i64,
) -> AppResult<Option<TeamSeasonStats>> {
    let Some(team_season) = seasons::get_team_season(pool, team_id, season_id).await? else {
        return Ok(None);
    };
    let query = format!(
        "SELECT {} FROM team_season_stats WHERE team_season_id = ?",
        TEAM_SEASON_COLUMNS.join(", ")
    );
    Ok(sqlx::query_as::<_, TeamSeasonStats>(AssertSqlSafe(query))
        .bind(team_season.id)
        .fetch_optional(pool)
        .await?)
}

/// A game from the team's side: its final score (if played) and both box scores.
async fn trend_game(pool: &SqlitePool, game: &Game, team_id: i64) -> AppResult<TrendGame> {
    let home = game.home_team_id == team_id;
    let (team_score, opponent_score) = match (game.status == GameStatus::Final, home) {
        (true, true) => (game.home_score, game.away_score),
        (true, false) => (game.away_score, game.home_score),
        (false, _) => (None, None),
    };
    let (ours, theirs): (Vec<_>, Vec<_>) = stats::team_stats_for_game(pool, game.id)
        .await?
        .into_iter()
        .partition(|s| s.team_id == team_id);
    Ok(TrendGame {
        team_score,
        opponent_score,
        team: ours.into_iter().next(),
        opponent: theirs.into_iter().next(),
    })
}

/// The team's games of a season, by game id.
async fn team_games(
    pool: &SqlitePool,
    season_id: i64,
    team_id: i64,
) -> AppResult<Vec<(i64, TrendGame)>> {
    let mut found = Vec::new();
    for game in games::list_for_season(pool, season_id).await? {
        if game.home_team_id == team_id || game.away_team_id == team_id {
            found.push((game.id, trend_game(pool, &game, team_id).await?));
        }
    }
    Ok(found)
}

/// What the team's recorded games of a season add up to.
pub async fn team_game_totals(
    pool: &SqlitePool,
    season_id: i64,
    team_id: i64,
) -> AppResult<TeamSeasonStats> {
    let games: Vec<TrendGame> = team_games(pool, season_id, team_id)
        .await?
        .into_iter()
        .map(|(_, g)| g)
        .collect();
    Ok(team_sums(&games))
}

/// The team total that changing one game (`change` edits it) would push past
/// the saved season totals, if any. Totals already past them, and totals the
/// change doesn't make bigger, don't count.
pub async fn team_game_overage(
    pool: &SqlitePool,
    season_id: i64,
    team_id: i64,
    game_id: i64,
    change: impl FnOnce(&mut TrendGame),
) -> AppResult<Option<Overage>> {
    let Some(saved) = saved_team_stats(pool, season_id, team_id).await? else {
        return Ok(None);
    };
    let games = team_games(pool, season_id, team_id).await?;
    let before: Vec<TrendGame> = games.iter().map(|(_, g)| g.clone()).collect();
    let mut after = before.clone();
    if let Some(i) = games.iter().position(|(id, _)| *id == game_id) {
        change(&mut after[i]);
    }
    Ok(team_overage_added(
        &saved,
        &team_sums(&before),
        &team_sums(&after),
    ))
}

/// One player's new line in a game: its category, its row on the form, and its
/// values in camelCase.
pub struct NewLine {
    pub category: &'static str,
    pub row: usize,
    pub player_id: i64,
    pub values: Map<String, Value>,
}

/// The first player total that replacing one game's lines with `new` would push
/// past the player's saved season line, as the form field (`rushing.2.yards`)
/// and the overage.
pub async fn player_game_overage(
    pool: &SqlitePool,
    season_id: i64,
    team_id: i64,
    game_id: i64,
    new: &[NewLine],
) -> AppResult<Option<(String, Overage)>> {
    let Some(team_season) = seasons::get_team_season(pool, team_id, season_id).await? else {
        return Ok(None);
    };
    let saved = season_players::lines(pool, team_season.id).await?;
    if SEASON_CATEGORIES
        .iter()
        .all(|c| saved.category(c.name).is_empty())
    {
        return Ok(None);
    }
    let before = season_players::game_totals(pool, season_id, team_id, None).await?;
    let others = season_players::game_totals(pool, season_id, team_id, Some(game_id)).await?;
    let sum_of = |lines: &SeasonPlayerLines, category: &str, player_id: i64| {
        lines
            .category(category)
            .iter()
            .find(|l| l.player_id == player_id)
            .map(|l| l.values.clone())
            .unwrap_or_default()
    };
    let mut afters: HashMap<(&str, i64), Map<String, Value>> = HashMap::new();
    for line in new {
        let Some(category) = SEASON_CATEGORIES.iter().find(|c| c.name == line.category) else {
            continue;
        };
        let after = afters
            .entry((line.category, line.player_id))
            .or_insert_with(|| sum_of(&others, line.category, line.player_id));
        add_game_line(category, after, &line.values);
    }
    for line in new {
        let Some(category) = SEASON_CATEGORIES.iter().find(|c| c.name == line.category) else {
            continue;
        };
        let Some(season) = saved
            .category(line.category)
            .iter()
            .find(|l| l.player_id == line.player_id)
        else {
            continue;
        };
        let after = &afters[&(line.category, line.player_id)];
        let was = sum_of(&before, line.category, line.player_id);
        if let Some(over) = player_overage_added(category, &season.values, &was, after) {
            let key = if over.field == "games" {
                "playerId".to_string()
            } else {
                over.field.clone()
            };
            return Ok(Some((
                format!("{}.{}.{key}", line.category, line.row),
                over,
            )));
        }
    }
    Ok(None)
}
