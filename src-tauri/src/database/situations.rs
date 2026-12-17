//! Situational splits and offensive identity, from the coach's games.

use std::collections::HashMap;

use sqlx::SqlitePool;

use super::career::coached;
use super::schedule::{self, stint_for_season};
use super::{dynasties, games, seasons, stats};
use crate::error::AppResult;
use crate::models::situations::{
    OffensiveIdentity, PASS_FIRST_SHARE, RUN_FIRST_SHARE, SeasonSituations, SituationGame,
    season_identity, season_situations,
};

/// Points per period for one team, period 1 first; `None` where not recorded.
fn periods_for(
    scores: &[crate::models::PeriodScore],
    team_id: i64,
    count: usize,
) -> Vec<Option<i64>> {
    let mut list = vec![None; count];
    for s in scores.iter().filter(|s| s.team_id == team_id) {
        if let Some(slot) = usize::try_from(s.period - 1)
            .ok()
            .and_then(|i| list.get_mut(i))
        {
            *slot = Some(s.points);
        }
    }
    list
}

/// The coach's team's situational splits for a season: every coached game
/// played to a final score, with its period scores and box scores.
pub async fn get(pool: &SqlitePool, season_id: i64) -> AppResult<SeasonSituations> {
    let schedule = schedule::get(pool, season_id).await?;
    let Some(team) = schedule.team.clone() else {
        return Ok(season_situations(
            season_id,
            schedule.season.year,
            None,
            Vec::new(),
        ));
    };
    let stored: HashMap<i64, _> = games::list_for_season(pool, season_id)
        .await?
        .into_iter()
        .map(|g| (g.id, g))
        .collect();
    let mut list = Vec::new();
    for week in &schedule.weeks {
        let Some(game) = &week.game else { continue };
        if !game.coached || game.outcome.is_none() {
            continue;
        }
        let overtime_periods = stored.get(&game.id).map_or(0, |g| g.overtime_periods);
        let count = 4 + overtime_periods as usize;
        let scores = games::period_scores(pool, game.id).await?;
        let opponent_id = game.opponent.id;
        let (ours, theirs): (Vec<_>, Vec<_>) = stats::team_stats_for_game(pool, game.id)
            .await?
            .into_iter()
            .partition(|s| s.team_id == team.id);
        list.push(SituationGame {
            game: game.clone(),
            overtime_periods,
            team_periods: periods_for(&scores, team.id, count),
            opponent_periods: periods_for(&scores, opponent_id, count),
            team: ours.into_iter().next(),
            opponent: theirs.into_iter().next(),
        });
    }
    Ok(season_situations(
        season_id,
        schedule.season.year,
        Some(team),
        list,
    ))
}

/// Every season of a dynasty, oldest first, with the run and pass split of the
/// coach's team's coached games.
pub async fn offensive_identity(
    pool: &SqlitePool,
    dynasty_id: i64,
) -> AppResult<OffensiveIdentity> {
    dynasties::get(pool, dynasty_id).await?;
    let mut list = seasons::list_for_dynasty(pool, dynasty_id).await?;
    list.sort_by_key(|s| s.year);
    let mut out = Vec::with_capacity(list.len());
    for season in list {
        let stint = stint_for_season(pool, season.id).await?;
        let mut box_scores = Vec::new();
        if let Some((team, stint)) = &stint {
            for game in games::list_for_season(pool, season.id).await? {
                if !coached(stint, season.year, &game) {
                    continue;
                }
                if let Some(ours) = stats::team_stats_for_game(pool, game.id)
                    .await?
                    .into_iter()
                    .find(|s| s.team_id == team.id)
                {
                    box_scores.push(ours);
                }
            }
        }
        out.push(season_identity(
            season.id,
            season.year,
            stint.map(|(team, _)| team),
            &box_scores,
        ));
    }
    Ok(OffensiveIdentity {
        seasons: out,
        run_first_share: RUN_FIRST_SHARE * 100.0,
        pass_first_share: PASS_FIRST_SHARE * 100.0,
    })
}
