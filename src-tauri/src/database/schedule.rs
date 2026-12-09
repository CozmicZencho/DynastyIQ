//! A season's schedule for the coach's team, read and saved a whole season at a time.

use std::collections::{HashMap, HashSet};

use sqlx::SqlitePool;

use super::{coaches, games, ownership, same_dynasty, seasons, stints, teams};
use crate::error::{AppError, AppResult};
use crate::models::{
    CoachRole, CoachingStint, Game, GameStatus, Location, Schedule, ScheduleGame, ScheduleRowInput,
    ScheduleWeek, Team, TeamSeasonInput, season_calendar, week_label,
};

/// The coach's team and role in a season. A coach who takes a new job during a
/// season stays with their old team until it ends, so the earliest job that
/// covers the season counts.
pub async fn team_for_season(
    pool: &SqlitePool,
    season_id: i64,
) -> AppResult<Option<(Team, CoachRole)>> {
    Ok(stint_for_season(pool, season_id)
        .await?
        .map(|(team, stint)| (team, stint.role)))
}

/// The coach's team's record for a season (`team_season`), created when first
/// needed. `what` names what needs it, for the message when the coach had no team.
pub async fn coach_team_season_id(pool: &SqlitePool, season_id: i64, what: &str) -> AppResult<i64> {
    let Some((team, _)) = team_for_season(pool, season_id).await? else {
        let year = seasons::get(pool, season_id).await?.year;
        return Err(AppError::Conflict(format!(
            "The coach had no team in {year}, so there is no {what} to record."
        )));
    };
    if let Some(ts) = seasons::get_team_season(pool, team.id, season_id).await? {
        return Ok(ts.id);
    }
    let input = TeamSeasonInput {
        conference: team.conference.clone(),
        ..Default::default()
    };
    Ok(seasons::save_team_season(pool, team.id, season_id, input)
        .await?
        .id)
}

/// The coaching stint that decides a season's schedule, with its team.
pub async fn stint_for_season(
    pool: &SqlitePool,
    season_id: i64,
) -> AppResult<Option<(Team, CoachingStint)>> {
    let season = seasons::get(pool, season_id).await?;
    let Some(coach) = coaches::list_for_dynasty(pool, season.dynasty_id)
        .await?
        .into_iter()
        .next()
    else {
        return Ok(None);
    };
    let stint = stints::list_for_coach(pool, coach.id)
        .await?
        .into_iter()
        .find(|s| s.start_year <= season.year && s.end_year.is_none_or(|end| end >= season.year));
    match stint {
        Some(stint) => Ok(Some((teams::get(pool, stint.team_id).await?, stint))),
        None => Ok(None),
    }
}

pub async fn get(pool: &SqlitePool, season_id: i64) -> AppResult<Schedule> {
    let season = seasons::get(pool, season_id).await?;
    let Some((team, stint)) = stint_for_season(pool, season_id).await? else {
        return Ok(Schedule {
            weeks: season_calendar()
                .into_iter()
                .map(|w| ScheduleWeek {
                    week: w.week,
                    label: w.label,
                    kind: w.kind,
                    game: None,
                })
                .collect(),
            season,
            team: None,
            role: None,
            wins: 0,
            losses: 0,
        });
    };

    let by_week = team_games(pool, season_id, team.id).await?;
    let opponents: HashMap<i64, Team> = teams::list_for_dynasty(pool, season.dynasty_id)
        .await?
        .into_iter()
        .map(|t| (t.id, t))
        .collect();
    let with_stats = games_with_stats(pool, season_id).await?;

    let mut weeks = Vec::new();
    let (mut wins, mut losses) = (0, 0);
    for week in season_calendar() {
        let game = match by_week.get(&week.week) {
            Some(game) => {
                let opponent_id = if game.home_team_id == team.id {
                    game.away_team_id
                } else {
                    game.home_team_id
                };
                let opponent = opponents
                    .get(&opponent_id)
                    .cloned()
                    .ok_or_else(|| AppError::not_found(format!("Team {opponent_id}")))?;
                let coached = super::career::coached(&stint, season.year, game);
                let game = ScheduleGame::from_game(
                    game,
                    &team,
                    opponent,
                    with_stats.contains(&game.id),
                    coached,
                );
                match game.outcome.filter(|_| game.coached) {
                    Some(crate::models::Outcome::Win) => wins += 1,
                    Some(crate::models::Outcome::Loss) => losses += 1,
                    None => {}
                }
                Some(game)
            }
            None => None,
        };
        weeks.push(ScheduleWeek {
            week: week.week,
            label: week.label,
            kind: week.kind,
            game,
        });
    }
    Ok(Schedule {
        season,
        team: Some(team),
        role: Some(stint.role),
        weeks,
        wins,
        losses,
    })
}

