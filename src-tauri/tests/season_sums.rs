//! Recorded games may not add up to more than the saved season totals, and the
//! season stats page gets what the games add up to.

mod common;

use dynastyiq_lib::database::{
    dynasties, game_page, roster, schedule, season_players, season_stats, seasons, teams,
};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::season_players::{SeasonPlayerLine, SeasonPlayerLines};
use dynastyiq_lib::models::*;
use serde_json::json;
use sqlx::SqlitePool;

/// A Maryland dynasty with two home games; returns the season and the games.
async fn two_games(pool: &SqlitePool) -> (i64, [i64; 2]) {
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
            custom_team: None,
        },
    )
    .await
    .unwrap();
    let dynasty = summary.dynasty.id;
    let season = seasons::list_for_dynasty(pool, dynasty).await.unwrap()[0].id;
    let team = |name: &'static str| async move {
        teams::find_by_name(pool, dynasty, name)
            .await
            .unwrap()
            .unwrap()
            .id
    };
    let row = |week: i64, opponent_id: i64| ScheduleRowInput {
        week,
        opponent_id: Some(opponent_id),
        location: Location::Home,
        phase: None,
        name: None,
        team_rank: None,
        opponent_rank: None,
        team_score: None,
        opponent_score: None,
        simulated: false,
    };
    let saved = schedule::save(
        pool,
        season,
        vec![row(1, team("BYU").await), row(2, team("Iowa").await)],
        None,
    )
    .await
    .unwrap();
    let games: Vec<i64> = saved
        .weeks
        .iter()
        .filter_map(|w| w.game.as_ref().map(|g| g.id))
        .collect();
    (season, [games[0], games[1]])
}

fn rejected(e: AppError) -> (String, String) {
    match e {
        AppError::Validation { field, message } => (field, message),
        other => panic!("{other:?}"),
    }
}

fn passing(yards: i64) -> TeamGameStats {
    TeamGameStats {
        passing_yards: Some(yards),
        ..Default::default()
    }
}

#[tokio::test]
async fn box_scores_may_not_add_up_to_more_than_the_season_totals() {
    let t = common::open().await;
    let (season, [first, second]) = two_games(&t.pool).await;
    let none = TeamGameStats::default;

    // Before any season totals are saved, games are only added up.
    game_page::save_box_scores(&t.pool, first, passing(200), none())
        .await
        .unwrap();
    let totals = season_stats::get(&t.pool, season).await.unwrap();
    assert!(totals.stats.is_empty());
    assert_eq!(totals.team_game_totals.pass_yards, Some(200));
    assert_eq!(totals.team_game_totals.sacks, None);

    season_stats::save(
        &t.pool,
        season,
        TeamSeasonStats {
            pass_yards: Some(300),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    let (field, message) = rejected(
        game_page::save_box_scores(&t.pool, second, passing(150), none())
            .await
            .unwrap_err(),
    );
    assert_eq!(field, "team.passingYards");
    assert_eq!(
        message,
        "With this game, your recorded 2026 games add up to 350 passing yards, more than the 300 in \
         the saved season totals. Fix this game, or change the season totals on the Season stats page."
    );
    // Up to the season total is fine, and the season totals are left as they were.
    let page = game_page::save_box_scores(&t.pool, second, passing(100), none())
        .await
        .unwrap();
    assert_eq!(page.team_stats.unwrap().passing_yards, Some(100));
    let totals = season_stats::get(&t.pool, season).await.unwrap();
    assert_eq!(totals.stats.pass_yards, Some(300));
    assert_eq!(totals.team_game_totals.pass_yards, Some(300));

    // The season total can't go below the games, but other values can change.
    let (field, message) = rejected(
        season_stats::save(
            &t.pool,
            season,
            TeamSeasonStats {
                pass_yards: Some(250),
                ..Default::default()
            },
        )
        .await
        .unwrap_err(),
    );
    assert_eq!(field, "passYards");
    assert_eq!(
        message,
        "Your recorded games already add up to 300 passing yards, so the season total can't be less."
    );
    season_stats::save(
        &t.pool,
        season,
        TeamSeasonStats {
            pass_yards: Some(300),
            points: Some(70),
            ..Default::default()
        },
    )
    .await
    .unwrap();
}

#[tokio::test]
async fn scores_may_not_add_up_to_more_games_or_points_than_the_season() {
    let t = common::open().await;
    let (season, [first, second]) = two_games(&t.pool).await;
    let score = |ours: i64, theirs: i64| GameScoreInput {
        team_score: Some(ours),
        opponent_score: Some(theirs),
        ..Default::default()
    };
    season_stats::save(
        &t.pool,
        season,
        TeamSeasonStats {
            games: Some(1),
            points_allowed: Some(30),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    game_page::save_score(&t.pool, first, score(35, 10))
        .await
        .unwrap();
    // Saving the same game again is fine.
    game_page::save_score(&t.pool, first, score(35, 14))
        .await
        .unwrap();
    let (field, message) = rejected(
        game_page::save_score(&t.pool, second, score(21, 7))
            .await
            .unwrap_err(),
    );
    assert_eq!(field, "teamScore");
    assert!(
        message.contains("add up to 2 games played, more than the 1"),
        "{message}"
    );
}

#[tokio::test]
async fn player_lines_may_not_add_up_to_more_than_their_season_line() {
    let t = common::open().await;
    let (season, [first, second]) = two_games(&t.pool).await;
    let lopez = roster::add_new_player(
        &t.pool,
        season,
        PlayerInput {
            first_name: Some("Alex".into()),
            last_name: "Lopez".into(),
            position: None,
        },
        RosterEntryInput::default(),
    )
    .await
    .unwrap()
    .players[0]
        .player_id;
    let season_line = |yards: i64| SeasonPlayerLines {
        rushing: vec![SeasonPlayerLine {
            player_id: lopez,
            values: json!({"games": 12, "yards": yards, "long": 45})
                .as_object()
                .unwrap()
                .clone(),
        }],
        ..Default::default()
    };
    season_players::save(&t.pool, season, season_line(150))
        .await
        .unwrap();
    let rushing = |yards: i64, long: i64| PlayerLinesInput {
        rushing: vec![
            // An empty row first: errors still name the form's row.
            RushingLine::default(),
            RushingLine {
                player_id: lopez,
                carries: Some(10),
                yards: Some(yards),
                long: Some(long),
                ..Default::default()
            },
        ],
        ..Default::default()
    };
    game_page::save_player_lines(&t.pool, first, rushing(120, 30))
        .await
        .unwrap();
    let (field, message) = rejected(
        game_page::save_player_lines(&t.pool, second, rushing(80, 20))
            .await
            .unwrap_err(),
    );
    assert_eq!(field, "rushing.1.yards");
    assert!(
        message.contains("add up to 200 rushing yards, more than the 150"),
        "{message}"
    );
    let (field, _) = rejected(
        game_page::save_player_lines(&t.pool, second, rushing(30, 50))
            .await
            .unwrap_err(),
    );
    assert_eq!(field, "rushing.1.long");
    game_page::save_player_lines(&t.pool, second, rushing(30, 20))
        .await
        .unwrap();

    // The season line can't fall below the games now.
    let (field, message) = rejected(
        season_players::save(&t.pool, season, season_line(140))
            .await
            .unwrap_err(),
    );
    assert_eq!(field, "rushing.0.yards");
    assert_eq!(
        message,
        "Your recorded games already add up to 150 rushing yards, so the season total can't be less."
    );
}
