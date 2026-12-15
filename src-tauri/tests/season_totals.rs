//! Your team's season totals: saving them, and reading them from the season team tables.

mod common;

use dynastyiq_lib::database::{dynasties, imports, season_stats, seasons};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::recognized::parse_engine_output;
use dynastyiq_lib::models::*;
use serde_json::json;
use sqlx::SqlitePool;

/// A Maryland dynasty; returns its first season's id.
async fn maryland_season(pool: &SqlitePool) -> i64 {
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
    seasons::list_for_dynasty(pool, summary.dynasty.id)
        .await
        .unwrap()[0]
        .id
}

#[tokio::test]
async fn season_totals_are_empty_until_saved_and_replaced_when_saved_again() {
    let t = common::open().await;
    let season = maryland_season(&t.pool).await;

    let empty = season_stats::get(&t.pool, season).await.unwrap();
    assert_eq!(empty.team.unwrap().school_name, "Maryland");
    assert!(empty.stats.is_empty());

    let first = TeamSeasonStats {
        games: Some(11),
        points: Some(739),
        rush_yards: Some(3267),
        ..Default::default()
    };
    let saved = season_stats::save(&t.pool, season, first).await.unwrap();
    assert_eq!(saved.stats.points, Some(739));

    let second = TeamSeasonStats {
        games: Some(12),
        sacks: Some(42),
        ..Default::default()
    };
    let saved = season_stats::save(&t.pool, season, second.clone())
        .await
        .unwrap();
    assert_eq!(saved.stats, second);
    assert_eq!(
        season_stats::get(&t.pool, season).await.unwrap().stats,
        second
    );
}

#[tokio::test]
async fn bad_totals_save_nothing() {
    let t = common::open().await;
    let season = maryland_season(&t.pool).await;
    let bad = TeamSeasonStats {
        points: Some(100),
        fumbles_lost: Some(-1),
        ..Default::default()
    };
    match season_stats::save(&t.pool, season, bad).await.unwrap_err() {
        AppError::Validation { field, .. } => assert_eq!(field, "fumblesLost"),
        other => panic!("{other:?}"),
    }
    assert!(
        season_stats::get(&t.pool, season)
            .await
            .unwrap()
            .stats
            .is_empty()
    );
}

/// The engine's reading of the sample national tables: Maryland's rows as
/// hand-checked in `python/tests/fixtures/expected/sample-02.json`, among other teams.
fn sample_tables_output() -> serde_json::Value {
    let expected: serde_json::Value = serde_json::from_str(include_str!(
        "../../python/tests/fixtures/expected/sample-02.json"
    ))
    .unwrap();
    let rows = &expected["team_rows"];
    let smu = json!({"name": "SMU", "rank": 5, "games": 10, "points": 484});
    let table = |file: &str, screen_type: &str, row: &serde_json::Value| {
        json!({
            "file": file, "sha256": "a".repeat(64), "screen_type": screen_type,
            "data": {"scope": "NATIONAL", "teams": [smu.clone(), row.clone()]},
            "issues": [], "confidence": {"teams": []}
        })
    };
    json!({
        "schema_version": 5,
        "screens": [
            table("offense-1.png", "team_offense", &rows["team_offense"][0]),
            table("offense-2.png", "team_offense", &rows["team_offense"][1]),
            table("defense.png", "team_defense", &rows["team_defense"]),
            table("turnovers.png", "team_turnovers", &rows["team_turnovers"]),
            {"file": "schedule.png", "sha256": "b".repeat(64), "screen_type": "schedule", "data": {}}
        ],
        "box_score": null,
        "schedule": null,
        "checks": []
    })
}

#[tokio::test]
async fn your_row_of_the_national_tables_fills_the_season_totals() {
    let t = common::open().await;
    let season = maryland_season(&t.pool).await;

    let read = imports::recognized_season_totals(
        &t.pool,
        season,
        parse_engine_output(sample_tables_output()).unwrap(),
    )
    .await
    .unwrap();

    assert_eq!(
        serde_json::Value::Object(read.stats.clone()),
        json!({
            "games": 11, "points": 739, "totalYards": 6234, "passYards": 2967, "passTds": 39,
            "rushYards": 3267, "rushTds": 55, "firstDowns": 268, "pointsAllowed": 140,
            "yardsAllowed": 2557, "passYardsAllowed": 1658, "rushYardsAllowed": 899, "sacks": 42,
            "interceptionsThrown": 5, "fumblesLost": 0, "interceptions": 10, "fumblesRecovered": 6
        })
    );
    assert!(read.issues.is_empty(), "{:?}", read.issues);
    assert!(read.screens[..4].iter().all(|s| s.problem.is_none()));
    assert_eq!(
        read.screens[4].problem.as_deref(),
        Some("This is the season schedule. Read it on the Schedule page.")
    );

    // What was read saves as it is.
    let stats: TeamSeasonStats =
        serde_json::from_value(serde_json::Value::Object(read.stats)).unwrap();
    let saved = season_stats::save(&t.pool, season, stats).await.unwrap();
    assert_eq!(saved.stats.rush_tds, Some(55));
}
