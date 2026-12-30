//! The coaching career dashboard: records by role, school, season, and kind of game.

mod common;

use dynastyiq_lib::database::{
    career, career_dashboard, dynasties, polls, schedule, seasons, teams,
};
use dynastyiq_lib::models::*;
use sqlx::SqlitePool;

async fn team(pool: &SqlitePool, dynasty: i64, name: &str) -> i64 {
    teams::find_by_name(pool, dynasty, name)
        .await
        .unwrap()
        .unwrap()
        .id
}

fn row(week: i64, opponent: i64, ours: Option<i64>, theirs: Option<i64>) -> ScheduleRowInput {
    ScheduleRowInput {
        week,
        opponent_id: Some(opponent),
        location: Location::Home,
        phase: None,
        name: None,
        team_rank: None,
        opponent_rank: None,
        team_score: ours,
        opponent_score: theirs,
        simulated: false,
    }
}

async fn season(pool: &SqlitePool, dynasty: i64, index: usize) -> i64 {
    seasons::list_for_dynasty(pool, dynasty).await.unwrap()[index].id
}

fn record(wins: i64, losses: i64) -> Record {
    Record { wins, losses }
}

/// The bracket's final, stored directly: the dashboard reads only its winner.
async fn champion(pool: &SqlitePool, season_id: i64, team_id: i64) {
    sqlx::query(
        "INSERT INTO playoff_result (season_id, round, slot, winner_team_id) VALUES (?, 'championship', 1, ?)",
    )
    .bind(season_id)
    .bind(team_id)
    .execute(pool)
    .await
    .unwrap();
}