/// Saves the schedule grid. Each row replaces that week's game: a row without an
/// opponent removes the game, a row with one adds or changes it. Weeks not sent
/// are left alone. Nothing is saved unless every row is valid.
pub async fn save(
    pool: &SqlitePool,
    season_id: i64,
    rows: Vec<ScheduleRowInput>,
) -> AppResult<Schedule> {
    let dynasty_id = ownership::season(pool, season_id).await?;
    let (team, _) = team_for_season(pool, season_id).await?.ok_or_else(|| {
        AppError::Conflict(
            "The coach has no team this season, so there is no schedule to save.".into(),
        )
    })?;

    let mut seen = HashSet::new();
    let mut checked = Vec::new();
    for row in rows {
        if !seen.insert(row.week) {
            return Err(AppError::validation(
                format!("week{}.week", row.week),
                format!("{} is listed twice.", week_label(row.week)),
            ));
        }
        let row = row.validated()?;
        if let Some(opponent_id) = row.opponent_id {
            let field = format!("week{}.opponentId", row.week);
            if opponent_id == team.id {
                return Err(AppError::validation(
                    field,
                    format!("{}: a team cannot play itself.", week_label(row.week)),
                ));
            }
            same_dynasty(
                dynasty_id,
                ownership::team(pool, opponent_id).await?,
                &field,
                "The opponent",
            )?;
        }
        checked.push(row);
    }

    let existing = team_games(pool, season_id, team.id).await?;
    let with_stats = games_with_stats(pool, season_id).await?;
    let with_period_scores = games_with_period_scores(pool, season_id).await?;

    let mut tx = pool.begin().await?;
    for row in &checked {
        let label = week_label(row.week);
        let current = existing.get(&row.week);
        let Some(opponent_id) = row.opponent_id else {
            if let Some(game) = current {
                if with_stats.contains(&game.id) {
                    return Err(AppError::Conflict(format!(
                        "{label}'s game has recorded statistics, so it cannot be removed."
                    )));
                }
                sqlx::query("DELETE FROM game WHERE id = ?")
                    .bind(game.id)
                    .execute(&mut *tx)
                    .await?;
            }
            continue;
        };

        let (home, away, neutral) = match row.location {
            Location::Home => (team.id, opponent_id, false),
            Location::Away => (opponent_id, team.id, false),
            Location::Neutral => (team.id, opponent_id, true),
        };
        let home_is_team = home == team.id;
        let (home_rank, away_rank) = if home_is_team {
            (row.team_rank, row.opponent_rank)
        } else {
            (row.opponent_rank, row.team_rank)
        };
        let (home_score, away_score) = if home_is_team {
            (row.team_score, row.opponent_score)
        } else {
            (row.opponent_score, row.team_score)
        };
        let status = if home_score.is_some() {
            GameStatus::Final
        } else {
            GameStatus::Scheduled
        };

        match current {
            Some(game) => {
                let same_opponent =
                    game.home_team_id == opponent_id || game.away_team_id == opponent_id;
                if !same_opponent && with_stats.contains(&game.id) {
                    return Err(AppError::Conflict(format!(
                        "{label}'s game has recorded statistics, so its opponent cannot change."
                    )));
                }
                let scores_changed = (game.home_score, game.away_score) != (home_score, away_score)
                    || (game.home_team_id, game.away_team_id) != (home, away);
                if scores_changed && with_period_scores.contains(&game.id) {
                    return Err(AppError::Conflict(format!(
                        "{label}'s game has quarter-by-quarter scores, so its final score cannot change here."
                    )));
                }
                sqlx::query(
                    "UPDATE game SET phase = ?, name = ?, home_team_id = ?, away_team_id = ?, neutral_site = ?,
                         home_rank = ?, away_rank = ?, status = ?, home_score = ?, away_score = ?, simulated = ?,
                         overtime_periods = CASE WHEN ? = 'final' THEN overtime_periods ELSE 0 END
                     WHERE id = ?",
                )
                .bind(row.resolved_phase())
                .bind(&row.name)
                .bind(home)
                .bind(away)
                .bind(neutral)
                .bind(home_rank)
                .bind(away_rank)
                .bind(status)
                .bind(home_score)
                .bind(away_score)
                .bind(row.simulated)
                .bind(status)
                .bind(game.id)
                .execute(&mut *tx)
                .await?;
            }
            None => {
                sqlx::query(
                    "INSERT INTO game (season_id, week, phase, name, home_team_id, away_team_id, neutral_site,
                         home_rank, away_rank, status, home_score, away_score, simulated)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                )
                .bind(season_id)
                .bind(row.week)
                .bind(row.resolved_phase())
                .bind(&row.name)
                .bind(home)
                .bind(away)
                .bind(neutral)
                .bind(home_rank)
                .bind(away_rank)
                .bind(status)
                .bind(home_score)
                .bind(away_score)
                .bind(row.simulated)
                .execute(&mut *tx)
                .await?;
            }
        }
    }
    tx.commit().await?;
    get(pool, season_id).await
}

