//! Player profiles: quarterback, running back, and receiver radars from the
//! players' season totals and game lines.

mod common;

use dynastyiq_lib::database::{
    dynasties, game_page, player_profiles, roster, schedule, season_players, seasons, teams,
};
use dynastyiq_lib::models::player_profiles::PlayerProfile;
use dynastyiq_lib::models::season_players::{SeasonPlayerLine, SeasonPlayerLines};
use dynastyiq_lib::models::*;
use serde_json::json;
use sqlx::SqlitePool;

/// A Maryland dynasty with home games against BYU (week 1) and Iowa (week 2).
async fn two_games(pool: &SqlitePool) -> (i64, Vec<i64>) {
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
    let mut rows = Vec::new();
    for (week, name) in [(1, "BYU"), (2, "Iowa")] {
        let opponent = teams::find_by_name(pool, dynasty, name)
            .await
            .unwrap()
            .unwrap()
            .id;
        rows.push(ScheduleRowInput {
            week,
            opponent_id: Some(opponent),
            location: Location::Home,
            phase: None,
            name: None,
            team_rank: None,
            opponent_rank: None,
            team_score: Some(28),
            opponent_score: Some(14),
            simulated: false,
        });
    }
    let saved = schedule::save(pool, season, rows, None).await.unwrap();
    let games = saved
        .weeks
        .iter()
        .filter_map(|w| w.game.as_ref().map(|g| g.id))
        .collect();
    (season, games)
}

async fn add_player(pool: &SqlitePool, season: i64, last: &str, position: &str) -> i64 {
    let r = roster::add_new_player(
        pool,
        season,
        PlayerInput {
            first_name: Some("A".into()),
            last_name: last.into(),
            position: None,
        },
        RosterEntryInput {
            position: Some(position.into()),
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

fn find(profile: &PlayerProfile, key: &str) -> Option<f64> {
    profile
        .measures
        .iter()
        .find(|m| m.measure.key == key)
        .unwrap()
        .measure
        .value
}

#[tokio::test]
async fn profiles_come_from_game_lines_and_season_totals() {
    let t = common::open().await;
    let (season, games) = two_games(&t.pool).await;
    let lopez = add_player(&t.pool, season, "Lopez", "QB").await;
    let key = add_player(&t.pool, season, "Key", "HB").await;
    let felton = add_player(&t.pool, season, "Felton", "WR").await;

    // Nothing recorded: no one is listed.
    let empty = player_profiles::get(&t.pool, season).await.unwrap();
    assert_eq!(empty.team.unwrap().school_name, "Maryland");
    assert!(empty.quarterbacks.is_empty() && empty.running_backs.is_empty());

    for (game, yards) in [(games[0], 300), (games[1], 100)] {
        game_page::save_player_lines(
            &t.pool,
            game,
            PlayerLinesInput {
                passing: vec![PassingLine {
                    player_id: lopez,
                    completions: Some(15),
                    attempts: Some(25),
                    yards: Some(yards),
                    tds: Some(2),
                    interceptions: Some(0),
                    ..Default::default()
                }],
                rushing: vec![
                    RushingLine {
                        player_id: key,
                        carries: Some(20),
                        yards: Some(100),
                        fumbles: Some(1),
                        ..Default::default()
                    },
                    RushingLine {
                        player_id: lopez,
                        carries: Some(3),
                        yards: Some(12),
                        ..Default::default()
                    },
                ],
                receiving: vec![ReceivingLine {
                    player_id: felton,
                    receptions: Some(5),
                    yards: Some(80),
                    drops: Some(1),
                    ..Default::default()
                }],
            },
        )
        .await
        .unwrap();
    }

    let profiles = player_profiles::get(&t.pool, season).await.unwrap();
    let qb = &profiles.quarterbacks[0];
    assert_eq!(
        (qb.player_id, qb.volume, qb.position.as_deref()),
        (lopez, 50, Some("QB"))
    );
    assert_eq!(find(qb, "yardsPerAttempt"), Some(8.0));
    assert_eq!(find(qb, "completion"), Some(60.0));
    assert_eq!(find(qb, "tdRate"), Some(8.0));
    // The running backs: most carries first.
    let backs: Vec<i64> = profiles.running_backs.iter().map(|p| p.player_id).collect();
    assert_eq!(backs, [key, lopez]);
    assert_eq!(find(&profiles.running_backs[0], "ballSecurity"), Some(5.0));
    let wr = &profiles.receivers[0];
    assert_eq!(find(wr, "production"), Some(80.0));
    assert_eq!(wr.measures[4].measure.games, 2);

    // Saved season totals win where they have the values.
    season_players::save(
        &t.pool,
        season,
        SeasonPlayerLines {
            rushing: vec![SeasonPlayerLine {
                player_id: key,
                values: json!({"games": 12, "carries": 200, "yards": 1300})
                    .as_object()
                    .unwrap()
                    .clone(),
            }],
            ..Default::default()
        },
    )
    .await
    .unwrap();
    let profiles = player_profiles::get(&t.pool, season).await.unwrap();
    let rb = &profiles.running_backs[0];
    assert_eq!(rb.volume, 200);
    assert_eq!(find(rb, "yardsPerCarry"), Some(6.5));
    assert!(rb.measures[0].from_season_totals);
    // Season totals have no fumbles: ball security still comes from the games.
    assert_eq!(find(rb, "ballSecurity"), Some(5.0));
    assert!(!rb.measures[4].from_season_totals);
}
