//! Reading the roster screen and saving what was read, after review.

mod common;

use dynastyiq_lib::database::{dynasties, imports, roster, seasons};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::player_names::NameMatch;
use dynastyiq_lib::models::recognized::parse_engine_output;
use dynastyiq_lib::models::*;
use serde_json::json;
use sqlx::SqlitePool;

async fn start(pool: &SqlitePool) -> i64 {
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
    seasons::list_for_dynasty(pool, summary.dynasty.id)
        .await
        .unwrap()[0]
        .id
}

fn row(
    name: &str,
    year: &str,
    redshirted: bool,
    position: &str,
    overall: i64,
    nil: i64,
    dev: &str,
) -> serde_json::Value {
    json!({"name": name, "redshirting": false, "year": year, "redshirted": redshirted, "position": position,
           "overall": overall, "nil": nil, "dev_trait": dev})
}

fn roster_output() -> serde_json::Value {
    json!({
        "schema_version": ENGINE_SCHEMA,
        "screens": [{
            "file": "roster-1.png", "sha256": null, "screen_type": "roster", "error": null,
            "data": {"team": "MARYLAND", "players": [
                row("M.Phenix", "SO", true, "QB", 81, 70, "star"),
                row("G.Leamon", "FR", false, "WR", 72, 10, "normal"),
            ]},
            "issues": [], "confidence": {"players": [{}, {}]},
            "summary": {"values": 12, "fairly_sure": 0, "unclear": 0}
        }],
        "box_score": null,
        "schedule": null,
        "checks": []
    })
}

const ENGINE_SCHEMA: u64 = dynastyiq_lib::models::recognized::ENGINE_SCHEMA_VERSION;

#[tokio::test]
async fn a_read_roster_is_matched_and_saved_after_review() {
    let t = common::open().await;
    let season = start(&t.pool).await;
    let before = roster::add_new_player(
        &t.pool,
        season,
        PlayerInput {
            first_name: Some("MJ".into()),
            last_name: "Phenix".into(),
            position: None,
        },
        RosterEntryInput {
            jersey_number: Some(7),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    let phenix = before.players[0].player_id;

    let read = imports::recognized_roster(
        &t.pool,
        season,
        parse_engine_output(roster_output()).unwrap(),
    )
    .await
    .unwrap();
    assert_eq!(read.players.len(), 2);
    assert_eq!(
        read.players[0].player,
        NameMatch::Roster { player_id: phenix }
    );
    assert_eq!(read.players[1].player, NameMatch::None);
    assert_eq!(read.players[1].first_name.as_deref(), Some("G"));

    let rows = |overall: i64| {
        vec![
            RosterImportRow {
                player_id: Some(phenix),
                player: None,
                // The screen doesn't show jersey numbers, so the page keeps the one on file.
                entry: RosterEntryInput {
                    jersey_number: Some(7),
                    ..read.players[0].entry.clone()
                },
            },
            RosterImportRow {
                player_id: None,
                player: Some(PlayerInput {
                    first_name: read.players[1].first_name.clone(),
                    last_name: read.players[1].last_name.clone(),
                    position: None,
                }),
                entry: RosterEntryInput {
                    overall: Some(overall),
                    ..read.players[1].entry.clone()
                },
            },
        ]
    };

    // A bad row saves nothing, and the error names it.
    let error = roster::save_import(&t.pool, season, rows(120))
        .await
        .unwrap_err();
    match error {
        AppError::Validation { field, message } => {
            assert_eq!(field, "rows.1.overall");
            assert!(message.starts_with("Leamon: "), "{message}");
        }
        other => panic!("{other:?}"),
    }
    assert_eq!(roster::get(&t.pool, season).await.unwrap().players.len(), 1);

    let saved = roster::save_import(&t.pool, season, rows(72))
        .await
        .unwrap();
    assert_eq!(saved.players.len(), 2);
    let phenix_entry = saved
        .players
        .iter()
        .find(|p| p.player_id == phenix)
        .unwrap();
    assert_eq!(
        (
            phenix_entry.jersey_number,
            phenix_entry.overall,
            phenix_entry.nil,
            phenix_entry.dev_trait
        ),
        (Some(7), Some(81), Some(70), Some(DevTrait::Star))
    );
    assert_eq!(phenix_entry.class_label().as_deref(), Some("SO (RS)"));
    let leamon = saved
        .players
        .iter()
        .find(|p| p.last_name == "Leamon")
        .unwrap();
    assert_eq!(
        (
            leamon.first_name.as_deref(),
            leamon.position.as_deref(),
            leamon.dev_trait
        ),
        (Some("G"), Some("WR"), Some(DevTrait::Normal))
    );
}

#[tokio::test]
async fn a_player_listed_twice_or_unchosen_is_an_error() {
    let t = common::open().await;
    let season = start(&t.pool).await;
    let error = roster::save_import(
        &t.pool,
        season,
        vec![RosterImportRow {
            player_id: None,
            player: None,
            entry: RosterEntryInput::default(),
        }],
    )
    .await
    .unwrap_err();
    assert!(matches!(error, AppError::Validation { ref field, .. } if field == "rows.0.playerId"));
}
