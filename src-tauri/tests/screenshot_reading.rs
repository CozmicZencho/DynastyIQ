//! Values read from screenshots, turned to a game's page, and the fingerprints
//! kept to spot a screenshot read twice.

mod common;

use dynastyiq_lib::database::{dynasties, game_page, imports, roster, schedule, seasons, teams};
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
            custom_team: None,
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
        None,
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
        "schema_version": dynastyiq_lib::models::recognized::ENGINE_SCHEMA_VERSION,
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

async fn add_player(pool: &SqlitePool, game: i64, first: &str, last: &str) -> i64 {
    let season = game_page::get(pool, game).await.unwrap().season.id;
    let r = roster::add_new_player(
        pool,
        season,
        PlayerInput {
            first_name: Some(first.into()),
            last_name: last.into(),
            position: None,
        },
        RosterEntryInput {
            jersey_number: None,
            class_year: None,
            redshirting: false,
            redshirted: false,
            position: None,
            overall: None,
            ..Default::default()
        },
    )
    .await
    .unwrap();
    r.players
        .iter()
        .find(|p| p.last_name == last)
        .unwrap()
        .player_id
}

fn player_screen(file: &str, team: &str, name: &str) -> serde_json::Value {
    json!({
        "file": file, "sha256": null, "screen_type": "passing",
        "data": { "team": team, "players": [{ "name": name, "rating": 182.5, "yards": 301, "tds": 3 }] },
        "issues": []
    })
}

#[tokio::test]
async fn your_players_are_matched_and_the_opponents_are_left_out() {
    let t = common::open().await;
    let (game, _, _) = away_game(&t.pool, "Terps").await;
    let qb = add_player(&t.pool, game, "Rob", "Phenix").await;

    let output = json!({
        "schema_version": dynastyiq_lib::models::recognized::ENGINE_SCHEMA_VERSION,
        "screens": [
            player_screen("ours.png", "MARYLAND", "R.Phenix"),
            player_screen("theirs.png", "BYU", "J.Retzlaff"),
        ],
        "box_score": null,
        "checks": []
    });
    let read = imports::recognized_for_game(&t.pool, game, parse_engine_output(output).unwrap())
        .await
        .unwrap();
    assert_eq!(read.players.passing.len(), 1);
    let line = &read.players.passing[0];
    assert_eq!(
        line.player,
        player_names::NameMatch::Roster { player_id: qb }
    );
    assert_eq!(line.values["yards"], json!(301));
    assert_eq!(read.screens[0].problem, None);
    assert_eq!(
        read.screens[1].problem.as_deref(),
        Some("Shows BYU's players. Only your team's player statistics are recorded.")
    );
}

/// The engine's reading of the sample schedule screenshots, as hand-checked in
/// `python/tests/fixtures/expected/sample-02.json`.
fn sample_schedule_output() -> serde_json::Value {
    let expected: serde_json::Value = serde_json::from_str(include_str!(
        "../../python/tests/fixtures/expected/sample-02.json"
    ))
    .unwrap();
    json!({
        "schema_version": dynastyiq_lib::models::recognized::ENGINE_SCHEMA_VERSION,
        "screens": [
            {"file": "schedule-1.png", "sha256": "a".repeat(64), "screen_type": "schedule", "data": {}},
            {"file": "schedule-2.png", "sha256": "b".repeat(64), "screen_type": "schedule", "data": {}},
            {"file": "box.png", "sha256": "c".repeat(64), "screen_type": "box_score", "data": {}}
        ],
        "box_score": null,
        "schedule": {"data": expected["schedule"], "issues": [], "confidence": {"weeks": []}},
        "checks": []
    })
}

#[tokio::test]
async fn schedule_screenshots_fill_the_grid_from_your_side() {
    let t = common::open().await;
    let pool = t.pool.clone();
    let (_, maryland, _) = away_game(&pool, "Schedule").await;
    let dynasty = teams::get(&pool, maryland).await.unwrap().dynasty_id;
    let season = seasons::list_for_dynasty(&pool, dynasty).await.unwrap()[0].id;
    let id = |name: &'static str| {
        let pool = pool.clone();
        async move {
            teams::find_by_name(&pool, dynasty, name)
                .await
                .unwrap()
                .unwrap()
                .id
        }
    };

    let output = parse_engine_output(sample_schedule_output()).unwrap();
    let read = imports::recognized_for_season(&pool, season, output)
        .await
        .unwrap();

    assert_eq!(read.team_note, None);
    assert!(read.issues.is_empty(), "{:?}", read.issues);
    assert_eq!(read.screens[0].problem, None);
    assert_eq!(
        read.screens[2].problem.as_deref(),
        Some("A game screen. Read it on that game's page.")
    );
    assert_eq!(
        read.weeks.iter().map(|w| w.week).collect::<Vec<_>>(),
        (0..=16).collect::<Vec<_>>()
    );
    let week = |n: i64| read.weeks.iter().find(|w| w.week == n).unwrap();
    assert!(week(0).bye && week(9).bye && week(16).bye);
    assert_eq!(week(1).opponent_id, Some(id("Florida").await));
    assert_eq!(week(1).location, Some(Location::Home));
    assert_eq!(
        (week(1).team_score, week(1).opponent_score),
        (Some(49), Some(10))
    );
    assert_eq!(week(8).opponent_id, Some(id("NC State").await));
    assert_eq!(week(8).location, Some(Location::Away));
    assert_eq!(week(14).opponent_id, Some(id("Miami").await));
    assert_eq!((week(14).team_score, week(14).opponent_score), (None, None));
    assert!(read.weeks.iter().all(|w| w.issues.is_empty()));
}

#[tokio::test]
async fn another_teams_schedule_is_pointed_out() {
    let t = common::open().await;
    let pool = t.pool.clone();
    let (_, maryland, _) = away_game(&pool, "Schedule").await;
    let dynasty = teams::get(&pool, maryland).await.unwrap().dynasty_id;
    let season = seasons::list_for_dynasty(&pool, dynasty).await.unwrap()[0].id;
    let mut output = sample_schedule_output();
    output["schedule"]["data"]["team"] = json!("PENN STATE");

    let read = imports::recognized_for_season(&pool, season, parse_engine_output(output).unwrap())
        .await
        .unwrap();

    assert_eq!(
        read.team_note.as_deref(),
        Some(
            "These screenshots show Penn State's schedule, not Maryland's. Check that you picked the right season."
        )
    );
}
