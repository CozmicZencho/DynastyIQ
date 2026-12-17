//! Opponent pages and rivalries, worked out from the dynasty overview. See `models/opponents.rs`.

use sqlx::SqlitePool;

use super::{overview, ownership, same_dynasty, scouting, stats, teams};
use crate::error::AppResult;
use crate::models::opponents::{
    self, BoxScoreTotals, OpponentAverages, OpponentReport, OpponentScouting, Opponents,
    SCOUTED_PLAYERS_SHOWN, Series,
};

/// The coach's series against every team they have played, and the rivalries
/// of the schools they led. `None` if the dynasty has no coach.
pub async fn list(pool: &SqlitePool, dynasty_id: i64) -> AppResult<Option<Opponents>> {
    let Some(overview) = overview::get(pool, dynasty_id).await? else {
        return Ok(None);
    };
    let teams = teams::list_for_dynasty(pool, dynasty_id).await?;
    Ok(Some(opponents::opponents(&overview, &teams)))
}

/// One opponent's report: the series, every meeting, the rivalries it is part
/// of, box score averages, and the latest scouted roster. `None` if the
/// dynasty has no coach.
pub async fn report(
    pool: &SqlitePool,
    dynasty_id: i64,
    team_id: i64,
) -> AppResult<Option<OpponentReport>> {
    same_dynasty(
        ownership::dynasty(pool, dynasty_id).await?,
        ownership::team(pool, team_id).await?,
        "teamId",
        "The team",
    )?;
    let Some(overview) = overview::get(pool, dynasty_id).await? else {
        return Ok(None);
    };
    let opponent = teams::get(pool, team_id).await?;
    let teams = teams::list_for_dynasty(pool, dynasty_id).await?;
    let groups = opponents::meetings_by_opponent(&overview);
    let meetings = groups
        .iter()
        .find(|(t, _)| t.id == team_id)
        .map(|(_, list)| list.clone())
        .unwrap_or_default();
    let rivalries = opponents::rivalries(&overview, &groups, &teams)
        .into_iter()
        .filter(|r| r.opponent.as_ref().is_some_and(|o| o.id == team_id))
        .collect();

    let mut box_scores = Vec::new();
    for m in meetings
        .iter()
        .filter(|m| m.coached && m.outcome.is_some() && m.has_stats)
    {
        let lines = stats::team_stats_for_game(pool, m.game_id).await?;
        let ours = lines.iter().find(|s| s.team_id == m.team.id);
        let theirs = lines.iter().find(|s| s.team_id == team_id);
        box_scores.push(BoxScoreTotals {
            yards_for: ours.and_then(|s| s.total_offense),
            yards_against: theirs.and_then(|s| s.total_offense),
            turnovers: ours.and_then(|s| s.turnovers),
            takeaways: theirs.and_then(|s| s.turnovers),
        });
    }

    Ok(Some(OpponentReport {
        series: Series::from_meetings(&meetings),
        by_school: opponents::by_school(&meetings),
        averages: OpponentAverages::from_box_scores(&box_scores),
        scouting: latest_scouting(pool, team_id).await?,
        opponent,
        meetings,
        rivalries,
    }))
}

/// The latest season with the team's roster or ratings saved on the Scouting page.
async fn latest_scouting(pool: &SqlitePool, team_id: i64) -> AppResult<Option<OpponentScouting>> {
    let latest: Option<(i64, i64)> = sqlx::query_as(
        "SELECT s.id, s.year FROM team_season ts JOIN season s ON s.id = ts.season_id
         WHERE ts.team_id = ?
           AND (EXISTS (SELECT 1 FROM scouted_player p WHERE p.team_season_id = ts.id)
                OR ts.overall_rating IS NOT NULL OR ts.offense_rating IS NOT NULL
                OR ts.defense_rating IS NOT NULL)
         ORDER BY s.year DESC LIMIT 1",
    )
    .bind(team_id)
    .fetch_optional(pool)
    .await?;
    let Some((season_id, year)) = latest else {
        return Ok(None);
    };
    let roster = scouting::get(pool, season_id, team_id).await?;
    let roster_size = roster.players.len() as i64;
    Ok(Some(OpponentScouting {
        season_id,
        year,
        ratings: roster.ratings,
        players: roster
            .players
            .into_iter()
            .take(SCOUTED_PLAYERS_SHOWN)
            .collect(),
        roster_size,
    }))
}
