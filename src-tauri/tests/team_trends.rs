//! Team trends: season-by-season values from season totals or the coach's games.

mod common;

use dynastyiq_lib::database::{
    career, dynasties, game_page, schedule, season_stats, seasons, team_trends, teams,
};
use dynastyiq_lib::models::team_trends::TrendSource;
use dynastyiq_lib::models::*;

fn row(week: i64, opponent: i64, ours: i64, theirs: i64) -> ScheduleRowInput {
    ScheduleRowInput {
        week,
        opponent_id: Some(opponent),
        location: Location::Away,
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
async fn each_season_comes_from_its_totals_or_its_games() {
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
    let first = seasons::list_for_dynasty(&t.pool, dynasty).await.unwrap()[0].id;
    let byu = teams::find_by_name(&t.pool, dynasty, "BYU")
        .await
        .unwrap()
        .unwrap()
        .id;
    let oregon = teams::find_by_name(&t.pool, dynasty, "Oregon")
        .await
        .unwrap()
        .unwrap()
        .id;
    let saved = schedule::save(
        &t.pool,
        first,
        vec![row(1, byu, 31, 10), row(2, oregon, 17, 24)],
        None,
    )
    .await
    .unwrap();
    let week1 = saved.weeks[1].game.as_ref().unwrap().id;
    let mut ours = TeamGameStats {
        total_offense: Some(400),
        turnovers: Some(0),
        ..Default::default()
    };
    ours.passing_yards = Some(250);
    let theirs = TeamGameStats {
        total_offense: Some(280),
        turnovers: Some(2),
        ..Default::default()
    };
    game_page::save_box_scores(&t.pool, week1, ours, theirs)
        .await
        .unwrap();

    let second = career::advance_season(&t.pool, dynasty).await.unwrap().id;
    season_stats::save(
        &t.pool,
        second,
        TeamSeasonStats {
            games: Some(10),
            points: Some(300),
            points_allowed: Some(200),
            ..Default::default()
        },
    )
    .await
    .unwrap();

    let trends = team_trends::get(&t.pool, dynasty).await.unwrap();
    assert_eq!(trends.seasons.len(), 2);
    let [a, b] = [&trends.seasons[0], &trends.seasons[1]];
    assert_eq!((a.year, a.season_id), (2026, first));
    assert_eq!(a.team.as_ref().unwrap().school_name, "Maryland");
    assert_eq!((a.wins, a.losses), (1, 1));
    // Away games: the scores are still from the coach's side.
    assert_eq!(a.points.value, Some(24.0));
    assert_eq!(a.points_allowed.value, Some(17.0));
    assert_eq!(a.points.source, Some(TrendSource::Games));
    assert_eq!((a.yards.value, a.yards.games), (Some(400.0), 1));
    assert_eq!(a.yards_allowed.value, Some(280.0));
    assert_eq!(a.pass_yards.value, Some(250.0));
    assert_eq!(a.rush_yards.value, None);
    assert_eq!(a.turnover_margin.value, Some(2.0));

    assert_eq!(b.year, 2027);
    assert_eq!((b.wins, b.losses), (0, 0));
    assert_eq!(b.points.value, Some(30.0));
    assert_eq!(b.points.source, Some(TrendSource::SeasonTotals));
    assert_eq!(b.points_allowed.value, Some(20.0));
    assert_eq!(b.yards.value, None);
}

#[tokio::test]
async fn a_missing_dynasty_is_not_found() {
    let t = common::open().await;
    assert!(team_trends::get(&t.pool, 999).await.is_err());
}
