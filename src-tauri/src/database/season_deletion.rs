//! Deleting the dynasty's latest season, for a user who advanced too far.
//!
//! Only the latest season can go, so no later season is left pointing at a gap,
//! and never the first, which holds the coach's first job (delete the dynasty
//! to start over). Everything recorded in the season goes with it (games, box
//! scores, player lines, rosters, season totals, ranks, polls, the playoff,
//! All-Americans), through `ON DELETE CASCADE`. Coaching jobs are fixed first,
//! because the cascade would otherwise delete a whole job that merely ends in
//! the season:
//!
//! - a job that starts in the season is removed, and the job it replaced is
//!   reopened when the coach was hired away or promoted out of it (like undoing
//!   the move);
//! - a job that ends in the season (fired, resigned, retired) is reopened.
//!
//! Players left with no season and no game lines are removed from the dynasty,
//! as `roster::remove_entry` does.

use sqlx::{SqliteConnection, SqlitePool};

use super::{coaches, seasons, stints, teams};
use crate::error::{AppError, AppResult};
use crate::models::{CoachingStint, Season, SeasonDeletion, StintEndReason, role_label};

/// What deleting the season would remove, or why it can't be deleted.
pub async fn preview(pool: &SqlitePool, season_id: i64) -> AppResult<SeasonDeletion> {
    Ok(plan(pool, season_id).await?.0)
}

