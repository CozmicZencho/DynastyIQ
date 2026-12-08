//! The coach's career: advancing seasons, changing jobs, and the record in each job.

use sqlx::SqlitePool;

use super::{coaches, games, ownership, same_dynasty, seasons, stints, teams};
use crate::error::{AppError, AppResult};
use crate::models::dynasty::{CalendarPoint, spans_overlap};
use crate::models::{
    Career, CareerJob, CoachingStint, Game, GameStatus, LAST_WEEK, LeaveJobInput, NewJobInput,
    Record, Season, StintEndReason, role_label, validate_week, week_label,
};

/// Adds the season after the dynasty's latest one, with an empty schedule.
/// The coach's current job carries on into it.
pub async fn advance_season(pool: &SqlitePool, dynasty_id: i64) -> AppResult<Season> {
    let latest = seasons::list_for_dynasty(pool, dynasty_id).await?;
    let year = match latest.last() {
        Some(season) => season.year + 1,
        None => {
            let dynasty = super::dynasties::get(pool, dynasty_id).await?;
            dynasty.start_year
        }
    };
    seasons::create(pool, dynasty_id, year).await
}

/// The dynasty's coach's career, or `None` if the dynasty has no coach.
pub async fn get(pool: &SqlitePool, dynasty_id: i64) -> AppResult<Option<Career>> {
    match coaches::list_for_dynasty(pool, dynasty_id)
        .await?
        .into_iter()
        .next()
    {
        Some(coach) => career(pool, coach.id).await.map(Some),
        None => Ok(None),
    }
}

pub async fn career(pool: &SqlitePool, coach_id: i64) -> AppResult<Career> {
    let coach = coaches::get(pool, coach_id).await?;
    let stints = stints::list_for_coach(pool, coach_id).await?;
    let mut jobs = Vec::new();
    let mut total = Record::default();
    for stint in stints {
        let record = record_for_stint(pool, &stint).await?;
        total.wins += record.wins;
        total.losses += record.losses;
        jobs.push(CareerJob {
            team: teams::get(pool, stint.team_id).await?,
            record,
            stint,
        });
    }
    let last_change = describe_last_change(&jobs);
    Ok(Career {
        coach,
        jobs,
        record: total,
        last_change,
    })
}

/// Wins and losses in final games the coach's team played while the coach led it.
pub async fn record_for_stint(pool: &SqlitePool, stint: &CoachingStint) -> AppResult<Record> {
    let dynasty_id = ownership::coach(pool, stint.coach_id).await?;
    let mut record = Record::default();
    for season in seasons::list_for_dynasty(pool, dynasty_id).await? {
        if season.year < stint.start_year || stint.end_year.is_some_and(|end| season.year > end) {
            continue;
        }
        for game in games::list_for_season(pool, season.id).await? {
            if !coached(stint, season.year, &game) {
                continue;
            }
            match won(&game, stint.team_id) {
                Some(true) => record.wins += 1,
                Some(false) => record.losses += 1,
                None => {}
            }
        }
    }
    Ok(record)
}

/// The game was the stint's team's, played while the stint lasted.
pub fn coached(stint: &CoachingStint, year: i64, game: &Game) -> bool {
    if game.home_team_id != stint.team_id && game.away_team_id != stint.team_id {
        return false;
    }
    let point = CalendarPoint {
        year,
        week: game.week,
    };
    let start = CalendarPoint {
        year: stint.start_year,
        week: stint.start_week,
    };
    let end = stint
        .end_year
        .zip(stint.end_week)
        .map(|(year, week)| CalendarPoint { year, week });
    spans_overlap((point, Some(point)), (start, end))
}

/// Whether the team won a final game; `None` if it has not been played.
fn won(game: &Game, team_id: i64) -> Option<bool> {
    if game.status != GameStatus::Final {
        return None;
    }
    let (ours, theirs) = if game.home_team_id == team_id {
        (game.home_score?, game.away_score?)
    } else {
        (game.away_score?, game.home_score?)
    };
    Some(ours > theirs)
}

