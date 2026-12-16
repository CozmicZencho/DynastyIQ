//! Polls: which ones a dynasty keeps, each team's preseason and final rank,
//! and the weekly or final Top 25s the user chose to record.

use sqlx::SqlitePool;

use super::{found, ownership, same_dynasty};
use crate::error::{AppError, AppResult};
use crate::models::validate::in_range;
use crate::models::{
    LAST_WEEK, Poll, PollEntry, PollRelease, RankMoment, SeasonRankings, TeamSeasonRank,
    TrackedPoll, validate_entries,
};

// --- Everything for one season ------------------------------------------------------

/// The polls the dynasty keeps, the coach's team's preseason and final ranks,
/// and every Top 25 recorded in a season.
pub async fn season_rankings(pool: &SqlitePool, season_id: i64) -> AppResult<SeasonRankings> {
    let season = super::seasons::get(pool, season_id).await?;
    let polls = tracked(pool, season.dynasty_id).await?;
    let team = super::schedule::team_for_season(pool, season_id)
        .await?
        .map(|(team, _)| team);
    let team_ranks = match &team {
        Some(team) => match super::seasons::get_team_season(pool, team.id, season_id).await? {
            Some(ts) => team_ranks(pool, ts.id).await?,
            None => Vec::new(),
        },
        None => Vec::new(),
    };
    let releases = list_releases(pool, season_id).await?;
    Ok(SeasonRankings {
        season,
        team,
        polls,
        team_ranks,
        releases,
    })
}

// --- Which polls a dynasty keeps --------------------------------------------------

/// The polls a dynasty keeps. New dynasties keep the AP poll.
pub async fn tracked(pool: &SqlitePool, dynasty_id: i64) -> AppResult<Vec<TrackedPoll>> {
    ownership::dynasty(pool, dynasty_id).await?;
    Ok(sqlx::query_as(
        "SELECT poll, final_top_25 FROM dynasty_poll WHERE dynasty_id = ?
         ORDER BY CASE poll WHEN 'ap' THEN 1 WHEN 'coaches' THEN 2 ELSE 3 END",
    )
    .bind(dynasty_id)
    .fetch_all(pool)
    .await?)
}

