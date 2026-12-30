//! Other teams' rosters for scouting, kept apart from the coach's roster.

mod common;

use dynastyiq_lib::database::{dynasties, roster, scouting, seasons, teams};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::recognized::{ENGINE_SCHEMA_VERSION, parse_engine_output};
use dynastyiq_lib::models::scouting::{ScoutedPlayer, ScoutedRosterInput, TeamRatings};
use dynastyiq_lib::models::*;
use serde_json::{Value, json};
use sqlx::SqlitePool;

/// A Virginia Tech dynasty; returns (dynasty, first season).
async fn start(pool: &SqlitePool, name: &str) -> (i64, i64) {
    let summary = dynasties::start(
        pool,
        StartDynastyInput {
            name: name.into(),
            game_title: None,
            start_year: 2026,
            coach: CoachInput {
                first_name: "Arthur".into(),
                last_name: "King".into(),
                archetype: None,
                notes: None,
            },
            school_name: "Virginia Tech".into(),
            role: CoachRole::HeadCoach,
            custom_team: None,
        },
    )
    .await
    .unwrap();
    let season = seasons::list_for_dynasty(pool, summary.dynasty.id)
        .await
        .unwrap()[0]
        .id;
    (summary.dynasty.id, season)
}

async fn team(pool: &SqlitePool, dynasty: i64, name: &str) -> Team {
    teams::find_by_name(pool, dynasty, name)
        .await
        .unwrap()
        .unwrap()
}

fn player(name: &str, position: &str, overall: i64) -> ScoutedPlayer {
    ScoutedPlayer {
        name: name.into(),
        class_year: Some(ClassYear::Jr),
        redshirted: true,
        position: Some(position.into()),
        overall: Some(overall),
        ..Default::default()
    }
}

fn row(name: &str, year: &str, position: &str, overall: i64) -> Value {
    json!({"name": name, "redshirting": false, "year": year, "redshirted": false, "position": position,
           "overall": overall, "nil": null, "dev_trait": null})
}

fn screen(team: &str, players: Vec<Value>) -> Value {
    json!({
        "file": format!("{team}.png"), "sha256": null, "screen_type": "roster", "error": null,
        "data": {"team": team, "team_ratings": {"overall": 99, "offense": 98, "defense": 97}, "players": players},
        "issues": [], "confidence": {"team_ratings": {"overall": 1.0, "offense": 1.0, "defense": 1.0}},
        "summary": {"values": 9, "fairly_sure": 0, "unclear": 0}
    })
}

#[tokio::test]
async fn another_teams_roster_is_read_saved_and_replaced() {
    let t = common::open().await;
    let (dynasty, season) = start(&t.pool, "Hokies").await;
    let maryland = team(&t.pool, dynasty, "Maryland").await;

    let output = json!({
        "schema_version": ENGINE_SCHEMA_VERSION,
        "screens": [
            screen("MARYLAND", vec![row("G.Godleveske", "SR", "HB", 99), row("S.Turbin", "JR", "WR", 99)]),
            screen("VIRGINIA TECH", vec![row("G.Leamon", "SR", "WR", 86)]),
        ],
        "box_score": null, "schedule": null, "checks": []
    });
    let read = scouting::recognized(&t.pool, season, parse_engine_output(output).unwrap())
        .await
        .unwrap();
    assert_eq!(read.rosters.len(), 1);
    assert_eq!(read.rosters[0].team.as_ref().unwrap().id, maryland.id);
    assert_eq!(read.rosters[0].ratings.defense, Some(97));
    assert_eq!(read.rosters[0].players.len(), 2);
    // The coach's own roster goes to the Roster page.
    assert!(
        read.screens[1]
            .problem
            .as_deref()
            .unwrap()
            .contains("Roster page")
    );

    let input = ScoutedRosterInput {
        ratings: read.rosters[0].ratings,
        players: read.rosters[0]
            .players
            .iter()
            .map(|r| r.player.clone())
            .collect(),
    };
    let saved = scouting::save(&t.pool, season, maryland.id, input)
        .await
        .unwrap();
    assert_eq!(saved.players.len(), 2);
    assert_eq!(saved.players[0].name, "G.Godleveske");
    assert_eq!(saved.ratings.overall, Some(99));

    // Saving again replaces the list, best overall first.
    let saved = scouting::save(
        &t.pool,
        season,
        maryland.id,
        ScoutedRosterInput {
            ratings: TeamRatings {
                overall: Some(95),
                ..Default::default()
            },
            players: vec![player("T.Hutton", "RT", 97), player("A.Lopez", "QB", 98)],
        },
    )
    .await
    .unwrap();
    let names: Vec<&str> = saved.players.iter().map(|p| p.name.as_str()).collect();
    assert_eq!(names, ["A.Lopez", "T.Hutton"]);
    assert_eq!(saved.ratings.offense, None);

    let list = scouting::list(&t.pool, season).await.unwrap();
    assert_eq!(list.len(), 1);
    assert_eq!((list[0].team.id, list[0].players), (maryland.id, 2));

    // Kept apart: the coach's roster and the dynasty's players are untouched.
    assert!(
        roster::get(&t.pool, season)
            .await
            .unwrap()
            .players
            .is_empty()
    );
    assert_eq!(common::count(&t.pool, "player").await, 0);

    scouting::delete(&t.pool, season, maryland.id)
        .await
        .unwrap();
    assert!(scouting::list(&t.pool, season).await.unwrap().is_empty());
    let gone = scouting::get(&t.pool, season, maryland.id).await.unwrap();
    assert!(gone.players.is_empty() && gone.ratings.is_empty());
}

#[tokio::test]
async fn the_coachs_team_the_fcs_opponent_and_other_dynasties_are_refused() {
    let t = common::open().await;
    let (dynasty, season) = start(&t.pool, "Hokies").await;
    let (other_dynasty, _) = start(&t.pool, "Second").await;
    let input = || ScoutedRosterInput {
        ratings: TeamRatings::default(),
        players: vec![player("A.Lopez", "QB", 97)],
    };
    let refused = |error: AppError, text: &str| {
        assert!(
            matches!(&error, AppError::Validation { field, message } if field == "teamId" && message.contains(text)),
            "{error:?}"
        );
    };

    let own = team(&t.pool, dynasty, "Virginia Tech").await;
    refused(
        scouting::save(&t.pool, season, own.id, input())
            .await
            .unwrap_err(),
        "Roster page",
    );
    let fcs = team(&t.pool, dynasty, "FCS").await;
    refused(
        scouting::save(&t.pool, season, fcs.id, input())
            .await
            .unwrap_err(),
        "FCS",
    );
    let elsewhere = team(&t.pool, other_dynasty, "Maryland").await;
    refused(
        scouting::save(&t.pool, season, elsewhere.id, input())
            .await
            .unwrap_err(),
        "different dynasty",
    );

    // A bad row names itself, and nothing is saved.
    let maryland = team(&t.pool, dynasty, "Maryland").await;
    let error = scouting::save(
        &t.pool,
        season,
        maryland.id,
        ScoutedRosterInput {
            ratings: TeamRatings::default(),
            players: vec![player("A.Lopez", "QB", 97), player("B.Hahn", "FS", 120)],
        },
    )
    .await
    .unwrap_err();
    assert!(matches!(&error, AppError::Validation { field, .. } if field == "players.1.overall"));
    assert_eq!(common::count(&t.pool, "scouted_player").await, 0);
}
