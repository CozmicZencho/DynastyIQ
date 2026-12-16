//! The team efficiency profile for a season, from the recorded box scores.

use sqlx::SqlitePool;

use super::career::coached;
use super::schedule::stint_for_season;
use super::{games, seasons, stats};
use crate::error::AppResult;
use crate::models::{GameBoxScores, TeamEfficiency, efficiency_measures};

/// The coach's team's efficiency profile for a season. Only games the coach
/// coached with the team's box score recorded count; the opponent's box score
/// feeds the defensive measures when it was recorded too.
pub async fn get(pool: &SqlitePool, season_id: i64) -> AppResult<TeamEfficiency> {
    let season = seasons::get(pool, season_id).await?;
    let stint = stint_for_season(pool, season_id).await?;
    let mut box_scores = Vec::new();
    if let Some((team, stint)) = &stint {
        for game in games::list_for_season(pool, season_id).await? {
            if !coached(stint, season.year, &game) {
                continue;
            }
            let both = stats::team_stats_for_game(pool, game.id).await?;
            let (ours, theirs): (Vec<_>, Vec<_>) =
                both.into_iter().partition(|s| s.team_id == team.id);
            if let Some(ours) = ours.into_iter().next() {
                box_scores.push(GameBoxScores {
                    team: ours,
                    opponent: theirs.into_iter().next(),
                });
            }
        }
    }
    Ok(TeamEfficiency {
        season_id,
        year: season.year,
        team: stint.map(|(team, _)| team),
        games: box_scores.len() as i64,
        measures: efficiency_measures(&box_scores),
    })
}
