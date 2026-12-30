//! Situational splits and offensive identity, from the coach's saved games.

mod common;

use dynastyiq_lib::database::{dynasties, game_page, schedule, seasons, situations, teams};
use dynastyiq_lib::models::situations::{Moment, OffenseStyle, SplitKind, Standing};
use dynastyiq_lib::models::*;

fn row(week: i64, opponent: i64, location: Location, ours: i64, theirs: i64) -> ScheduleRowInput {
    ScheduleRowInput {
        week,
        opponent_id: Some(opponent),
        location,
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
async fn splits_read_scores_periods_and_box_scores_from_the_coachs_side() {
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
    let season = seasons::list_for_dynasty(&t.pool, dynasty).await.unwrap()[0].id;
    let find = async |name: &str| {
        teams::find_by_name(&t.pool, dynasty, name)
            .await
            .unwrap()
            .unwrap()
            .id
    };
    let byu = find("BYU").await;
    let oregon = find("Oregon").await;
    let saved = schedule::save(
        &t.pool,
        season,
        vec![
            row(1, byu, Location::Away, 24, 21),
            row(2, oregon, Location::Home, 10, 31),
        ],
        None,
    )
    .await
    .unwrap();
    let week1 = saved.weeks[1].game.as_ref().unwrap().id;
    // Away at BYU, trailing at half and winning, against a ranked BYU.
    game_page::save_score(
        &t.pool,
        week1,
        GameScoreInput {
            team_score: Some(24),
            opponent_score: Some(21),
            overtime_periods: 0,
            team_periods: vec![Some(0), Some(7), Some(10), Some(7)],
            opponent_periods: vec![Some(7), Some(7), Some(0), Some(7)],
            team_rank: None,
            opponent_rank: Some(12),
        },
    )
    .await
    .unwrap();
    let ours = TeamGameStats {
        total_offense: Some(400),
        total_plays: Some(80),
        rush_attempts: Some(50),
        rush_yards: Some(250),
        pass_attempts: Some(30),
        passing_yards: Some(150),
        third_down_conversions: Some(7),
        third_down_attempts: Some(14),
        turnovers: Some(0),
        ..Default::default()
    };
    let theirs = TeamGameStats {
        total_offense: Some(300),
        total_plays: Some(60),
        third_down_conversions: Some(3),
        third_down_attempts: Some(12),
        turnovers: Some(2),
        ..Default::default()
    };
    game_page::save_box_scores(&t.pool, week1, ours, theirs)
        .await
        .unwrap();

    let s = situations::get(&t.pool, season).await.unwrap();
    assert_eq!(s.team.as_ref().unwrap().school_name, "Maryland");
    assert_eq!(s.games, 2);
    assert!(s.ranks_recorded);
    let split = |kind| s.splits.iter().find(|l| l.kind == kind).unwrap();
    assert_eq!(split(SplitKind::Away).record, Record { wins: 1, losses: 0 });
    assert_eq!(split(SplitKind::Away).points, Some(24.0));
    assert_eq!(split(SplitKind::Away).yards_per_play, Some(5.0));
    assert_eq!(split(SplitKind::Away).turnover_margin, Some(2.0));
    assert_eq!(split(SplitKind::Home).record, Record { wins: 0, losses: 1 });
    assert_eq!(
        split(SplitKind::VsRanked).record,
        Record { wins: 1, losses: 0 }
    );
    assert_eq!(
        split(SplitKind::VsUnranked).record,
        Record { wins: 0, losses: 1 }
    );
    assert_eq!(
        split(SplitKind::Close).record,
        Record { wins: 1, losses: 0 }
    );
    assert_eq!(s.periods[2].points, Some(10.0));
    assert_eq!(s.periods[2].games, 1);
    let trailing = s
        .standings
        .iter()
        .find(|l| l.moment == Moment::Halftime && l.standing == Standing::Trailing)
        .unwrap();
    assert_eq!(trailing.record, Record { wins: 1, losses: 0 });
    assert_eq!(s.downs.third_down.rate(), Some(50.0));
    assert_eq!(s.downs.third_down_allowed.rate(), Some(25.0));

    let identity = situations::offensive_identity(&t.pool, dynasty)
        .await
        .unwrap();
    let first = &identity.seasons[0];
    assert_eq!(first.games, 1);
    assert_eq!(first.style, Some(OffenseStyle::RunFirst));
    assert_eq!(first.run_share, Some(62.5));
}

#[tokio::test]
async fn a_missing_season_or_dynasty_is_not_found() {
    let t = common::open().await;
    assert!(situations::get(&t.pool, 999).await.is_err());
    assert!(situations::offensive_identity(&t.pool, 999).await.is_err());
}