/// Chooses the polls a dynasty keeps; an empty list turns polls off. Ranks
/// already recorded for a poll that is turned off are kept, not deleted.
pub async fn set_tracked(
    pool: &SqlitePool,
    dynasty_id: i64,
    polls: &[TrackedPoll],
) -> AppResult<Vec<TrackedPoll>> {
    ownership::dynasty(pool, dynasty_id).await?;
    for (i, p) in polls.iter().enumerate() {
        if polls[..i].iter().any(|q| q.poll == p.poll) {
            return Err(AppError::validation(
                "polls",
                format!("The {} is listed twice.", p.poll.label()),
            ));
        }
    }
    let mut tx = pool.begin().await?;
    sqlx::query("DELETE FROM dynasty_poll WHERE dynasty_id = ?")
        .bind(dynasty_id)
        .execute(&mut *tx)
        .await?;
    for p in polls {
        sqlx::query("INSERT INTO dynasty_poll (dynasty_id, poll, final_top_25) VALUES (?, ?, ?)")
            .bind(dynasty_id)
            .bind(p.poll)
            .bind(p.final_top_25)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    tracked(pool, dynasty_id).await
}

async fn require_tracked(pool: &SqlitePool, dynasty_id: i64, poll: Poll) -> AppResult<TrackedPoll> {
    tracked(pool, dynasty_id)
        .await?
        .into_iter()
        .find(|p| p.poll == poll)
        .ok_or_else(|| {
            AppError::validation(
                "poll",
                format!("The {} is turned off for this dynasty.", poll.label()),
            )
        })
}

// --- A team's preseason and final rank -------------------------------------------

/// Records a team's preseason or final rank in a poll. `None` means unranked.
pub async fn save_team_rank(
    pool: &SqlitePool,
    team_season_id: i64,
    poll: Poll,
    moment: RankMoment,
    rank: Option<i64>,
) -> AppResult<TeamSeasonRank> {
    if let Some(r) = rank {
        in_range("rank", "the rank", r, 1, 25)?;
    }
    let (season_id, team_id) = team_season_parts(pool, team_season_id).await?;
    let dynasty = ownership::season(pool, season_id).await?;
    require_tracked(pool, dynasty, poll).await?;

    if moment == RankMoment::Final
        && let Some(release) = get_release(pool, season_id, poll, None).await?
    {
        let mut ranks = final_team_ranks(pool, season_id, poll).await?;
        ranks.retain(|(t, _)| *t != team_id);
        ranks.push((team_id, rank));
        check_final_agrees(pool, poll, &ranks, &release.entries).await?;
    }

    Ok(sqlx::query_as(
        "INSERT INTO team_season_rank (team_season_id, poll, moment, rank) VALUES (?, ?, ?, ?)
         ON CONFLICT (team_season_id, poll, moment) DO UPDATE SET rank = excluded.rank
         RETURNING *",
    )
    .bind(team_season_id)
    .bind(poll)
    .bind(moment)
    .bind(rank)
    .fetch_one(pool)
    .await?)
}

/// Removes a recorded rank, so it is "not recorded" again.
pub async fn clear_team_rank(
    pool: &SqlitePool,
    team_season_id: i64,
    poll: Poll,
    moment: RankMoment,
) -> AppResult<()> {
    sqlx::query(
        "DELETE FROM team_season_rank WHERE team_season_id = ? AND poll = ? AND moment = ?",
    )
    .bind(team_season_id)
    .bind(poll)
    .bind(moment)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn team_ranks(pool: &SqlitePool, team_season_id: i64) -> AppResult<Vec<TeamSeasonRank>> {
    Ok(sqlx::query_as(
        "SELECT * FROM team_season_rank WHERE team_season_id = ?
         ORDER BY CASE poll WHEN 'ap' THEN 1 WHEN 'coaches' THEN 2 ELSE 3 END, moment DESC",
    )
    .bind(team_season_id)
    .fetch_all(pool)
    .await?)
}

async fn team_season_parts(pool: &SqlitePool, team_season_id: i64) -> AppResult<(i64, i64)> {
    let parts = sqlx::query_as("SELECT season_id, team_id FROM team_season WHERE id = ?")
        .bind(team_season_id)
        .fetch_optional(pool)
        .await?;
    found(parts, format!("Team season {team_season_id}"))
}

/// Every team's recorded final rank in a poll for a season.
async fn final_team_ranks(
    pool: &SqlitePool,
    season_id: i64,
    poll: Poll,
) -> AppResult<Vec<(i64, Option<i64>)>> {
    Ok(sqlx::query_as(
        "SELECT ts.team_id, r.rank FROM team_season_rank r
         JOIN team_season ts ON ts.id = r.team_season_id
         WHERE ts.season_id = ? AND r.poll = ? AND r.moment = 'final'",
    )
    .bind(season_id)
    .bind(poll)
    .fetch_all(pool)
    .await?)
}

/// A team's recorded final rank and the final Top 25 must not disagree.
async fn check_final_agrees(
    pool: &SqlitePool,
    poll: Poll,
    team_ranks: &[(i64, Option<i64>)],
    entries: &[PollEntry],
) -> AppResult<()> {
    let name = |team_id: i64| async move {
        sqlx::query_scalar::<_, String>("SELECT school_name FROM team WHERE id = ?")
            .bind(team_id)
            .fetch_one(pool)
            .await
    };
    let poll = poll.label();
    for &(team_id, rank) in team_ranks {
        let listed = entries.iter().find(|e| e.team_id == team_id);
        let message = match (rank, listed) {
            (None, Some(e)) => {
                let team = name(team_id).await?;
                format!(
                    "{team} is recorded as unranked in the final {poll}, but the final Top 25 lists {team} at {}.",
                    e.rank
                )
            }
            (Some(r), Some(e)) if e.rank != r => {
                let team = name(team_id).await?;
                format!(
                    "{team}'s final {poll} rank is {r}, but the final Top 25 lists {team} at {}.",
                    e.rank
                )
            }
            (Some(r), None) => match entries.iter().find(|e| e.rank == r) {
                Some(other) => format!(
                    "{}'s final {poll} rank is {r}, but the final Top 25 lists {} at {r}.",
                    name(team_id).await?,
                    name(other.team_id).await?
                ),
                None => continue,
            },
            _ => continue,
        };
        return Err(AppError::Conflict(message));
    }
    Ok(())
}

// --- Recorded Top 25s ---------------------------------------------------------------

/// Records a weekly Top 25 (`week` 0-20, see `models::calendar`) or the final Top 25 (`week: None`),
/// replacing what was recorded before. Spots can be left empty.
pub async fn save_release(
    pool: &SqlitePool,
    season_id: i64,
    poll: Poll,
    week: Option<i64>,
    entries: &[PollEntry],
) -> AppResult<PollRelease> {
    if let Some(w) = week {
        in_range("week", "the week", w, 0, LAST_WEEK)?;
    }
    validate_entries(entries)?;
    let dynasty = ownership::season(pool, season_id).await?;
    let tracked = require_tracked(pool, dynasty, poll).await?;
    if week.is_none() && !tracked.final_top_25 {
        return Err(AppError::validation(
            "week",
            format!(
                "Recording the final Top 25 is turned off for the {}.",
                poll.label()
            ),
        ));
    }
    for entry in entries {
        same_dynasty(
            dynasty,
            ownership::team(pool, entry.team_id).await?,
            "teamId",
            "The team",
        )?;
    }
    if week.is_none() {
        check_final_agrees(
            pool,
            poll,
            &final_team_ranks(pool, season_id, poll).await?,
            entries,
        )
        .await?;
    }

    let mut tx = pool.begin().await?;
    let id: i64 =
        match release_id(&mut *tx, season_id, poll, week).await? {
            Some(id) => id,
            None => sqlx::query_scalar(
                "INSERT INTO poll_release (season_id, poll, week) VALUES (?, ?, ?) RETURNING id",
            )
            .bind(season_id)
            .bind(poll)
            .bind(week)
            .fetch_one(&mut *tx)
            .await?,
        };
    sqlx::query("DELETE FROM poll_entry WHERE poll_release_id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    for entry in entries {
        sqlx::query(
            "INSERT INTO poll_entry (poll_release_id, rank, team_id, points, first_place_votes)
             VALUES (?, ?, ?, ?, ?)",
        )
        .bind(id)
        .bind(entry.rank)
        .bind(entry.team_id)
        .bind(entry.points)
        .bind(entry.first_place_votes)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(get_release(pool, season_id, poll, week)
        .await?
        .expect("the release was just saved"))
}

async fn release_id<'e>(
    executor: impl sqlx::SqliteExecutor<'e>,
    season_id: i64,
    poll: Poll,
    week: Option<i64>,
) -> AppResult<Option<i64>> {
    Ok(sqlx::query_scalar(
        "SELECT id FROM poll_release WHERE season_id = ? AND poll = ? AND week IS ?",
    )
    .bind(season_id)
    .bind(poll)
    .bind(week)
    .fetch_optional(executor)
    .await?)
}

pub async fn get_release(
    pool: &SqlitePool,
    season_id: i64,
    poll: Poll,
    week: Option<i64>,
) -> AppResult<Option<PollRelease>> {
    let release: Option<PollRelease> =
        sqlx::query_as("SELECT * FROM poll_release WHERE season_id = ? AND poll = ? AND week IS ?")
            .bind(season_id)
            .bind(poll)
            .bind(week)
            .fetch_optional(pool)
            .await?;
    match release {
        Some(mut release) => {
            release.entries = entries(pool, release.id).await?;
            Ok(Some(release))
        }
        None => Ok(None),
    }
}

/// Every recorded Top 25 in a season: weekly ones by week, then the final ones.
pub async fn list_releases(pool: &SqlitePool, season_id: i64) -> AppResult<Vec<PollRelease>> {
    let mut releases: Vec<PollRelease> = sqlx::query_as(
        "SELECT * FROM poll_release WHERE season_id = ?
         ORDER BY week IS NULL, week, CASE poll WHEN 'ap' THEN 1 WHEN 'coaches' THEN 2 ELSE 3 END",
    )
    .bind(season_id)
    .fetch_all(pool)
    .await?;
    for release in &mut releases {
        release.entries = entries(pool, release.id).await?;
    }
    Ok(releases)
}

async fn entries(pool: &SqlitePool, release_id: i64) -> AppResult<Vec<PollEntry>> {
    Ok(sqlx::query_as(
        "SELECT rank, team_id, points, first_place_votes FROM poll_entry
         WHERE poll_release_id = ? ORDER BY rank",
    )
    .bind(release_id)
    .fetch_all(pool)
    .await?)
}

/// Removes a recorded Top 25 (unticks that week).
pub async fn delete_release(
    pool: &SqlitePool,
    season_id: i64,
    poll: Poll,
    week: Option<i64>,
) -> AppResult<()> {
    sqlx::query("DELETE FROM poll_release WHERE season_id = ? AND poll = ? AND week IS ?")
        .bind(season_id)
        .bind(poll)
        .bind(week)
        .execute(pool)
        .await?;
    Ok(())
}

// --- A Top 25 read from screenshots -------------------------------------------------

/// Saves a Top 25 read from the game's screens and reviewed by the user, like
/// `save_release`, and:
/// - turns the poll on for the dynasty (and its final Top 25, for the final poll),
///   since the user chose to record it;
/// - for the final poll, records the coach's team's final rank: its spot, or
///   unranked when the whole Top 25 was read without it;
/// - with `fill_game_ranks`, sets the ranks at kickoff of the coach's game that
///   week from the poll, for a game with no ranks entered yet.
///
/// Returns the games whose ranks were set.
pub async fn import_release(
    pool: &SqlitePool,
    season_id: i64,
    poll: Poll,
    week: Option<i64>,
    entries: &[PollEntry],
    fill_game_ranks: bool,
) -> AppResult<Vec<i64>> {
    if let Some(w) = week {
        in_range("week", "the week", w, 0, LAST_WEEK)?;
    }
    validate_entries(entries)?;
    let dynasty = ownership::season(pool, season_id).await?;
    for entry in entries {
        same_dynasty(
            dynasty,
            ownership::team(pool, entry.team_id).await?,
            "teamId",
            "The team",
        )?;
    }

    sqlx::query(
        "INSERT INTO dynasty_poll (dynasty_id, poll, final_top_25) VALUES (?, ?, ?)
         ON CONFLICT (dynasty_id, poll) DO UPDATE SET final_top_25 = max(final_top_25, excluded.final_top_25)",
    )
    .bind(dynasty)
    .bind(poll)
    .bind(week.is_none())
    .execute(pool)
    .await?;

    let rank_of = |team_id: i64| {
        entries
            .iter()
            .find(|e| e.team_id == team_id)
            .map(|e| e.rank)
    };
    let complete = entries.len() == 25;
    if week.is_none()
        && let Some((team, _)) = super::schedule::team_for_season(pool, season_id).await?
        && (complete || rank_of(team.id).is_some())
    {
        let team_season = super::schedule::coach_team_season_id(pool, season_id, "rank").await?;
        sqlx::query(
            "INSERT INTO team_season_rank (team_season_id, poll, moment, rank) VALUES (?, ?, 'final', ?)
             ON CONFLICT (team_season_id, poll, moment) DO UPDATE SET rank = excluded.rank",
        )
        .bind(team_season)
        .bind(poll)
        .bind(rank_of(team.id))
        .execute(pool)
        .await?;
    }

    save_release(pool, season_id, poll, week, entries).await?;

    let mut ranked = Vec::new();
    if fill_game_ranks && let Some(w) = week {
        for game in super::games::list_for_season(pool, season_id).await? {
            if game.week != w || game.home_rank.is_some() || game.away_rank.is_some() {
                continue;
            }
            let (home, away) = (rank_of(game.home_team_id), rank_of(game.away_team_id));
            if home.is_some() || away.is_some() {
                super::games::set_ranks(pool, game.id, home, away).await?;
                ranked.push(game.id);
            }
        }
    }
    Ok(ranked)
}
