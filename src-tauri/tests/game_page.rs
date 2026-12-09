//! The game page: scores and both box scores, from the coach's team's side.

mod common;

use dynastyiq_lib::database::{dynasties, game_page, schedule, seasons, teams};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::*;
use sqlx::SqlitePool;

/// A Maryland dynasty with an away game at BYU in week 1. Returns the game id
/// and both team ids.
async fn away_game(pool: &SqlitePool) -> (i64, i64, i64) {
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
            role: CoachRole::HeadCoach,
        },
    )
    .await
    .unwrap();
    let dynasty = summary.dynasty.id;
    let season = seasons::list_for_dynasty(pool, dynasty).await.unwrap()[0].id;
    let find = |name: &'static str| async move {
        teams::find_by_name(pool, dynasty, name)
            .await
            .unwrap()
            .unwrap()
            .id
    };
    let (maryland, byu) = (find("Maryland").await, find("BYU").await);
    let saved = schedule::save(
        pool,
        season,
        vec![ScheduleRowInput {
            week: 1,
            opponent_id: Some(byu),
            location: Location::Away,
            phase: None,
            name: None,
            team_rank: None,
            opponent_rank: None,
            team_score: None,
            opponent_score: None,
            simulated: false,
        }],
    )
    .await
    .unwrap();
    let game = saved.weeks[1].game.as_ref().unwrap().id;
    (game, maryland, byu)
}

#[tokio::test]
async fn the_page_reads_from_the_coachs_side() {
    let t = common::open().await;
    let (game, maryland, byu) = away_game(&t.pool).await;

    let page = game_page::get(&t.pool, game).await.unwrap();
    assert_eq!(page.team.id, maryland);
    assert_eq!(page.game.opponent.id, byu);
    assert_eq!(page.game.location, Location::Away);
    assert_eq!(page.week_label, "Week 1");
    assert_eq!(page.status, GameStatus::Scheduled);
    assert!(page.team_stats.is_none() && page.team_periods.is_empty());
}

#[tokio::test]
async fn scores_are_saved_from_the_coachs_side_with_optional_quarters() {
    let t = common::open().await;
    let (game, maryland, byu) = away_game(&t.pool).await;

    let page = game_page::save_score(
        &t.pool,
        game,
        GameScoreInput {
            team_score: Some(31),
            opponent_score: Some(28),
            overtime_periods: 1,
            team_periods: vec![Some(7), Some(7), Some(7), Some(3), Some(7)],
            opponent_periods: vec![],
        },
    )
    .await
    .unwrap();
    assert_eq!(page.game.team_score, Some(31));
    assert_eq!(page.game.outcome, Some(Outcome::Win));
    assert_eq!(page.overtime_periods, 1);
    assert_eq!(page.team_periods.len(), 5);
    assert!(page.team_periods.iter().all(|p| p.team_id == maryland));
    assert!(page.opponent_periods.is_empty());
    // Stored the other way round: Maryland was the away team.
    let stored = dynastyiq_lib::database::games::get(&t.pool, game)
        .await
        .unwrap();
    assert_eq!(
        (stored.home_team_id, stored.home_score, stored.away_score),
        (byu, Some(28), Some(31))
    );

    // Quarters that don't add up name the right side.
    let error = game_page::save_score(
        &t.pool,
        game,
        GameScoreInput {
            team_score: Some(31),
            opponent_score: Some(28),
            overtime_periods: 0,
            team_periods: vec![Some(7), Some(7), Some(7), Some(7)],
            opponent_periods: vec![],
        },
    )
    .await
    .unwrap_err();
    assert!(matches!(error, AppError::Validation { .. }), "{error}");

    // Clearing both scores marks it unplayed.
    let page = game_page::save_score(&t.pool, game, GameScoreInput::default())
        .await
        .unwrap();
    assert_eq!(page.status, GameStatus::Scheduled);
    assert!(page.team_periods.is_empty());
}

#[tokio::test]
async fn box_scores_save_together_and_empty_ones_are_removed() {
    let t = common::open().await;
    let (game, maryland, byu) = away_game(&t.pool).await;

    let ours = TeamGameStats {
        first_downs: Some(22),
        rush_attempts: Some(27),
        rush_yards: Some(101),
        rush_tds: Some(1),
        time_of_possession_seconds: Some(702),
        ..Default::default()
    };
    let theirs = TeamGameStats {
        first_downs: Some(18),
        ..Default::default()
    };
    let page = game_page::save_box_scores(&t.pool, game, ours.clone(), theirs)
        .await
        .unwrap();
    let saved = page.team_stats.unwrap();
    assert_eq!((saved.team_id, saved.rush_yards), (maryland, Some(101)));
    assert_eq!(page.opponent_stats.unwrap().team_id, byu);
    assert!(page.game.has_stats);

    // An invalid opponent box score saves nothing, and its field says which side.
    let bad = TeamGameStats {
        completions: Some(20),
        pass_attempts: Some(10),
        ..Default::default()
    };
    let error = game_page::save_box_scores(&t.pool, game, TeamGameStats::default(), bad)
        .await
        .unwrap_err();
    let AppError::Validation { field, .. } = error else {
        panic!("{error}")
    };
    assert_eq!(field, "opponent.completions");
    assert!(
        game_page::get(&t.pool, game)
            .await
            .unwrap()
            .team_stats
            .is_some()
    );

    // Emptying the opponent's box score removes it.
    let page = game_page::save_box_scores(&t.pool, game, ours, TeamGameStats::default())
        .await
        .unwrap();
    assert!(page.team_stats.is_some());
    assert!(page.opponent_stats.is_none());
}