/// The coach's team's games in a season, by week. A team plays at most once a week.
async fn team_games(
    pool: &SqlitePool,
    season_id: i64,
    team_id: i64,
) -> AppResult<HashMap<i64, Game>> {
    Ok(games::list_for_season(pool, season_id)
        .await?
        .into_iter()
        .filter(|g| g.home_team_id == team_id || g.away_team_id == team_id)
        .map(|g| (g.week, g))
        .collect())
}

/// Games in the season with a box score, player statistics, or a screenshot import.
pub(crate) async fn games_with_stats(pool: &SqlitePool, season_id: i64) -> AppResult<HashSet<i64>> {
    let ids: Vec<i64> = sqlx::query_scalar(
        "SELECT id FROM game g WHERE g.season_id = ? AND (
             EXISTS (SELECT 1 FROM game_team_stats s WHERE s.game_id = g.id) OR
             EXISTS (SELECT 1 FROM player_game_passing s WHERE s.game_id = g.id) OR
             EXISTS (SELECT 1 FROM player_game_rushing s WHERE s.game_id = g.id) OR
             EXISTS (SELECT 1 FROM player_game_receiving s WHERE s.game_id = g.id) OR
             EXISTS (SELECT 1 FROM screenshot_import s WHERE s.game_id = g.id))",
    )
    .bind(season_id)
    .fetch_all(pool)
    .await?;
    Ok(ids.into_iter().collect())
}

async fn games_with_period_scores(pool: &SqlitePool, season_id: i64) -> AppResult<HashSet<i64>> {
    let ids: Vec<i64> = sqlx::query_scalar(
        "SELECT DISTINCT p.game_id FROM game_period_score p JOIN game g ON g.id = p.game_id WHERE g.season_id = ?",
    )
    .bind(season_id)
    .fetch_all(pool)
    .await?;
    Ok(ids.into_iter().collect())
}