/// Deletes the dynasty's latest season and everything recorded in it.
pub async fn delete(pool: &SqlitePool, season_id: i64) -> AppResult<SeasonDeletion> {
    let (deletion, changes) = plan(pool, season_id).await?;
    let removed = removed_players(pool, season_id).await?;
    let mut tx = pool.begin().await?;
    for change in &changes {
        match *change {
            StintChange::Remove(id) => {
                sqlx::query("DELETE FROM coaching_stint WHERE id = ?")
                    .bind(id)
                    .execute(&mut *tx)
                    .await?;
            }
            StintChange::Reopen(id) => reopen(&mut tx, id).await?,
        }
    }
    sqlx::query("DELETE FROM season WHERE id = ?")
        .bind(season_id)
        .execute(&mut *tx)
        .await?;
    for player_id in removed {
        sqlx::query("DELETE FROM player WHERE id = ?")
            .bind(player_id)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(deletion)
}

enum StintChange {
    Remove(i64),
    Reopen(i64),
}

async fn plan(pool: &SqlitePool, season_id: i64) -> AppResult<(SeasonDeletion, Vec<StintChange>)> {
    let season = seasons::get(pool, season_id).await?;
    let all = seasons::list_for_dynasty(pool, season.dynasty_id).await?;
    if let Some(latest) = all.last()
        && latest.year > season.year
    {
        return Err(AppError::Conflict(format!(
            "Only the latest season, {}, can be deleted. Delete the seasons after {} first.",
            latest.year, season.year
        )));
    }
    if all.len() <= 1 {
        return Err(AppError::Conflict(format!(
            "{} is the dynasty's first season, so it can't be deleted. To start over, delete the dynasty.",
            season.year
        )));
    }

    let mut changes = Vec::new();
    let mut job_changes = Vec::new();
    for coach in coaches::list_for_dynasty(pool, season.dynasty_id).await? {
        let jobs = stints::list_for_coach(pool, coach.id).await?;
        if !jobs.is_empty() && jobs.iter().all(|j| j.start_season_id == season_id) {
            return Err(AppError::Conflict(format!(
                "Deleting {} would remove the coach's only job.",
                season.year
            )));
        }
        for (i, job) in jobs.iter().enumerate() {
            let school = teams::get(pool, job.team_id).await?.school_name;
            if job.start_season_id == season_id {
                changes.push(StintChange::Remove(job.id));
                let previous = i.checked_sub(1).map(|p| &jobs[p]);
                job_changes.push(match previous {
                    Some(prev) if reopens(prev, &season) => {
                        changes.push(StintChange::Reopen(prev.id));
                        let prev_school = teams::get(pool, prev.team_id).await?.school_name;
                        if prev.end_reason == Some(StintEndReason::Promoted) {
                            format!(
                                "The promotion to {} at {school} is undone, so the coach is {} again.",
                                role_label(job.role),
                                role_label(prev.role)
                            )
                        } else {
                            format!(
                                "The move to {school} is undone, so the coach is back at {prev_school}."
                            )
                        }
                    }
                    _ => format!(
                        "The {school} job, which starts in {}, is removed.",
                        season.year
                    ),
                });
            } else if job.end_season_id == Some(season_id) {
                changes.push(StintChange::Reopen(job.id));
                job_changes.push(format!(
                    "Leaving {school} in {} is undone, so that job is current again.",
                    season.year
                ));
            }
        }
    }

    let deletion = SeasonDeletion {
        games: count(
            pool,
            "SELECT count(*) FROM game WHERE season_id = ?",
            season_id,
        )
        .await?,
        roster_players: count(
            pool,
            "SELECT count(DISTINCT ps.player_id) FROM player_season ps
             JOIN team_season ts ON ts.id = ps.team_season_id WHERE ts.season_id = ?",
            season_id,
        )
        .await?,
        players_removed: removed_players(pool, season_id).await?.len() as i64,
        polls: count(
            pool,
            "SELECT count(*) FROM poll_release WHERE season_id = ?",
            season_id,
        )
        .await?,
        all_americans: count(
            pool,
            "SELECT count(*) FROM all_american WHERE season_id = ?",
            season_id,
        )
        .await?,
        playoff: count(
            pool,
            "SELECT (SELECT count(*) FROM playoff_seed WHERE season_id = ?1)
                  + (SELECT count(*) FROM playoff_result WHERE season_id = ?1)",
            season_id,
        )
        .await?
            > 0,
        season_totals: count(
            pool,
            "SELECT count(*) FROM team_season ts WHERE ts.season_id = ?
             AND (EXISTS (SELECT 1 FROM team_season_stats WHERE team_season_id = ts.id)
               OR EXISTS (SELECT 1 FROM player_season_passing WHERE team_season_id = ts.id)
               OR EXISTS (SELECT 1 FROM player_season_rushing WHERE team_season_id = ts.id)
               OR EXISTS (SELECT 1 FROM player_season_receiving WHERE team_season_id = ts.id)
               OR EXISTS (SELECT 1 FROM player_season_defense WHERE team_season_id = ts.id))",
            season_id,
        )
        .await?
            > 0,
        scouted_rosters: count(
            pool,
            "SELECT count(*) FROM team_season ts WHERE ts.season_id = ?
             AND EXISTS (SELECT 1 FROM scouted_player WHERE team_season_id = ts.id)",
            season_id,
        )
        .await?,
        job_changes,
        season,
    };
    Ok((deletion, changes))
}

/// The job before one that starts in `season` is reopened when the coach left
/// it for that job (hired away or promoted at the end of the previous season).
fn reopens(previous: &CoachingStint, season: &Season) -> bool {
    previous.end_year == Some(season.year - 1)
        && matches!(
            previous.end_reason,
            Some(StintEndReason::HiredAway | StintEndReason::Promoted)
        )
}

/// Players on the season's rosters who have no other season and no game lines
/// in another season's games.
async fn removed_players(pool: &SqlitePool, season_id: i64) -> AppResult<Vec<i64>> {
    Ok(sqlx::query_scalar(
        "SELECT DISTINCT ps.player_id FROM player_season ps
         JOIN team_season ts ON ts.id = ps.team_season_id
         WHERE ts.season_id = ?1
           AND NOT EXISTS (
               SELECT 1 FROM player_season o JOIN team_season ots ON ots.id = o.team_season_id
               WHERE o.player_id = ps.player_id AND ots.season_id <> ?1)
           AND NOT EXISTS (
               SELECT 1 FROM game g WHERE g.season_id <> ?1 AND g.id IN (
                   SELECT game_id FROM player_game_passing WHERE player_id = ps.player_id
                   UNION SELECT game_id FROM player_game_rushing WHERE player_id = ps.player_id
                   UNION SELECT game_id FROM player_game_receiving WHERE player_id = ps.player_id))
         ORDER BY ps.player_id",
    )
    .bind(season_id)
    .fetch_all(pool)
    .await?)
}

async fn count(pool: &SqlitePool, sql: &'static str, season_id: i64) -> AppResult<i64> {
    Ok(sqlx::query_scalar(sql)
        .bind(season_id)
        .fetch_one(pool)
        .await?)
}

async fn reopen(tx: &mut SqliteConnection, stint_id: i64) -> AppResult<()> {
    sqlx::query(
        "UPDATE coaching_stint SET end_season_id = NULL, end_week = NULL, end_reason = NULL WHERE id = ?",
    )
    .bind(stint_id)
    .execute(tx)
    .await?;
    Ok(())
}
