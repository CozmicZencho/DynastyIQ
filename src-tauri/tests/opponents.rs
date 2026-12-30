//! Opponent pages: series records, streaks, meetings, rivalries, and scouting.

mod common;

use dynastyiq_lib::database::{
    career, dynasties, game_page, opponents, schedule, scouting, seasons, teams,
};
use dynastyiq_lib::models::scouting::{ScoutedPlayer, ScoutedRosterInput, TeamRatings};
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

fn game_in(schedule: &Schedule, week: i64) -> i64 {
    schedule
        .weeks
        .iter()
        .find(|w| w.week == week)
        .and_then(|w| w.game.as_ref())
        .unwrap()
        .id
}

fn record(wins: i64, losses: i64) -> Record {
    Record { wins, losses }
}

#[tokio::test]
async fn series_rivalries_and_scouting_follow_the_coach_between_schools() {
    let t = common::open().await;
    let summary = dynasties::start(
        &t.pool,
        StartDynastyInput {
            name: "Blue".into(),
            game_title: None,
            start_year: 2026,
            coach: CoachInput {
                first_name: "Cam".into(),
                last_name: "Cosmic".into(),
                archetype: None,
                notes: None,
            },
            school_name: "Michigan".into(),
            role: CoachRole::HeadCoach,
            custom_team: None,
        },
    )
    .await
    .unwrap();
    let dynasty = summary.dynasty.id;
    let coach = summary.coach.unwrap().id;
    let michigan = team(&t.pool, dynasty, "Michigan").await;
    let ohio_state = team(&t.pool, dynasty, "Ohio State").await;
    let alabama = team(&t.pool, dynasty, "Alabama").await;
    let auburn = team(&t.pool, dynasty, "Auburn").await;

    // 2026 at Michigan: lost The Game.
    let s2026 = season(&t.pool, dynasty, 0).await;
    schedule::save(
        &t.pool,
        s2026,
        vec![row(13, ohio_state, Some(20), Some(27))],
        None,
    )
    .await
    .unwrap();

    // 2027 at Michigan: won it, with a box score; lost a bowl to Alabama.
    career::advance_season(&t.pool, dynasty).await.unwrap();
    let s2027 = season(&t.pool, dynasty, 1).await;
    let saved = schedule::save(
        &t.pool,
        s2027,
        vec![
            ScheduleRowInput {
                location: Location::Away,
                ..row(13, ohio_state, Some(30), Some(10))
            },
            ScheduleRowInput {
                location: Location::Neutral,
                phase: Some(GamePhase::Bowl),
                name: Some("Rose Bowl".into()),
                ..row(17, alabama, Some(14), Some(21))
            },
        ],
        None,
    )
    .await
    .unwrap();
    game_page::save_box_scores(
        &t.pool,
        game_in(&saved, 13),
        TeamGameStats {
            total_offense: Some(420),
            turnovers: Some(1),
            ..Default::default()
        },
        TeamGameStats {
            total_offense: Some(250),
            turnovers: Some(3),
            ..Default::default()
        },
    )
    .await
    .unwrap();

    // 2028 at Alabama: won the Iron Bowl, then beat Ohio State in a bowl;
    // Ohio State is on the 2029 schedule.
    career::new_job(
        &t.pool,
        coach,
        NewJobInput {
            hired_in_season_id: s2027,
            team_id: alabama,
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
            row(13, auburn, Some(35), Some(14)),
            ScheduleRowInput {
                location: Location::Neutral,
                phase: Some(GamePhase::Bowl),
                ..row(17, ohio_state, Some(24), Some(23))
            },
        ],
        None,
    )
    .await
    .unwrap();
    career::advance_season(&t.pool, dynasty).await.unwrap();
    let s2029 = season(&t.pool, dynasty, 3).await;
    schedule::save(&t.pool, s2029, vec![row(2, ohio_state, None, None)], None)
        .await
        .unwrap();

    // Ohio State's roster read on the Scouting page in 2028.
    scouting::save(
        &t.pool,
        s2028,
        ohio_state,
        ScoutedRosterInput {
            ratings: TeamRatings {
                overall: Some(91),
                offense: Some(93),
                defense: Some(88),
            },
            players: vec![
                ScoutedPlayer {
                    name: "J.Smith".into(),
                    position: Some("WR".into()),
                    overall: Some(95),
                    ..Default::default()
                },
                ScoutedPlayer {
                    name: "C.Henry".into(),
                    position: Some("LB".into()),
                    overall: Some(97),
                    ..Default::default()
                },
            ],
        },
    )
    .await
    .unwrap();

    let list = opponents::list(&t.pool, dynasty).await.unwrap().unwrap();
    let first = &list.opponents[0];
    assert_eq!(first.opponent.id, ohio_state);
    assert_eq!(first.series.record, record(2, 1));
    assert_eq!(first.meetings, 4);
    assert_eq!(first.series.streak, Some(opponents_streak(Outcome::Win, 2)));
    assert_eq!(first.series.last_meeting.as_ref().unwrap().year, 2028);
    assert_eq!(first.series.next_meeting.as_ref().unwrap().year, 2029);
    assert_eq!(first.rivalries, ["The Game"]);
    let names: Vec<String> = list
        .opponents
        .iter()
        .map(|o| o.opponent.school_name.clone())
        .collect();
    assert_eq!(names, ["Ohio State", "Alabama", "Auburn"]);

    // Alabama's rivalries first (the current job), even unplayed; Michigan's only once played.
    let rivalries: Vec<(&str, &str, bool, Record)> = list
        .rivalries
        .iter()
        .map(|r| {
            (
                r.name.as_str(),
                r.opponent_name.as_str(),
                r.current,
                r.series.record,
            )
        })
        .collect();
    assert_eq!(
        rivalries,
        [
            ("Iron Bowl", "Auburn", true, record(1, 0)),
            ("Third Saturday in October", "Tennessee", true, record(0, 0)),
            ("The Game", "Ohio State", false, record(1, 1)),
        ]
    );
    // The bowl against Ohio State, coached at Alabama, isn't part of The Game.
    assert_eq!(list.rivalries[2].team.id, michigan);

    let report = opponents::report(&t.pool, dynasty, ohio_state)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(report.meetings.len(), 4);
    let schools: Vec<(i64, Record)> = report
        .by_school
        .iter()
        .map(|s| (s.team.id, s.record))
        .collect();
    assert_eq!(schools, [(michigan, record(1, 1)), (alabama, record(1, 0))]);
    assert_eq!(report.rivalries.len(), 1);
    assert_eq!(report.averages.games, 1);
    assert_eq!(report.averages.yards_for, Some(420.0));
    assert_eq!(report.averages.turnover_margin, Some(2.0));
    assert_eq!(report.series.biggest_win.as_ref().unwrap().year, 2027);
    let scouting = report.scouting.unwrap();
    assert_eq!((scouting.year, scouting.roster_size), (2028, 2));
    assert_eq!(scouting.ratings.overall, Some(91));
    assert_eq!(scouting.players[0].name, "C.Henry");

    // A team never played has an empty report; another dynasty's team is refused.
    let alabama_report = opponents::report(&t.pool, dynasty, alabama)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(alabama_report.series.record, record(0, 1));
    assert!(alabama_report.scouting.is_none());
    let other = dynasties::start(
        &t.pool,
        StartDynastyInput {
            name: "Other".into(),
            game_title: None,
            start_year: 2026,
            coach: CoachInput {
                first_name: "A".into(),
                last_name: "B".into(),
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
    assert!(
        opponents::report(&t.pool, other.dynasty.id, ohio_state)
            .await
            .is_err()
    );
}

fn opponents_streak(outcome: Outcome, games: i64) -> dynastyiq_lib::models::opponents::Streak {
    dynastyiq_lib::models::opponents::Streak { outcome, games }
}
