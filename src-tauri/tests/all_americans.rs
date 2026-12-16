//! All-American lists: reading them from screenshots, saving, and the coach's own players.

mod common;

use dynastyiq_lib::database::{all_americans, dynasties, imports, seasons, teams};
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

async fn school(pool: &SqlitePool, dynasty: i64, name: &str) -> i64 {
    teams::find_by_name(pool, dynasty, name)
        .await
        .unwrap()
        .unwrap()
        .id
}

fn row(position: &str, name: &str, school_id: i64) -> AllAmericanRowInput {
    AllAmericanRowInput {
        position: position.into(),
        name: name.into(),
        school_id: Some(school_id),
        ..Default::default()
    }
}

#[tokio::test]
async fn screenshots_become_lists_with_schools_matched_and_your_players_marked() {
    let t = common::open().await;
    let (_, season) = start(&t.pool).await;
    let player = |position: &str, name: &str, school: &str, rank: Option<i64>| {
        json!({"position": position, "name": name, "school": school, "rank": rank, "year": "SR",
               "redshirted": true})
    };
    let output = json!({
        "schema_version": 9,
        "screens": [
            {"file": "aa-1.png", "sha256": null, "screen_type": "all_americans", "error": null,
             "data": {"scope": "NATIONAL", "team": "first", "faded_rows": 0, "players": [
                 player("QB", "Alex Lopez", "Maryland", Some(1)),
                 player("MIKE", "Sean Akbar", "Pt Pittsburgh", None),
                 player("TE", "Melvin Calmelat", "Kansas State", None)]},
             "issues": [], "confidence": {"players": [{}, {}, {}]},
             "summary": {"values": 15, "fairly_sure": 0, "unclear": 0}},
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
    // In the game's order: QB, TE, then MIKE.
    let names: Vec<_> = national.rows.iter().map(|r| r.row.name.as_str()).collect();
    assert_eq!(names, ["Alex Lopez", "Melvin Calmelat", "Sean Akbar"]);
    assert!(national.rows[0].own);
    assert!(!national.rows[1].own);
    // "Pt Pittsburgh": the Pitt logo was read into the name, and the school still matches.
    assert!(national.rows[2].row.school_id.is_some());

    let acc = &read.lists[1];
    assert_eq!(acc.scope.as_deref(), Some("ACC"));
    assert_eq!(acc.rows[1].row.school_id, None);
    assert_eq!(
        acc.rows[1].issues[0].message,
        "\"Nowhere Tech\" didn't match a school. Choose it."
    );
}

#[tokio::test]
async fn a_list_is_saved_whole_and_replaced() {
    let t = common::open().await;
    let (dynasty, season) = start(&t.pool).await;
    let maryland = school(&t.pool, dynasty, "Maryland").await;
    let lsu = school(&t.pool, dynasty, "LSU").await;

    let mut list = AllAmericanListInput {
        season_id: season,
        scope: "NATIONAL".into(),
        team: AllAmericanTeam::First,
        rows: vec![
            row("RT", "Tim Hutton", maryland),
            AllAmericanRowInput {
                rank: Some(1),
                class_year: Some(ClassYear::Fr),
                redshirted: true,
                ..row("QB", "Alex Lopez", maryland)
            },
            row("WR", "Bob Ferrell", lsu),
        ],
    };
    let saved = all_americans::save_list(&t.pool, list.clone())
        .await
        .unwrap();
    assert_eq!(saved.team.as_ref().map(|t| t.id), Some(maryland));
    assert_eq!(saved.lists.len(), 1);
    let rows = &saved.lists[0].rows;
    assert_eq!(saved.lists[0].scope, "National");
    // Shown in the game's position order.
    let names: Vec<_> = rows.iter().map(|r| r.name.as_str()).collect();
    assert_eq!(names, ["Alex Lopez", "Bob Ferrell", "Tim Hutton"]);
    assert!(rows[0].own && !rows[1].own && rows[2].own);
    assert_eq!(
        (rows[0].rank, rows[0].class_year, rows[0].redshirted),
        (Some(1), Some(ClassYear::Fr), true)
    );

    // Another list of the same season is kept apart.
    all_americans::save_list(
        &t.pool,
        AllAmericanListInput {
            scope: "ACC".into(),
            team: AllAmericanTeam::Freshman,
            rows: vec![row("QB", "Alex Lopez", maryland)],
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
async fn a_bad_row_saves_nothing_and_schools_stay_in_their_dynasty() {
    let t = common::open().await;
    let (dynasty, season) = start(&t.pool).await;
    let maryland = school(&t.pool, dynasty, "Maryland").await;
    let list = AllAmericanListInput {
        season_id: season,
        scope: "National".into(),
        team: AllAmericanTeam::Second,
        rows: vec![row("QB", "Alex Lopez", maryland), row("HB", "", maryland)],
    };
    let error = all_americans::save_list(&t.pool, list.clone())
        .await
        .unwrap_err();
    assert!(matches!(error, AppError::Validation { ref field, .. } if field == "rows.1.name"));
    assert_eq!(common::count(&t.pool, "all_american").await, 0);

    let sample = common::sample(&t.pool).await;
    let mut other = list;
    other.rows = vec![row("QB", "Alex Lopez", sample.oregon.id)];
    let error = all_americans::save_list(&t.pool, other).await.unwrap_err();
    assert!(matches!(error, AppError::Validation { ref field, .. } if field == "rows.0.schoolId"));
    assert_eq!(common::count(&t.pool, "all_american").await, 0);
}