/// Records a new job. The coach is hired at the end of `hired_in_season_id`:
/// the current job (if any) ends after the last bowl week, and the new one
/// starts in Week 0 of the next season, which is added if needed. A new role
/// at the same school is a promotion.
pub async fn new_job(pool: &SqlitePool, coach_id: i64, input: NewJobInput) -> AppResult<Career> {
    let dynasty = ownership::coach(pool, coach_id).await?;
    same_dynasty(
        dynasty,
        ownership::season(pool, input.hired_in_season_id).await?,
        "hiredInSeasonId",
        "The season",
    )?;
    same_dynasty(
        dynasty,
        ownership::team(pool, input.team_id).await?,
        "teamId",
        "The team",
    )?;
    let team = teams::get(pool, input.team_id).await?;
    if team.fcs {
        return Err(AppError::validation(
            "teamId",
            "The FCS opponent cannot be the coach's team.",
        ));
    }
    let hired_in = seasons::get(pool, input.hired_in_season_id).await?;
    let next_year = hired_in.year + 1;
    let start = CalendarPoint {
        year: next_year,
        week: 0,
    };

    let current = stints::current(pool, coach_id).await?;
    let mut end_current = None;
    if let Some(current) = &current {
        if current.team_id == input.team_id && current.role == input.role {
            return Err(AppError::validation(
                "role",
                format!(
                    "The coach is already {} at {}.",
                    role_label(input.role),
                    team.school_name
                ),
            ));
        }
        if hired_in.year < current.start_year {
            return Err(AppError::validation(
                "hiredInSeasonId",
                format!(
                    "The coach's current job started in {}, so the new job must be recorded in {} or later.",
                    current.start_year, current.start_year
                ),
            ));
        }
        let end = CalendarPoint {
            year: hired_in.year,
            week: LAST_WEEK,
        };
        let current_start = CalendarPoint {
            year: current.start_year,
            week: current.start_week,
        };
        stints::ensure_no_overlap(pool, coach_id, Some(current.id), current_start, Some(end))
            .await?;
        let reason = if current.team_id == input.team_id {
            StintEndReason::Promoted
        } else {
            StintEndReason::HiredAway
        };
        end_current = Some((current.id, reason));
    }
    stints::ensure_no_overlap(pool, coach_id, current.as_ref().map(|c| c.id), start, None).await?;

    let mut tx = pool.begin().await?;
    if let Some((id, reason)) = end_current {
        sqlx::query(
            "UPDATE coaching_stint SET end_season_id = ?, end_week = ?, end_reason = ? WHERE id = ?",
        )
        .bind(hired_in.id)
        .bind(LAST_WEEK)
        .bind(reason)
        .bind(id)
        .execute(&mut *tx)
        .await?;
    }
    let next_season: Option<i64> =
        sqlx::query_scalar("SELECT id FROM season WHERE dynasty_id = ? AND year = ?")
            .bind(dynasty)
            .bind(next_year)
            .fetch_optional(&mut *tx)
            .await?;
    let next_season = match next_season {
        Some(id) => id,
        None => {
            sqlx::query_scalar("INSERT INTO season (dynasty_id, year) VALUES (?, ?) RETURNING id")
                .bind(dynasty)
                .bind(next_year)
                .fetch_one(&mut *tx)
                .await?
        }
    };
    sqlx::query(
        "INSERT INTO coaching_stint (coach_id, team_id, role, start_season_id, start_week)
         VALUES (?, ?, ?, ?, 0)",
    )
    .bind(coach_id)
    .bind(input.team_id)
    .bind(input.role)
    .bind(next_season)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    career(pool, coach_id).await
}

/// Ends the current job without a new one. `week` is the last week the coach
/// led the team; a firing can come mid-season.
pub async fn leave_job(
    pool: &SqlitePool,
    coach_id: i64,
    input: LeaveJobInput,
) -> AppResult<Career> {
    validate_week("week", input.week)?;
    if input.week > LAST_WEEK {
        return Err(AppError::validation(
            "week",
            format!("The season ends with {}.", week_label(LAST_WEEK)),
        ));
    }
    let current = stints::current(pool, coach_id)
        .await?
        .ok_or_else(|| AppError::Conflict("The coach has no job to leave.".into()))?;
    stints::end(
        pool,
        current.id,
        crate::models::StintEnd {
            end_season_id: input.season_id,
            end_week: input.week,
            end_reason: input.reason.into(),
        },
    )
    .await?;
    career(pool, coach_id).await
}

/// Undoes the latest job change: a new job is removed (and the job before it
/// reopened), or a job that ended is reopened. Seasons and games are kept.
pub async fn undo_last_change(pool: &SqlitePool, coach_id: i64) -> AppResult<Career> {
    let jobs = stints::list_for_coach(pool, coach_id).await?;
    let Some(last) = jobs.last() else {
        return Err(AppError::Conflict("There is no job change to undo.".into()));
    };
    let previous = jobs.len().checked_sub(2).map(|i| &jobs[i]);
    let mut tx = pool.begin().await?;
    if !last.is_current() {
        reopen(&mut tx, last.id).await?;
    } else if let Some(previous) = previous {
        sqlx::query("DELETE FROM coaching_stint WHERE id = ?")
            .bind(last.id)
            .execute(&mut *tx)
            .await?;
        if matches!(
            previous.end_reason,
            Some(StintEndReason::HiredAway | StintEndReason::Promoted)
        ) {
            reopen(&mut tx, previous.id).await?;
        }
    } else {
        return Err(AppError::Conflict(
            "The coach's first job cannot be undone.".into(),
        ));
    }
    tx.commit().await?;
    career(pool, coach_id).await
}

async fn reopen(tx: &mut sqlx::SqliteConnection, stint_id: i64) -> AppResult<()> {
    sqlx::query(
        "UPDATE coaching_stint SET end_season_id = NULL, end_week = NULL, end_reason = NULL WHERE id = ?",
    )
    .bind(stint_id)
    .execute(tx)
    .await?;
    Ok(())
}

/// "Undo the move to Oregon", "Undo leaving Maryland", or nothing.
fn describe_last_change(jobs: &[CareerJob]) -> Option<String> {
    let last = jobs.last()?;
    if !last.stint.is_current() {
        return Some(format!("Undo leaving {}", last.team.school_name));
    }
    if jobs.len() < 2 {
        return None;
    }
    if jobs[jobs.len() - 2].team.id == last.team.id {
        Some(format!(
            "Undo the promotion to {}",
            role_label(last.stint.role)
        ))
    } else {
        Some(format!("Undo the move to {}", last.team.school_name))
    }
}
