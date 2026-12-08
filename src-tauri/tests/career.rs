//! Advancing seasons, changing jobs, and the coach's record.

mod common;

use dynastyiq_lib::database::{career, dynasties, schedule, seasons, teams};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::*;
use sqlx::SqlitePool;

struct Setup {
    dynasty: i64,
    coach: i64,
    season_2026: i64,
}

async fn start(pool: &SqlitePool) -> Setup {
    let summary = dynasties::start(
        pool,
        StartDynastyInput {
            name: "Terps".into(),
            game_title: None,
            start_year: 2026,
            coach: CoachInput {
                first_name: "Cam".into(),
                last_name: "Cosmic".into(),
                archetype: None,
                notes: None,
            },
            school_name: "Maryland".into(),
            role: CoachRole::OffensiveCoordinator,
        },
    )
    .await
    .unwrap();
    let dynasty = summary.dynasty.id;
    Setup {
        dynasty,
        coach: summary.coach.unwrap().id,
        season_2026: seasons::list_for_dynasty(pool, dynasty).await.unwrap()[0].id,
    }
}

async fn team(pool: &SqlitePool, dynasty: i64, name: &str) -> i64 {
    teams::find_by_name(pool, dynasty, name)
        .await
        .unwrap()
        .unwrap()
        .id
}

fn game_row(week: i64, opponent: i64, ours: i64, theirs: i64) -> ScheduleRowInput {
    ScheduleRowInput {
        week,
        opponent_id: Some(opponent),
        location: Location::Home,
        phase: None,
        name: None,
        team_rank: None,
        opponent_rank: None,
        team_score: Some(ours),
        opponent_score: Some(theirs),
        simulated: false,
    }
}

#[tokio::test]
async fn advancing_adds_an_empty_season_and_keeps_the_job() {
    let t = common::open().await;
    let s = start(&t.pool).await;

    let season = career::advance_season(&t.pool, s.dynasty).await.unwrap();
    assert_eq!(season.year, 2027);
    assert_eq!(season.dynasty_year, 2);

    let next = schedule::get(&t.pool, season.id).await.unwrap();
    assert_eq!(next.team.unwrap().school_name, "Maryland");
    assert!(next.weeks.iter().all(|w| w.game.is_none()));

    let error = seasons::create(&t.pool, s.dynasty, 2027).await.unwrap_err();
    assert!(matches!(error, AppError::Duplicate(_)));
}

#[tokio::test]
async fn a_new_job_starts_in_week_0_of_the_next_season() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let oregon = team(&t.pool, s.dynasty, "Oregon").await;

    let result = career::new_job(
        &t.pool,
        s.coach,
        NewJobInput {
            hired_in_season_id: s.season_2026,
            team_id: oregon,
            role: CoachRole::HeadCoach,
        },
    )
    .await
    .unwrap();

    assert_eq!(result.jobs.len(), 2);
    let old = &result.jobs[0].stint;
    assert_eq!(old.end_year, Some(2026));
    assert_eq!(old.end_week, Some(LAST_WEEK));
    assert_eq!(old.end_reason, Some(StintEndReason::HiredAway));
    let new = &result.jobs[1];
    assert_eq!(new.team.school_name, "Oregon");
    assert_eq!((new.stint.start_year, new.stint.start_week), (2027, 0));
    assert!(new.stint.is_current());
    assert_eq!(
        result.last_change.as_deref(),
        Some("Undo the move to Oregon")
    );

    // The 2027 season was added for the new job; 2026 is still Maryland's.
    let all = seasons::list_for_dynasty(&t.pool, s.dynasty).await.unwrap();
    assert_eq!(all.len(), 2);
    let (team_2026, _) = schedule::team_for_season(&t.pool, s.season_2026)
        .await
        .unwrap()
        .unwrap();
    let (team_2027, role) = schedule::team_for_season(&t.pool, all[1].id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(team_2026.school_name, "Maryland");
    assert_eq!(team_2027.school_name, "Oregon");
    assert_eq!(role, CoachRole::HeadCoach);

    // Undo puts the coach back at Maryland; the season stays.
    let undone = career::undo_last_change(&t.pool, s.coach).await.unwrap();
    assert_eq!(undone.jobs.len(), 1);
    assert!(undone.jobs[0].stint.is_current());
    assert_eq!(undone.last_change, None);
    assert_eq!(
        seasons::list_for_dynasty(&t.pool, s.dynasty)
            .await
            .unwrap()
            .len(),
        2
    );
}

#[tokio::test]
async fn a_new_role_at_the_same_school_is_a_promotion() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let maryland = team(&t.pool, s.dynasty, "Maryland").await;

    let result = career::new_job(
        &t.pool,
        s.coach,
        NewJobInput {
            hired_in_season_id: s.season_2026,
            team_id: maryland,
            role: CoachRole::HeadCoach,
        },
    )
    .await
    .unwrap();
    assert_eq!(
        result.jobs[0].stint.end_reason,
        Some(StintEndReason::Promoted)
    );
    assert_eq!(
        result.last_change.as_deref(),
        Some("Undo the promotion to head coach")
    );

    let error = career::new_job(
        &t.pool,
        s.coach,
        NewJobInput {
            hired_in_season_id: s.season_2026,
            team_id: maryland,
            role: CoachRole::HeadCoach,
        },
    )
    .await
    .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The coach is already head coach at Maryland."
    );
}

