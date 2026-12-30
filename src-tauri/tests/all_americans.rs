//! All-American lists: reading them from screenshots and saving them, with only the coach's players kept.

mod common;

use dynastyiq_lib::database::{all_americans, dynasties, imports, seasons};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::all_americans::{
    AllAmericanListInput, AllAmericanRowInput, AllAmericanTeam,
};
use dynastyiq_lib::models::recognized::parse_engine_output;
use dynastyiq_lib::models::*;
use serde_json::json;
use sqlx::SqlitePool;

/// A Maryland dynasty with every FBS team; returns (dynasty id, first season id).
async fn start(pool: &SqlitePool) -> (i64, i64) {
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
    (
        dynasty,
        seasons::list_for_dynasty(pool, dynasty).await.unwrap()[0].id,
    )
}

fn row(position: &str, name: &str) -> AllAmericanRowInput {
    AllAmericanRowInput {
        position: position.into(),
        name: name.into(),
        ..Default::default()
    }
}

#[tokio::test]
async fn screenshots_become_lists_of_your_players() {
    let t = common::open().await;
    let (_, season) = start(&t.pool).await;
    let player = |position: &str, name: &str, school: &str, rank: Option<i64>| {
        json!({"position": position, "name": name, "school": school, "rank": rank, "year": "SR",
               "redshirted": true})
    };
    let output = json!({
        "schema_version": dynastyiq_lib::models::recognized::ENGINE_SCHEMA_VERSION,
        "screens": [
            {"file": "aa-1.png", "sha256": null, "screen_type": "all_americans", "error": null,
             "data": {"scope": "NATIONAL", "team": "first", "faded_rows": 0, "players": [
                 player("QB", "Alex Lopez", "Maryland", Some(1)),
                 player("MIKE", "Sean Akbar", "Pt Pittsburgh", None),
                 player("TE", "Melvin Calmelat", "Kansas State", None),
                 player("RT", "Tim Hutton", "M Maryland", Some(1))]},
             "issues": [], "confidence": {"players": [{}, {}, {}, {}]},
             "summary": {"values": 20, "fairly_sure": 0, "unclear": 0}},
            {"file": "aa-2.png", "sha256": null, "screen_type": "all_americans", "error": null,
             "data": {"scope": "ACC", "team": "freshman", "faded_rows": 0, "players": [
                 player("QB", "Alex Lopez", "Maryland", Some(1)),
                 player("HB", "Nick Paige", "Nowhere Tech", Some(8))]},
             "issues": [], "confidence": {"players": [{}, {}]},
             "summary": {"values": 10, "fairly_sure": 0, "unclear": 0}}
        ],
        "box_score": null, "schedule": null, "checks": []
    });
    let read =
        imports::recognized_all_americans(&t.pool, season, parse_engine_output(output).unwrap())
            .await
            .unwrap();
    assert_eq!(read.lists.len(), 2);
    let national = &read.lists[0];
    assert_eq!(
        (national.scope.as_deref(), national.team),
        (Some("National"), Some(AllAmericanTeam::First))
    );
    // Pittsburgh ("Pt Pittsburgh", its logo read into the name) and Kansas State are left out;
    // "M Maryland" still matches without its first word.
    let names: Vec<_> = national.rows.iter().map(|r| r.row.name.as_str()).collect();
    assert_eq!(names, ["Alex Lopez", "Tim Hutton"]);
    assert!(national.issues[0].contains("2 players from other schools left out"));

    let acc = &read.lists[1];
    assert_eq!(acc.scope.as_deref(), Some("ACC"));
    assert!(acc.rows[1].school_unmatched);
    assert!(
        acc.rows[1].issues[0]
            .message
            .contains("\"Nowhere Tech\" didn't match a team")
    );
}

#[tokio::test]
async fn a_list_is_saved_whole_and_replaced() {
    let t = common::open().await;
    let (_, season) = start(&t.pool).await;

    let mut list = AllAmericanListInput {
        season_id: season,
        scope: "NATIONAL".into(),
        team: AllAmericanTeam::First,
        rows: vec![
            row("RT", "Tim Hutton"),
            AllAmericanRowInput {
                rank: Some(1),
                class_year: Some(ClassYear::Fr),
                redshirted: true,
                ..row("QB", "Alex Lopez")
            },
            row("WR", "Storm Turbin"),
        ],
    };
    let saved = all_americans::save_list(&t.pool, list.clone())
        .await
        .unwrap();
    assert_eq!(
        saved.team.as_ref().map(|t| t.school_name.as_str()),
        Some("Maryland")
    );
    assert_eq!(saved.lists.len(), 1);
    let rows = &saved.lists[0].rows;
    assert_eq!(saved.lists[0].scope, "National");
    // Shown in the game's position order.
    let names: Vec<_> = rows.iter().map(|r| r.name.as_str()).collect();
    assert_eq!(names, ["Alex Lopez", "Storm Turbin", "Tim Hutton"]);
    assert_eq!(
        (rows[0].rank, rows[0].class_year, rows[0].redshirted),
        (Some(1), Some(ClassYear::Fr), true)
    );
    // Each row is stored with the coach's team as its school.
    let schools: Vec<String> = sqlx::query_scalar(
        "SELECT DISTINCT t.school_name FROM all_american a JOIN team t ON t.id = a.school_id",
    )
    .fetch_all(&t.pool)
    .await
    .unwrap();
    assert_eq!(schools, ["Maryland"]);

    // Another list of the same season is kept apart.
    all_americans::save_list(
        &t.pool,
        AllAmericanListInput {
            scope: "ACC".into(),
            team: AllAmericanTeam::Freshman,
            rows: vec![row("QB", "Alex Lopez")],
            ..list.clone()
        },
    )
    .await
    .unwrap();

    // Saving the list again replaces it.
    list.rows.truncate(1);
    let saved = all_americans::save_list(&t.pool, list).await.unwrap();
    assert_eq!(saved.lists.len(), 2);
    assert_eq!(saved.lists[0].rows.len(), 1);
    assert_eq!(saved.lists[1].scope, "ACC");
    assert_eq!(common::count(&t.pool, "all_american").await, 2);

    let after = all_americans::delete_list(&t.pool, season, "ACC", AllAmericanTeam::Freshman)
        .await
        .unwrap();
    assert_eq!(after.lists.len(), 1);
}

#[tokio::test]
async fn a_bad_row_saves_nothing_and_a_season_without_a_team_has_no_lists() {
    let t = common::open().await;
    let (_, season) = start(&t.pool).await;
    let list = AllAmericanListInput {
        season_id: season,
        scope: "National".into(),
        team: AllAmericanTeam::Second,
        rows: vec![row("QB", "Alex Lopez"), row("HB", "")],
    };
    let error = all_americans::save_list(&t.pool, list.clone())
        .await
        .unwrap_err();
    assert!(matches!(error, AppError::Validation { ref field, .. } if field == "rows.1.name"));
    assert_eq!(common::count(&t.pool, "all_american").await, 0);

    // A dynasty whose coach has no job.
    let sample = common::sample(&t.pool).await;
    let error = all_americans::save_list(
        &t.pool,
        AllAmericanListInput {
            season_id: sample.seasons[0].id,
            rows: vec![row("QB", "Alex Lopez")],
            ..list
        },
    )
    .await
    .unwrap_err();
    assert!(matches!(error, AppError::Conflict(_)));
    assert_eq!(common::count(&t.pool, "all_american").await, 0);
}
