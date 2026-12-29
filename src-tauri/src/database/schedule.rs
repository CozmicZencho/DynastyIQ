//! A season's schedule for the coach's team, read and saved a whole season at a time.

use std::collections::{HashMap, HashSet};

use sqlx::SqlitePool;

use super::{coaches, games, ownership, same_dynasty, seasons, stints, teams};
use crate::error::{AppError, AppResult};
use crate::models::{
    CoachRole, CoachingStint, Game, GameStatus, LAST_REGULAR_SEASON_WEEK, Location, Schedule,
    ScheduleGame, ScheduleRowInput, ScheduleWeek, Team, TeamSeasonInput, WeekKind, season_calendar,
    week_kind, week_label,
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
        // The team with the conference it was in that season.
        Some(stint) => Ok(Some((
            teams::get_in_year(pool, stint.team_id, season.year).await?,
            stint,
        ))),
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
    let opponents: HashMap<i64, Team> = teams::list_in_year(pool, season.dynasty_id, season.year)
        .await?
        .into_iter()
        .map(|t| (t.id, t))
        .collect();
    let with_stats = games_with_stats(pool, season_id).await?;
    let with_period_scores = games_with_period_scores(pool, season_id).await?;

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
                    with_period_scores.contains(&game.id),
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

/// A team is played once in the regular season, so a second regular-season game
/// against the same opponent is a duplicate entry. The generic FCS opponent stands
/// for many schools and can appear more than once.
async fn no_regular_season_rematch(
    pool: &SqlitePool,
    team: &Team,
    existing: &HashMap<i64, Game>,
    rows: &[ScheduleRowInput],
) -> AppResult<()> {
    let mut opponents: std::collections::BTreeMap<i64, i64> = existing
        .iter()
        .map(|(&week, g)| {
            let opponent = if g.home_team_id == team.id {
                g.away_team_id
            } else {
                g.home_team_id
            };
            (week, opponent)
        })
        .collect();
    for row in rows {
        match row.opponent_id {
            Some(opponent) => opponents.insert(row.week, opponent),
            None => opponents.remove(&row.week),
        };
    }
    let mut first_week: HashMap<i64, i64> = HashMap::new();
    for (week, opponent) in opponents {
        if week_kind(week) != Some(WeekKind::RegularSeason) {
            continue;
        }
        let Some(&earlier) = first_week.get(&opponent) else {
            first_week.insert(opponent, week);
            continue;
        };
        let opponent = teams::get(pool, opponent).await?;
        if opponent.fcs {
            continue;
        }
        // Point at whichever of the two weeks is being saved now.
        let field_week = if rows.iter().any(|r| r.week == week) {
            week
        } else {
            earlier
        };
        return Err(AppError::validation(
            format!("week{field_week}.opponentId"),
            format!(
                "{} is on the regular-season schedule twice ({} and {}). Teams meet once in the regular season.",
                opponent.school_name,
                week_label(earlier),
                week_label(week)
            ),
        ));
    }
    Ok(())
}

/// Saves the schedule grid. Each row replaces that week's game: a row without an
/// opponent removes the game, a row with one adds or changes it. Weeks not sent
/// are left alone. `has_week_15`, when given, records whether the season has a Week 15
/// (see `Season::has_week_15`). Nothing is saved unless every row is valid.
///
/// A game keeps its statistics when its opponent changes: the opponent's side of the
/// box score and quarter scores moves to the new opponent, so a mistyped opponent can
/// be fixed. Changes that would lose recorded data (removing a game with statistics,
/// or changing a final score that has quarter-by-quarter scores, which then no longer
/// add up) are refused; `save_discarding` makes them after the user has confirmed.
pub async fn save(
    pool: &SqlitePool,
    season_id: i64,
    rows: Vec<ScheduleRowInput>,
    has_week_15: Option<bool>,
) -> AppResult<Schedule> {
    save_rows(pool, season_id, rows, has_week_15, false).await
}

/// Like `save`, but also removes games with statistics (with their box scores and
/// player stats) and clears the quarter-by-quarter scores of games whose final
/// score changes. The user confirms this first.
pub async fn save_discarding(
    pool: &SqlitePool,
    season_id: i64,
    rows: Vec<ScheduleRowInput>,
    has_week_15: Option<bool>,
) -> AppResult<Schedule> {
    save_rows(pool, season_id, rows, has_week_15, true).await
}

async fn save_rows(
    pool: &SqlitePool,
    season_id: i64,
    rows: Vec<ScheduleRowInput>,
    has_week_15: Option<bool>,
    discard: bool,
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
    no_regular_season_rematch(pool, &team, &existing, &checked).await?;
    let with_stats = games_with_stats(pool, season_id).await?;
    let with_period_scores = games_with_period_scores(pool, season_id).await?;

    let week_15_game = match checked.iter().find(|r| r.week == LAST_REGULAR_SEASON_WEEK) {
        Some(row) => row.opponent_id.is_some(),
        None => existing.contains_key(&LAST_REGULAR_SEASON_WEEK),
    };
    if has_week_15 == Some(false) && week_15_game {
        return Err(AppError::validation(
            format!("week{LAST_REGULAR_SEASON_WEEK}.opponentId"),
            "Week 15 has a game, so the season can't skip Week 15. Clear its opponent or keep the week.",
        ));
    }

    let mut tx = pool.begin().await?;
    if let Some(has_week_15) = has_week_15 {
        sqlx::query("UPDATE season SET has_week_15 = ? WHERE id = ?")
            .bind(has_week_15)
            .bind(season_id)
            .execute(&mut *tx)
            .await?;
    }
    for row in &checked {
        let label = week_label(row.week);
        let current = existing.get(&row.week);
        let Some(opponent_id) = row.opponent_id else {
            if let Some(game) = current {
                if with_stats.contains(&game.id) && !discard {
                    return Err(AppError::Conflict(format!(
                        "{label}'s game has recorded statistics. Removing it deletes its box score and player stats, so confirm it first."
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
                let old_opponent = if game.home_team_id == team.id {
                    game.away_team_id
                } else {
                    game.home_team_id
                };
                let (old_ours, old_theirs) = if game.home_team_id == team.id {
                    (game.home_score, game.away_score)
                } else {
                    (game.away_score, game.home_score)
                };
                let scores_changed = (old_ours, old_theirs) != (row.team_score, row.opponent_score);
                if scores_changed && with_period_scores.contains(&game.id) {
                    if !discard {
                        return Err(AppError::Conflict(format!(
                            "{label}'s game has quarter-by-quarter scores that would no longer add up to the new final score. Changing it clears them, so confirm it first."
                        )));
                    }
                    sqlx::query("DELETE FROM game_period_score WHERE game_id = ?")
                        .bind(game.id)
                        .execute(&mut *tx)
                        .await?;
                }
                if old_opponent != opponent_id {
                    move_opponent_records(&mut tx, game.id, old_opponent, opponent_id).await?;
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

/// Hands the old opponent's side of a game's records to the new opponent, so a game
/// keeps its box score when a mistyped opponent is fixed. A playoff bracket result
/// linked to the game is unlinked, since it named the old two teams.
async fn move_opponent_records(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    game_id: i64,
    old_opponent: i64,
    new_opponent: i64,
) -> AppResult<()> {
    for sql in [
        "UPDATE game_team_stats SET team_id = ? WHERE game_id = ? AND team_id = ?",
        "UPDATE game_period_score SET team_id = ? WHERE game_id = ? AND team_id = ?",
        "UPDATE player_game_passing SET team_id = ? WHERE game_id = ? AND team_id = ?",
        "UPDATE player_game_rushing SET team_id = ? WHERE game_id = ? AND team_id = ?",
        "UPDATE player_game_receiving SET team_id = ? WHERE game_id = ? AND team_id = ?",
    ] {
        sqlx::query(sql)
            .bind(new_opponent)
            .bind(game_id)
            .bind(old_opponent)
            .execute(&mut **tx)
            .await?;
    }
    sqlx::query("UPDATE playoff_result SET game_id = NULL WHERE game_id = ?")
        .bind(game_id)
        .execute(&mut **tx)
        .await?;
    Ok(())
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

pub(crate) async fn games_with_period_scores(
    pool: &SqlitePool,
    season_id: i64,
) -> AppResult<HashSet<i64>> {
    let ids: Vec<i64> = sqlx::query_scalar(
        "SELECT DISTINCT p.game_id FROM game_period_score p JOIN game g ON g.id = p.game_id WHERE g.season_id = ?",
    )
    .bind(season_id)
    .fetch_all(pool)
    .await?;
    Ok(ids.into_iter().collect())
}