#[tokio::test]
async fn a_new_job_cannot_be_recorded_before_the_current_one_started() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let oregon = team(&t.pool, s.dynasty, "Oregon").await;
    let usc = team(&t.pool, s.dynasty, "USC").await;
    career::new_job(
        &t.pool,
        s.coach,
        NewJobInput {
            hired_in_season_id: s.season_2026,
            team_id: oregon,
            role: CoachRole::HeadCoach,
        },
    )
    .await
    .unwrap();

    let error = career::new_job(
        &t.pool,
        s.coach,
        NewJobInput {
            hired_in_season_id: s.season_2026,
            team_id: usc,
            role: CoachRole::HeadCoach,
        },
    )
    .await
    .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The coach's current job started in 2027, so the new job must be recorded in 2027 or later."
    );
}

#[tokio::test]
async fn a_firing_greys_out_the_rest_of_the_season() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let byu = team(&t.pool, s.dynasty, "BYU").await;
    let michigan = team(&t.pool, s.dynasty, "Michigan").await;
    let oregon = team(&t.pool, s.dynasty, "Oregon").await;
    schedule::save(
        &t.pool,
        s.season_2026,
        vec![
            game_row(1, byu, 31, 28),
            game_row(8, michigan, 10, 42),
            game_row(9, oregon, 35, 7),
        ],
    )
    .await
    .unwrap();

    let fired = career::leave_job(
        &t.pool,
        s.coach,
        LeaveJobInput {
            season_id: s.season_2026,
            week: 8,
            reason: LeaveReason::Fired,
        },
    )
    .await
    .unwrap();
    assert_eq!(fired.record, Record { wins: 1, losses: 1 });
    assert_eq!(fired.jobs[0].stint.end_reason, Some(StintEndReason::Fired));
    assert_eq!(fired.last_change.as_deref(), Some("Undo leaving Maryland"));

    let season = schedule::get(&t.pool, s.season_2026).await.unwrap();
    assert_eq!((season.wins, season.losses), (1, 1));
    assert!(season.weeks[8].game.as_ref().unwrap().coached);
    let after = season.weeks[9].game.as_ref().unwrap();
    assert!(!after.coached);
    assert_eq!(after.outcome, Some(Outcome::Win));

    // With no new job, the next season has no team.
    let next = career::advance_season(&t.pool, s.dynasty).await.unwrap();
    let next = schedule::get(&t.pool, next.id).await.unwrap();
    assert!(next.team.is_none());

    let summary = &dynasties::list_summaries(&t.pool).await.unwrap()[0];
    assert_eq!(summary.current_job, None);
    assert_eq!(summary.record, Record { wins: 1, losses: 1 });

    // Hired after the 2027 season: the job starts in 2028.
    let all = seasons::list_for_dynasty(&t.pool, s.dynasty).await.unwrap();
    let rehired = career::new_job(
        &t.pool,
        s.coach,
        NewJobInput {
            hired_in_season_id: all[1].id,
            team_id: oregon,
            role: CoachRole::DefensiveCoordinator,
        },
    )
    .await
    .unwrap();
    assert_eq!(
        rehired.jobs[0].stint.end_reason,
        Some(StintEndReason::Fired)
    );
    assert_eq!(rehired.jobs[1].stint.start_year, 2028);

    // Undoing the hire leaves the firing in place.
    let undone = career::undo_last_change(&t.pool, s.coach).await.unwrap();
    assert_eq!(undone.jobs.len(), 1);
    assert_eq!(undone.jobs[0].stint.end_reason, Some(StintEndReason::Fired));
}

#[tokio::test]
async fn leaving_needs_a_current_job_and_a_real_week() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let error = career::leave_job(
        &t.pool,
        s.coach,
        LeaveJobInput {
            season_id: s.season_2026,
            week: 21,
            reason: LeaveReason::Retired,
        },
    )
    .await
    .unwrap_err();
    assert_eq!(error.to_string(), "The season ends with Bowl Week 4.");

    career::leave_job(
        &t.pool,
        s.coach,
        LeaveJobInput {
            season_id: s.season_2026,
            week: LAST_WEEK,
            reason: LeaveReason::Retired,
        },
    )
    .await
    .unwrap();
    let error = career::leave_job(
        &t.pool,
        s.coach,
        LeaveJobInput {
            season_id: s.season_2026,
            week: LAST_WEEK,
            reason: LeaveReason::Retired,
        },
    )
    .await
    .unwrap_err();
    assert_eq!(error.to_string(), "The coach has no job to leave.");

    // The first job itself can be reopened, but not removed.
    career::undo_last_change(&t.pool, s.coach).await.unwrap();
    let error = career::undo_last_change(&t.pool, s.coach)
        .await
        .unwrap_err();
    assert_eq!(error.to_string(), "The coach's first job cannot be undone.");
}
