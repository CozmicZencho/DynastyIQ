//! National leaders: the coach's players' national ranks, saved per season.

mod common;

use dynastyiq_lib::database::{
    dynasties, imports, national_ranks, roster, season_players, season_stats, seasons,
};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::national_ranks::{NationalRank, NationalStat};
use dynastyiq_lib::models::player_names::NameMatch;
use dynastyiq_lib::models::recognized::parse_engine_output;
use dynastyiq_lib::models::season_players::{SeasonPlayerLine, SeasonPlayerLines};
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

async fn add_player(pool: &SqlitePool, season: i64, last: &str) -> i64 {
    add_player_at(pool, season, "Alex", last, None).await
}

async fn add_player_at(
    pool: &SqlitePool,
    season: i64,
    first: &str,
    last: &str,
    position: Option<&str>,
) -> i64 {
    let r = roster::add_new_player(
        pool,
        season,
        PlayerInput {
            first_name: Some(first.into()),
            last_name: last.into(),
            position: None,
        },
        RosterEntryInput {
            position: position.map(Into::into),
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

fn rank(player_id: i64, stat: NationalStat, rank: i64) -> NationalRank {
    NationalRank {
        player_id,
        stat,
        rank,
    }
}

#[tokio::test]
async fn ranks_are_empty_until_saved_and_replaced_when_saved_again() {
    let t = common::open().await;
    let season = maryland_season(&t.pool).await;
    let empty = national_ranks::get(&t.pool, season).await.unwrap();
    assert_eq!(empty.team.unwrap().school_name, "Maryland");
    assert!(empty.ranks.is_empty());

    let lopez = add_player(&t.pool, season, "Lopez").await;
    let akbar = add_player(&t.pool, season, "Akbar").await;
    let saved = national_ranks::save(
        &t.pool,
        season,
        vec![
            rank(akbar, NationalStat::Sacks, 4),
            rank(lopez, NationalStat::RushingYards, 12),
            rank(lopez, NationalStat::PassingYards, 2),
        ],
    )
    .await
    .unwrap();
    // Sorted by statistic, then rank.
    assert_eq!(
        saved.ranks,
        [
            rank(lopez, NationalStat::PassingYards, 2),
            rank(lopez, NationalStat::RushingYards, 12),
            rank(akbar, NationalStat::Sacks, 4),
        ]
    );

    let again = national_ranks::save(&t.pool, season, vec![rank(akbar, NationalStat::Tackles, 1)])
        .await
        .unwrap();
    assert_eq!(again.ranks, [rank(akbar, NationalStat::Tackles, 1)]);
    assert_eq!(
        national_ranks::get(&t.pool, season).await.unwrap().ranks,
        again.ranks
    );
}

#[tokio::test]
async fn bad_ranks_save_nothing() {
    let t = common::open().await;
    let season = maryland_season(&t.pool).await;
    let lopez = add_player(&t.pool, season, "Lopez").await;
    national_ranks::save(
        &t.pool,
        season,
        vec![rank(lopez, NationalStat::Receptions, 9)],
    )
    .await
    .unwrap();

    let field = |err: AppError| match err {
        AppError::Validation { field, .. } => field,
        other => panic!("{other:?}"),
    };
    let err = national_ranks::save(
        &t.pool,
        season,
        vec![
            rank(lopez, NationalStat::Receptions, 3),
            rank(lopez, NationalStat::Sacks, 0),
        ],
    )
    .await
    .unwrap_err();
    assert_eq!(field(err), "ranks.1.rank");

    // A player from another dynasty, or not on this roster.
    let other_season = maryland_season(&t.pool).await;
    let stranger = add_player(&t.pool, other_season, "Stranger").await;
    let err = national_ranks::save(
        &t.pool,
        season,
        vec![rank(stranger, NationalStat::Sacks, 5)],
    )
    .await
    .unwrap_err();
    assert_eq!(field(err), "ranks.0.playerId");

    assert_eq!(
        national_ranks::get(&t.pool, season).await.unwrap().ranks,
        [rank(lopez, NationalStat::Receptions, 9)]
    );
}

/// The engine's reading of the sample national tables (`sample-11` in the
/// engine's fixtures): the hand-checked names, positions and sorted values.
fn national_tables_output() -> serde_json::Value {
    let expected: serde_json::Value = serde_json::from_str(include_str!(
        "../../python/tests/fixtures/expected/sample-11.json"
    ))
    .unwrap();
    let screens: Vec<serde_json::Value> = ["season_passing", "season_defense"]
        .iter()
        .map(|screen_type| {
            let table = &expected["tables"][screen_type];
            let sort = table["sort"].as_str().unwrap();
            let names = table["names"].as_array().unwrap();
            let players: Vec<serde_json::Value> = names
                .iter()
                .enumerate()
                .map(|(i, name)| {
                    json!({"name": name, "position": table["positions"][i],
                           sort: table["sorted_values"][i]})
                })
                .collect();
            json!({
                "file": format!("{screen_type}.png"), "sha256": null, "screen_type": screen_type,
                "error": null, "data": {"team": "NATIONAL", "sort": sort, "players": players},
                "issues": [], "confidence": {"players": []},
                "summary": {"values": 24, "fairly_sure": 0, "unclear": 0}
            })
        })
        .collect();
    json!({"schema_version": dynastyiq_lib::models::recognized::ENGINE_SCHEMA_VERSION, "screens": screens, "box_score": null, "checks": []})
}

#[tokio::test]
async fn national_tables_give_ranks_for_your_players_only() {
    let t = common::open().await;
    let season = maryland_season(&t.pool).await;
    let lopez = add_player_at(&t.pool, season, "Alex", "Lopez", Some("QB")).await;
    // Same name as the No. 2 tackler, but a linebacker on this roster; D.Key is a free safety.
    let key = add_player_at(&t.pool, season, "Darius", "Key", Some("MIKE")).await;
    let akbar = add_player_at(&t.pool, season, "Sean", "Akbar", None).await;
    season_players::save(
        &t.pool,
        season,
        SeasonPlayerLines {
            passing: vec![SeasonPlayerLine {
                player_id: lopez,
                values: json!({"games": 16, "yards": 4901})
                    .as_object()
                    .unwrap()
                    .clone(),
            }],
            ..Default::default()
        },
    )
    .await
    .unwrap();

    let output = parse_engine_output(national_tables_output()).unwrap();
    let read = imports::recognized_national_ranks(&t.pool, season, output)
        .await
        .unwrap();
    assert_eq!(
        read.stats,
        [NationalStat::PassingYards, NationalStat::Tackles]
    );
    let found: Vec<_> = read
        .ranks
        .iter()
        .map(|r| (r.stat, r.rank, r.player.clone(), r.issues.len()))
        .collect();
    assert_eq!(
        found,
        [
            (
                NationalStat::PassingYards,
                4,
                NameMatch::Roster { player_id: lopez },
                0
            ),
            // Tied with D.Key at 126; no position or totals on the roster, so flagged.
            (
                NationalStat::Tackles,
                4,
                NameMatch::Roster { player_id: akbar },
                1
            ),
        ]
    );
    assert!(
        !read
            .ranks
            .iter()
            .any(|r| r.player == NameMatch::Roster { player_id: key })
    );

    // What was read saves like ranks typed by hand.
    let ranks = read
        .ranks
        .iter()
        .map(|r| match r.player {
            NameMatch::Roster { player_id } => rank(player_id, r.stat, r.rank),
            _ => unreachable!(),
        })
        .collect();
    let saved = national_ranks::save(&t.pool, season, ranks).await.unwrap();
    assert_eq!(saved.ranks.len(), 2);
}

#[tokio::test]
async fn the_season_stats_reader_turns_national_tables_away() {
    let t = common::open().await;
    let season = maryland_season(&t.pool).await;
    add_player_at(&t.pool, season, "Alex", "Lopez", Some("QB")).await;
    let output = parse_engine_output(national_tables_output()).unwrap();
    let read = imports::recognized_season_totals(&t.pool, season, output)
        .await
        .unwrap();
    assert!(read.players.passing.is_empty());
    assert!(
        read.screens[0]
            .problem
            .as_deref()
            .unwrap()
            .contains("National leaders tab")
    );
    // The season totals are untouched.
    assert!(
        season_stats::get(&t.pool, season)
            .await
            .unwrap()
            .players
            .passing
            .is_empty()
    );
}
