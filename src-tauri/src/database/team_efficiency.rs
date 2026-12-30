//! The team efficiency profile for a season, from the recorded box scores.

use sqlx::SqlitePool;

use super::career::coached;
use super::schedule::stint_for_season;
use super::{games, seasons, stats, teams};
use crate::error::AppResult;
use crate::models::{
    GameBoxScores, GameEfficiency, ScoredGame, TYPICAL_YARDS_PER_PLAY, TeamEfficiency,
    advanced_measures, efficiency_measures, week_label, yards_per_play,
};

/// The coach's team's efficiency profile for a season. Only games the coach
/// coached with the team's box score recorded count; the opponent's box score
/// feeds the defensive measures when it was recorded too. Each such game is
/// also scored on its own, for the game charts.
pub async fn get(pool: &SqlitePool, season_id: i64) -> AppResult<TeamEfficiency> {
    let season = seasons::get(pool, season_id).await?;
    let stint = stint_for_season(pool, season_id).await?;
    let mut box_scores = Vec::new();
    let mut by_game = Vec::new();
    let mut scores = Vec::new();
    if let Some((team, stint)) = &stint {
        for game in games::list_for_season(pool, season_id).await? {
            if !coached(stint, season.year, &game) {
                continue;
            }
            let both = stats::team_stats_for_game(pool, game.id).await?;
            let (ours, theirs): (Vec<_>, Vec<_>) =
                both.into_iter().partition(|s| s.team_id == team.id);
            let Some(ours) = ours.into_iter().next() else {
                continue;
            };
            let game_scores = GameBoxScores {
                team: ours,
                opponent: theirs.into_iter().next(),
            };
            let home = game.home_team_id == team.id;
            let (opponent_id, team_score, opponent_score) = if home {
                (game.away_team_id, game.home_score, game.away_score)
            } else {
                (game.home_team_id, game.away_score, game.home_score)
            };
            by_game.push(GameEfficiency {
                game_id: game.id,
                week: game.week,
                week_label: week_label(game.week),
                opponent: teams::get(pool, opponent_id).await?,
                team_score,
                opponent_score,
                yards_per_play: yards_per_play(&game_scores.team),
                yards_per_play_allowed: game_scores.opponent.as_ref().and_then(yards_per_play),
                measures: efficiency_measures(std::slice::from_ref(&game_scores)),
            });
            scores.push((team_score, opponent_score));
            box_scores.push(game_scores);
        }
    }
    let scored: Vec<ScoredGame> = box_scores
        .iter()
        .zip(&scores)
        .map(|(box_scores, &(points, opponent_points))| ScoredGame {
            box_scores,
            points,
            opponent_points,
        })
        .collect();
    let advanced = advanced_measures(&scored);
    Ok(TeamEfficiency {
        season_id,
        year: season.year,
        team: stint.map(|(team, _)| team),
        games: box_scores.len() as i64,
        measures: efficiency_measures(&box_scores),
        by_game,
        typical_yards_per_play: TYPICAL_YARDS_PER_PLAY,
        advanced,
    })
}