#[tokio::test]
async fn a_career_is_split_by_role_school_season_and_kind_of_game() {
    let t = common::open().await;
    let summary = dynasties::start(
        &t.pool,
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
    let coach = summary.coach.unwrap().id;
    let maryland = team(&t.pool, dynasty, "Maryland").await;
    let oregon = team(&t.pool, dynasty, "Oregon").await;
    let michigan = team(&t.pool, dynasty, "Michigan").await;
    let byu = team(&t.pool, dynasty, "BYU").await;

    // 2026, offensive coordinator at Maryland: 3-1 with a conference title and a bowl win.
    let s2026 = season(&t.pool, dynasty, 0).await;
    schedule::save(
        &t.pool,
        s2026,
        vec![
            ScheduleRowInput {
                opponent_rank: Some(8),
                ..row(1, byu, Some(31), Some(28))
            },
            ScheduleRowInput {
                location: Location::Away,
                ..row(5, michigan, Some(10), Some(24))
            },
            ScheduleRowInput {
                location: Location::Neutral,
                ..row(16, oregon, Some(27), Some(20))
            },
            ScheduleRowInput {
                location: Location::Neutral,
                phase: Some(GamePhase::Bowl),
                name: Some("Pinstripe Bowl".into()),
                ..row(17, michigan, Some(17), Some(14))
            },
        ],
        None,
    )
    .await
    .unwrap();

    // 2027, promoted to head coach: 1-1 and the national title.
    career::new_job(
        &t.pool,
        coach,
        NewJobInput {
            hired_in_season_id: s2026,
            team_id: maryland,
            role: CoachRole::HeadCoach,
        },
    )
    .await
    .unwrap();
    let s2027 = season(&t.pool, dynasty, 1).await;
    schedule::save(
        &t.pool,
        s2027,
        vec![
            ScheduleRowInput {
                location: Location::Neutral,
                opponent_rank: Some(3),
                ..row(1, oregon, Some(10), Some(14))
            },
            ScheduleRowInput {
                location: Location::Neutral,
                phase: Some(GamePhase::Playoff),
                ..row(20, michigan, Some(35), Some(31))
            },
        ],
        None,
    )
    .await
    .unwrap();
    // The final is in the bracket and on the schedule: one title, not two.
    champion(&t.pool, s2027, maryland).await;
    let ts = schedule::coach_team_season_id(&t.pool, s2027, "rank")
        .await
        .unwrap();
    polls::save_team_rank(&t.pool, ts, Poll::Ap, RankMoment::Final, Some(1))
        .await
        .unwrap();

    // 2028, hired away by Oregon and fired after Week 2: only Week 1 counts,
    // and Oregon's title that year is not the coach's.
    career::new_job(
        &t.pool,
        coach,
        NewJobInput {
            hired_in_season_id: s2027,
            team_id: oregon,
            role: CoachRole::HeadCoach,
        },
    )
    .await
    .unwrap();
    let s2028 = season(&t.pool, dynasty, 2).await;
    schedule::save(
        &t.pool,
        s2028,
        vec![
            row(1, byu, Some(42), Some(3)),
            row(3, michigan, Some(0), Some(7)),
        ],
        None,
    )
    .await
    .unwrap();
    career::leave_job(
        &t.pool,
        coach,
        LeaveJobInput {
            season_id: s2028,
            week: 2,
            reason: LeaveReason::Fired,
        },
    )
    .await
    .unwrap();
    champion(&t.pool, s2028, oregon).await;

    let d = career_dashboard::get(&t.pool, dynasty)
        .await
        .unwrap()
        .unwrap();
    let s = d.splits;
    assert_eq!(s.overall, record(5, 2));
    assert_eq!(s.regular_season, record(2, 2));
    assert_eq!(s.conference_championship, record(1, 0));
    assert_eq!(s.bowl, record(1, 0));
    assert_eq!(s.playoff, record(1, 0));
    assert_eq!(s.vs_ranked, record(1, 1));
    assert_eq!(s.vs_top_10, record(1, 1));
    assert_eq!(s.home, record(2, 0));
    assert_eq!(s.away, record(0, 1));
    assert_eq!(s.neutral, record(3, 1));
    assert!(s.ranks_recorded);

    let roles: Vec<(CoachRole, i64, Record, i64, i64)> = d
        .by_role
        .iter()
        .map(|r| {
            (
                r.role,
                r.seasons,
                r.record,
                r.conference_titles,
                r.national_titles,
            )
        })
        .collect();
    assert_eq!(
        roles,
        [
            (CoachRole::HeadCoach, 2, record(2, 1), 0, 1),
            (CoachRole::OffensiveCoordinator, 1, record(3, 1), 1, 0),
        ]
    );

    let schools: Vec<_> = d
        .by_school
        .iter()
        .map(|s| {
            (
                s.team.school_name.as_str(),
                s.roles.clone(),
                s.first_year,
                s.last_year,
                s.seasons,
                s.record,
            )
        })
        .collect();
    assert_eq!(
        schools,
        [
            (
                "Maryland",
                vec![CoachRole::OffensiveCoordinator, CoachRole::HeadCoach],
                2026,
                Some(2027),
                2,
                record(4, 2)
            ),
            (
                "Oregon",
                vec![CoachRole::HeadCoach],
                2028,
                Some(2028),
                1,
                record(1, 0)
            ),
        ]
    );
    assert_eq!(
        (
            d.by_school[0].conference_titles,
            d.by_school[0].national_titles
        ),
        (1, 1)
    );

    let years: Vec<(i64, Record, bool, bool, bool, Option<i64>)> = d
        .seasons
        .iter()
        .map(|s| {
            (
                s.year,
                s.record,
                s.conference_title,
                s.national_title,
                s.left_during_season,
                s.final_rank.and_then(|r| r.rank),
            )
        })
        .collect();
    assert_eq!(
        years,
        [
            (2026, record(3, 1), true, false, false, None),
            (2027, record(1, 1), false, true, false, Some(1)),
            (2028, record(1, 0), false, false, true, None),
        ]
    );
    assert_eq!(d.seasons[0].conference_record, record(2, 1));

    let post: Vec<(i64, GamePhase, Option<&str>, Option<Outcome>)> = d
        .postseason
        .iter()
        .map(|g| (g.year, g.phase, g.name.as_deref(), g.outcome))
        .collect();
    assert_eq!(
        post,
        [
            (
                2026,
                GamePhase::ConferenceChampionship,
                None,
                Some(Outcome::Win)
            ),
            (
                2026,
                GamePhase::Bowl,
                Some("Pinstripe Bowl"),
                Some(Outcome::Win)
            ),
            (2027, GamePhase::Playoff, None, Some(Outcome::Win)),
        ]
    );
}

#[tokio::test]
async fn a_new_career_has_empty_records() {
    let t = common::open().await;
    let summary = dynasties::start(
        &t.pool,
        StartDynastyInput {
            name: "Ducks".into(),
            game_title: None,
            start_year: 2026,
            coach: CoachInput {
                first_name: "Cam".into(),
                last_name: "Cosmic".into(),
                archetype: None,
                notes: None,
            },
            school_name: "Oregon".into(),
            role: CoachRole::HeadCoach,
            custom_team: None,
        },
    )
    .await
    .unwrap();
    let d = career_dashboard::get(&t.pool, summary.dynasty.id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(d.splits, CareerSplits::default());
    assert_eq!(d.by_role.len(), 1);
    assert_eq!(d.by_role[0].seasons, 1);
    assert_eq!(d.by_school[0].last_year, None);
    assert_eq!(d.seasons.len(), 1);
    assert!(d.postseason.is_empty());
}

fn playoff(week: i64, opponent: i64, ours: i64, theirs: i64) -> ScheduleRowInput {
    ScheduleRowInput {
        location: Location::Neutral,
        phase: Some(GamePhase::Playoff),
        ..row(week, opponent, Some(ours), Some(theirs))
    }
}

#[tokio::test]
async fn a_won_playoff_final_on_the_schedule_is_a_national_title() {
    let t = common::open().await;
    let summary = dynasties::start(
        &t.pool,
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
            role: CoachRole::HeadCoach,
            custom_team: None,
        },
    )
    .await
    .unwrap();
    let dynasty = summary.dynasty.id;
    let oregon = team(&t.pool, dynasty, "Oregon").await;
    let michigan = team(&t.pool, dynasty, "Michigan").await;
    let byu = team(&t.pool, dynasty, "BYU").await;

    // 2026: the final won, with no bracket entered.
    let s2026 = season(&t.pool, dynasty, 0).await;
    schedule::save(
        &t.pool,
        s2026,
        vec![
            row(1, byu, Some(31), Some(28)),
            playoff(19, oregon, 24, 21),
            playoff(20, michigan, 35, 31),
        ],
        None,
    )
    .await
    .unwrap();

    // 2027: a semifinal won, then the final lost. Not a title.
    let s2027 = seasons::create(&t.pool, dynasty, 2027).await.unwrap().id;
    schedule::save(
        &t.pool,
        s2027,
        vec![playoff(19, oregon, 24, 21), playoff(20, michigan, 10, 31)],
        None,
    )
    .await
    .unwrap();

    // 2028: the schedule says the final was won, but the bracket names
    // another winner. The bracket settles it.
    let s2028 = seasons::create(&t.pool, dynasty, 2028).await.unwrap().id;
    schedule::save(&t.pool, s2028, vec![playoff(20, michigan, 35, 31)], None)
        .await
        .unwrap();
    champion(&t.pool, s2028, michigan).await;

    let d = career_dashboard::get(&t.pool, dynasty)
        .await
        .unwrap()
        .unwrap();
    let titles: Vec<(i64, bool)> = d
        .seasons
        .iter()
        .map(|s| (s.year, s.national_title))
        .collect();
    assert_eq!(titles, [(2026, true), (2027, false), (2028, false)]);
    assert_eq!(d.by_role[0].national_titles, 1);
    assert_eq!(d.by_school[0].national_titles, 1);
    assert_eq!(d.splits.playoff, record(4, 1));
    // No game has a rank entered, so the ranked records mean nothing yet.
    assert!(!d.splits.ranks_recorded);
}
