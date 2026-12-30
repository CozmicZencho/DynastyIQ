//! Your team's season totals and its players': saving them, and reading them
//! from the season team and player tables.

mod common;

use dynastyiq_lib::database::{
    dynasties, game_page, imports, roster, schedule, season_players, season_stats, seasons, teams,
};
use dynastyiq_lib::error::AppError;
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
        "schema_version": dynastyiq_lib::models::recognized::ENGINE_SCHEMA_VERSION,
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

async fn add_player(pool: &SqlitePool, season: i64, first: &str, last: &str) -> i64 {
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

fn line(player_id: i64, values: serde_json::Value) -> SeasonPlayerLine {
    SeasonPlayerLine {
        player_id,
        values: values.as_object().unwrap().clone(),
    }
}

#[tokio::test]
async fn player_season_totals_save_and_replace_what_was_there() {
    let t = common::open().await;
    let season = maryland_season(&t.pool).await;
    let lopez = add_player(&t.pool, season, "Alex", "Lopez").await;
    let key = add_player(&t.pool, season, "Darius", "Key").await;

    let empty = season_stats::get(&t.pool, season).await.unwrap();
    assert!(empty.players.passing.is_empty());
    assert_eq!(empty.roster.len(), 2);

    let saved = season_players::save(
        &t.pool,
        season,
        SeasonPlayerLines {
            passing: vec![line(
                lopez,
                json!({"games": 11, "completions": 145, "attempts": 193, "yards": 2822}),
            )],
            rushing: vec![line(
                lopez,
                json!({"games": 11, "carries": 45, "yards": 435, "long": 38}),
            )],
            // An empty line is dropped.
            receiving: vec![line(lopez, json!({"yards": null}))],
            defense: vec![line(key, json!({"games": 11, "solo": 44, "sacks": 0.5}))],
        },
    )
    .await
    .unwrap();
    let passing = &saved.players.passing[0];
    assert_eq!(passing.player_id, lopez);
    assert_eq!(passing.values["yards"], json!(2822));
    assert_eq!(passing.values["tds"], serde_json::Value::Null);
    assert_eq!(saved.players.defense[0].values["sacks"], json!(0.5));
    assert!(saved.players.receiving.is_empty());

    // Saving again replaces every category.
    let saved = season_players::save(
        &t.pool,
        season,
        SeasonPlayerLines {
            passing: vec![line(lopez, json!({"games": 12}))],
            ..Default::default()
        },
    )
    .await
    .unwrap();
    assert_eq!(saved.players.passing[0].values["games"], json!(12));
    assert!(saved.players.rushing.is_empty() && saved.players.defense.is_empty());
}

#[tokio::test]
async fn player_season_totals_need_roster_players_and_good_values() {
    let t = common::open().await;
    let season = maryland_season(&t.pool).await;
    let lopez = add_player(&t.pool, season, "Alex", "Lopez").await;
    let field = |e: AppError| match e {
        AppError::Validation { field, .. } => field,
        other => panic!("{other:?}"),
    };
    let save = |lines: SeasonPlayerLines| season_players::save(&t.pool, season, lines);

    let bad = SeasonPlayerLines {
        passing: vec![line(lopez, json!({"games": 11}))],
        rushing: vec![
            line(lopez, json!({"carries": 4})),
            line(lopez, json!({"carries": -1})),
        ],
        ..Default::default()
    };
    assert_eq!(field(save(bad).await.unwrap_err()), "rushing.1.carries");
    let twice = SeasonPlayerLines {
        rushing: vec![
            line(lopez, json!({"carries": 4})),
            line(lopez, json!({"carries": 1})),
        ],
        ..Default::default()
    };
    assert_eq!(field(save(twice).await.unwrap_err()), "rushing.1.playerId");
    let stranger = SeasonPlayerLines {
        defense: vec![line(9999, json!({"solo": 4}))],
        ..Default::default()
    };
    assert_eq!(
        field(save(stranger).await.unwrap_err()),
        "defense.0.playerId"
    );
    // Nothing was saved.
    assert!(
        season_stats::get(&t.pool, season)
            .await
            .unwrap()
            .players
            .passing
            .is_empty()
    );
}

#[tokio::test]
async fn recorded_game_lines_add_up_for_comparison() {
    let t = common::open().await;
    let season = maryland_season(&t.pool).await;
    let dynasty = seasons::get(&t.pool, season).await.unwrap().dynasty_id;
    let byu = teams::find_by_name(&t.pool, dynasty, "BYU")
        .await
        .unwrap()
        .unwrap()
        .id;
    let iowa = teams::find_by_name(&t.pool, dynasty, "Iowa")
        .await
        .unwrap()
        .unwrap()
        .id;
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
    let saved = schedule::save(&t.pool, season, vec![row(1, byu), row(2, iowa)], None)
        .await
        .unwrap();
    let games: Vec<i64> = saved
        .weeks
        .iter()
        .filter_map(|w| w.game.as_ref().map(|g| g.id))
        .collect();
    let lopez = add_player(&t.pool, season, "Alex", "Lopez").await;
    for (game, yards, long) in [(games[0], 120, 30), (games[1], 80, 41)] {
        game_page::save_player_lines(
            &t.pool,
            game,
            PlayerLinesInput {
                rushing: vec![RushingLine {
                    player_id: lopez,
                    carries: Some(10),
                    yards: Some(yards),
                    long: Some(long),
                    ..Default::default()
                }],
                ..Default::default()
            },
        )
        .await
        .unwrap();
    }

    let totals = season_stats::get(&t.pool, season)
        .await
        .unwrap()
        .game_totals;
    assert!(totals.passing.is_empty());
    let rushing = &totals.rushing[0];
    assert_eq!(rushing.player_id, lopez);
    assert_eq!(rushing.values["games"], json!(2));
    assert_eq!(rushing.values["carries"], json!(20));
    assert_eq!(rushing.values["yards"], json!(200));
    assert_eq!(rushing.values["long"], json!(41));
    assert_eq!(rushing.values["tds"], serde_json::Value::Null);
}

/// A season player table as the engine reads it: the hand-checked rows from
/// `python/tests/fixtures/expected/sample-02.json`.
fn player_table(file: &str, screen_type: &str, team: &str) -> serde_json::Value {
    let expected: serde_json::Value = serde_json::from_str(include_str!(
        "../../python/tests/fixtures/expected/sample-02.json"
    ))
    .unwrap();
    json!({
        "file": file, "sha256": "c".repeat(64), "screen_type": screen_type,
        "data": {"team": team, "players": expected["season_players"][screen_type]},
        "issues": [
            {"field": "A.Lopez.completion_pct", "kind": "review", "message": "COMP%: low recognition confidence (0.50) for '75%'"},
            {"field": "A.Lopez.yards", "kind": "review", "message": "YARDS: low recognition confidence (0.80) for '2,822'"}
        ],
        "confidence": {"players": []}
    })
}

#[tokio::test]
async fn your_players_season_tables_are_matched_to_the_roster() {
    let t = common::open().await;
    let season = maryland_season(&t.pool).await;
    let lopez = add_player(&t.pool, season, "Alex", "Lopez").await;
    let mcnabb = add_player(&t.pool, season, "Andy", "McNabb").await;

    let output = json!({
        "schema_version": dynastyiq_lib::models::recognized::ENGINE_SCHEMA_VERSION,
        "screens": [
            player_table("passing.png", "season_passing", "MARYLAND"),
            player_table("smu.png", "season_passing", "SMU"),
            player_table("defense.png", "season_defense", "MARYLAND"),
        ],
        "box_score": null, "schedule": null, "checks": []
    });
    let read =
        imports::recognized_season_totals(&t.pool, season, parse_engine_output(output).unwrap())
            .await
            .unwrap();

    assert!(read.stats.is_empty());
    let passing = &read.players.passing;
    assert_eq!(passing.len(), 3);
    assert_eq!(passing[0].player, NameMatch::Roster { player_id: lopez });
    assert_eq!(passing[1].player, NameMatch::Roster { player_id: mcnabb });
    assert_eq!(passing[2].player, NameMatch::None);
    // Calculated values are left out, and so is how clearly they were read.
    assert_eq!(
        serde_json::Value::Object(passing[0].values.clone()),
        json!({"games": 11, "completions": 145, "attempts": 193, "yards": 2822, "tds": 36, "interceptions": 4})
    );
    assert_eq!(passing[0].issues.len(), 1);
    assert_eq!(passing[0].issues[0].field.as_deref(), Some("yards"));
    assert_eq!(read.players.defense.len(), 12);
    assert_eq!(read.players.defense[0].values["sacks"], json!(0.5));
    assert!(read.screens[0].problem.is_none() && read.screens[2].problem.is_none());
    assert_eq!(
        read.screens[1].problem.as_deref(),
        Some("Shows SMU's players. Only Maryland's player statistics are recorded.")
    );

    // Lines matched to the roster save as read.
    let lines = SeasonPlayerLines {
        passing: passing
            .iter()
            .filter_map(|l| match l.player {
                NameMatch::Roster { player_id } => Some(SeasonPlayerLine {
                    player_id,
                    values: l.values.clone(),
                }),
                _ => None,
            })
            .collect(),
        ..Default::default()
    };
    let saved = season_players::save(&t.pool, season, lines).await.unwrap();
    assert_eq!(saved.players.passing.len(), 2);
}
