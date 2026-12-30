//! Deleting the latest season: what goes with it, what is kept, and the coach's jobs.

mod common;

use dynastyiq_lib::database::{
    career, dynasties, roster, schedule, season_deletion, seasons, teams,
};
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
            custom_team: None,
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

fn game_row(week: i64, opponent: i64) -> ScheduleRowInput {
    ScheduleRowInput {
        week,
        opponent_id: Some(opponent),
        location: Location::Home,
        phase: None,
        name: None,
        team_rank: None,
        opponent_rank: None,
        team_score: Some(28),
        opponent_score: Some(14),
        simulated: false,
    }
}

async fn add_player(pool: &SqlitePool, season_id: i64, last_name: &str) -> i64 {
    let roster = roster::add_new_player(
        pool,
        season_id,
        PlayerInput {
            first_name: Some("Sam".into()),
            last_name: last_name.into(),
            position: Some("QB".into()),
        },
        RosterEntryInput::default(),
    )
    .await
    .unwrap();
    roster
        .players
        .iter()
        .find(|e| e.last_name == last_name)
        .unwrap()
        .player_id
}

#[tokio::test]
async fn deleting_the_latest_season_removes_what_was_recorded_in_it() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let oregon = team(&t.pool, s.dynasty, "Oregon").await;
    let veteran = add_player(&t.pool, s.season_2026, "Veteran").await;
    let next = career::advance_season(&t.pool, s.dynasty).await.unwrap();
    roster::save_entry(&t.pool, next.id, veteran, RosterEntryInput::default())
        .await
        .unwrap();
    add_player(&t.pool, next.id, "Freshman").await;
    schedule::save(&t.pool, next.id, vec![game_row(1, oregon)], None)
        .await
        .unwrap();

    let preview = season_deletion::preview(&t.pool, next.id).await.unwrap();
    assert_eq!(preview.season.year, 2027);
    assert_eq!(preview.games, 1);
    assert_eq!(preview.roster_players, 2);
    assert_eq!(preview.players_removed, 1);
    assert!(preview.job_changes.is_empty());
    assert_eq!(common::count(&t.pool, "season").await, 2);

    let deleted = season_deletion::delete(&t.pool, next.id).await.unwrap();
    assert_eq!(deleted, preview);
    let left = seasons::list_for_dynasty(&t.pool, s.dynasty).await.unwrap();
    assert_eq!(left.iter().map(|s| s.year).collect::<Vec<_>>(), [2026]);
    assert_eq!(common::count(&t.pool, "game").await, 0);
    let players: Vec<String> = sqlx::query_scalar("SELECT last_name FROM player")
        .fetch_all(&t.pool)
        .await
        .unwrap();
    assert_eq!(players, ["Veteran"]);

    // The job carries on, and advancing again works.
    let jobs = career::career(&t.pool, s.coach).await.unwrap().jobs;
    assert_eq!(jobs.len(), 1);
    assert!(jobs[0].stint.is_current());
    let again = career::advance_season(&t.pool, s.dynasty).await.unwrap();
    assert_eq!(again.year, 2027);
}

#[tokio::test]
async fn only_the_latest_season_and_never_the_first_can_be_deleted() {
    let t = common::open().await;
    let s = start(&t.pool).await;

    let error = season_deletion::preview(&t.pool, s.season_2026)
        .await
        .unwrap_err();
    assert!(matches!(&error, AppError::Conflict(m) if m.contains("first season")));

    career::advance_season(&t.pool, s.dynasty).await.unwrap();
    let error = season_deletion::delete(&t.pool, s.season_2026)
        .await
        .unwrap_err();
    assert!(
        matches!(&error, AppError::Conflict(m) if m.starts_with("Only the latest season, 2027,"))
    );
    assert_eq!(common::count(&t.pool, "season").await, 2);
}

#[tokio::test]
async fn deleting_the_season_a_new_job_starts_in_undoes_the_move() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let oregon = team(&t.pool, s.dynasty, "Oregon").await;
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
    let next = seasons::list_for_dynasty(&t.pool, s.dynasty).await.unwrap()[1].id;

    let deleted = season_deletion::delete(&t.pool, next).await.unwrap();
    assert_eq!(
        deleted.job_changes,
        ["The move to Oregon is undone, so the coach is back at Maryland."]
    );
    let jobs = career::career(&t.pool, s.coach).await.unwrap().jobs;
    assert_eq!(jobs.len(), 1);
    assert_eq!(jobs[0].team.school_name, "Maryland");
    assert!(jobs[0].stint.is_current());
}

#[tokio::test]
async fn deleting_the_season_of_a_promotion_undoes_it() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let maryland = team(&t.pool, s.dynasty, "Maryland").await;
    career::new_job(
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
    let next = seasons::list_for_dynasty(&t.pool, s.dynasty).await.unwrap()[1].id;

    let preview = season_deletion::preview(&t.pool, next).await.unwrap();
    assert_eq!(
        preview.job_changes,
        [
            "The promotion to head coach at Maryland is undone, so the coach is offensive coordinator again."
        ]
    );
    season_deletion::delete(&t.pool, next).await.unwrap();
    let jobs = career::career(&t.pool, s.coach).await.unwrap().jobs;
    assert_eq!(jobs.len(), 1);
    assert_eq!(jobs[0].stint.role, CoachRole::OffensiveCoordinator);
    assert!(jobs[0].stint.is_current());
}

#[tokio::test]
async fn a_job_that_ended_in_the_deleted_season_is_kept_and_reopened() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let next = career::advance_season(&t.pool, s.dynasty).await.unwrap();
    career::leave_job(
        &t.pool,
        s.coach,
        LeaveJobInput {
            season_id: next.id,
            week: 6,
            reason: LeaveReason::Fired,
        },
    )
    .await
    .unwrap();

    let deleted = season_deletion::delete(&t.pool, next.id).await.unwrap();
    assert_eq!(
        deleted.job_changes,
        ["Leaving Maryland in 2027 is undone, so that job is current again."]
    );
    let jobs = career::career(&t.pool, s.coach).await.unwrap().jobs;
    assert_eq!(jobs.len(), 1);
    assert_eq!(jobs[0].stint.start_year, 2026);
    assert!(jobs[0].stint.is_current());
}
