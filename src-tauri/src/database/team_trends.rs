//! Team trends: the coach's team's season-by-season scoring, yards, and turnover margin.

use sqlx::{AssertSqlSafe, SqlitePool};

use super::career::coached;
use super::schedule::stint_for_season;
use super::{dynasties, games, seasons, stats};
use crate::error::AppResult;
use crate::models::team_trends::{TeamTrends, TrendGame, season_trend};
use crate::models::{GameStatus, TEAM_SEASON_COLUMNS, TeamSeasonStats};

/// Every season of a dynasty, oldest first. Each season counts the coached
/// games of the coach's team that season and its saved season totals.
pub async fn get(pool: &SqlitePool, dynasty_id: i64) -> AppResult<TeamTrends> {
    dynasties::get(pool, dynasty_id).await?;
    let mut list = seasons::list_for_dynasty(pool, dynasty_id).await?;
    list.sort_by_key(|s| s.year);
    let mut trends = Vec::with_capacity(list.len());
    for season in list {
        let stint = stint_for_season(pool, season.id).await?;
        let mut totals = TeamSeasonStats::default();
        let mut trend_games = Vec::new();
        if let Some((team, stint)) = &stint {
            if let Some(team_season) = seasons::get_team_season(pool, team.id, season.id).await? {
                let query = format!(
                    "SELECT {} FROM team_season_stats WHERE team_season_id = ?",
                    TEAM_SEASON_COLUMNS.join(", ")
                );
                if let Some(saved) = sqlx::query_as::<_, TeamSeasonStats>(AssertSqlSafe(query))
                    .bind(team_season.id)
                    .fetch_optional(pool)
                    .await?
                {
                    totals = saved;
                }
            }
            for game in games::list_for_season(pool, season.id).await? {
                if !coached(stint, season.year, &game) {
                    continue;
                }
                let home = game.home_team_id == team.id;
                let (team_score, opponent_score) = if game.status == GameStatus::Final {
                    if home {
                        (game.home_score, game.away_score)
                    } else {
                        (game.away_score, game.home_score)
                    }
                } else {
                    (None, None)
                };
                let (ours, theirs): (Vec<_>, Vec<_>) = stats::team_stats_for_game(pool, game.id)
                    .await?
                    .into_iter()
                    .partition(|s| s.team_id == team.id);
                trend_games.push(TrendGame {
                    team_score,
                    opponent_score,
                    team: ours.into_iter().next(),
                    opponent: theirs.into_iter().next(),
                });
            }
        }
        trends.push(season_trend(
            season.id,
            season.year,
            stint.map(|(team, _)| team),
            &totals,
            &trend_games,
        ));
    }
    Ok(TeamTrends { seasons: trends })
}
