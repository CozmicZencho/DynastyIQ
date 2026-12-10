//! Values read from screenshots, turned to a game's page, and the fingerprints
//! kept to spot a screenshot read twice.

mod common;

use dynastyiq_lib::database::{dynasties, imports, schedule, seasons, teams};
use dynastyiq_lib::models::recognized::parse_engine_output;
use dynastyiq_lib::models::*;
use serde_json::json;
use sqlx::SqlitePool;

/// A Maryland dynasty (named `name`) with an away game at BYU in week 1.
/// Returns the game id and both team ids.
async fn away_game(pool: &SqlitePool, name: &str) -> (i64, i64, i64) {
    let summary = dynasties::start(
        pool,
        StartDynastyInput {
            name: name.into(),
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
    (saved.weeks[1].game.as_ref().unwrap().id, maryland, byu)
}

fn hash(c: char) -> String {
    c.to_string().repeat(64)
}

/// The engine's answer for one box score screenshot and one unknown screen.
fn engine_output(left: &str, right: &str) -> serde_json::Value {
    json!({
        "schema_version": 2,
        "screens": [
            { "file": "box.png", "sha256": hash('a'), "screen_type": "box_score", "data": {}, "issues": [] },
            { "file": "menu.png", "sha256": hash('b'), "screen_type": "unknown",
              "error": "not a recognized post-game statistics screen", "data": {}, "issues": [] }
        ],
        "box_score": {
            "screen_type": "box_score",
            "data": {
                "teams": [
                    { "name": left, "short_name": null, "rank": null, "quarters": [7, 7, 14, 28], "final": 56 },
                    { "name": right, "short_name": null, "rank": null, "quarters": [7, 3, 10, 0], "final": 20 }
                ],
                "stats": { "first_downs": [28, 8] }
            },
            "issues": []
        },
        "checks": []
    })
}

fn box_score_import(c: char) -> ScreenshotImportInput {
    ScreenshotImportInput {
        image_hash: hash(c),
        screen_type: ScreenType::BoxScore,
        team_shown: None,
    }
}

#[tokio::test]
async fn team_names_put_the_values_on_the_right_side() {
    let t = common::open().await;
    let (game, maryland, byu) = away_game(&t.pool, "Terps").await;

    let output = parse_engine_output(engine_output("MARYLAND", "BYU")).unwrap();
    let read = imports::recognized_for_game(&t.pool, game, output)
        .await
        .unwrap();
    let box_score = read.box_score.unwrap();
    assert_eq!(read.side_note, None);
    assert_eq!(
        (box_score.team_score, box_score.opponent_score),
        (Some(56), Some(20))
    );
    assert_eq!(box_score.team.team_id, maryland);
    assert_eq!(box_score.team.first_downs, Some(28));
    assert_eq!(box_score.opponent.team_id, byu);
    assert_eq!(read.screens[0].screen_type, Some(ScreenType::BoxScore));
    assert_eq!(read.screens[1].screen_type, None);
    assert!(read.screens[1].problem.is_some());

    // Names the dynasty doesn't know: the left column is taken as the away team (Maryland here).
    let output = parse_engine_output(engine_output("TERPS", "COUGARS?")).unwrap();
    let read = imports::recognized_for_game(&t.pool, game, output)
        .await
        .unwrap();
    assert!(read.side_note.is_some());
    assert_eq!(read.box_score.unwrap().team.first_downs, Some(28));

    // Once "TERPS" is a team name, it decides, even against home and away.
    teams::add_alias(&t.pool, maryland, "TERPS").await.unwrap();
    let output = parse_engine_output(engine_output("BYU?", "TERPS")).unwrap();
    let read = imports::recognized_for_game(&t.pool, game, output)
        .await
        .unwrap();
    assert_eq!(read.side_note, None);
    assert_eq!(read.box_score.unwrap().team.first_downs, Some(8));
}

#[tokio::test]
async fn a_screenshot_read_before_is_pointed_out_within_its_dynasty_only() {
    let t = common::open().await;
    let (game, _, _) = away_game(&t.pool, "Terps").await;
    let (other_dynasty_game, _, _) = away_game(&t.pool, "Second Terps").await;

    imports::record_all(&t.pool, game, vec![box_score_import('a')])
        .await
        .unwrap();
    // Recording again, or in another dynasty, is fine.
    imports::record_all(&t.pool, game, vec![box_score_import('a')])
        .await
        .unwrap();
    imports::record_all(&t.pool, other_dynasty_game, vec![box_score_import('a')])
        .await
        .unwrap();
    assert_eq!(common::count(&t.pool, "screenshot_import").await, 2);

    let output = parse_engine_output(engine_output("MARYLAND", "BYU")).unwrap();
    let read = imports::recognized_for_game(&t.pool, game, output)
        .await
        .unwrap();
    assert!(read.screens[0].read_before);
    assert!(read.screens[0].earlier_game_ids.is_empty());
    assert!(!read.screens[1].read_before);

    let output = parse_engine_output(engine_output("MARYLAND", "BYU")).unwrap();
    let read = imports::recognized_for_game(&t.pool, other_dynasty_game, output)
        .await
        .unwrap();
    assert!(read.screens[0].read_before);
    assert!(
        read.screens[0].earlier_game_ids.is_empty(),
        "never another dynasty's game"
    );
}

#[tokio::test]
async fn bad_fingerprints_save_nothing() {
    let t = common::open().await;
    let (game, _, _) = away_game(&t.pool, "Terps").await;
    let mut bad = box_score_import('c');
    bad.image_hash = "xyz".into();
    let error = imports::record_all(&t.pool, game, vec![box_score_import('a'), bad])
        .await
        .unwrap_err();
    assert_eq!(error.to_string(), "The image fingerprint is not valid.");
    assert_eq!(common::count(&t.pool, "screenshot_import").await, 0);
}
