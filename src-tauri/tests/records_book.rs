//! The records book: single-game, season, career, and coach records from what is recorded.

mod common;

use dynastyiq_lib::database::{
    dynasties, game_moments, game_page, records_book, roster, schedule, season_players,
    season_stats, seasons, teams,
};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::records_book::{RecordCategory, RecordsBook};
use dynastyiq_lib::models::season_players::{SeasonPlayerLine, SeasonPlayerLines};
use dynastyiq_lib::models::*;
use serde_json::json;
use sqlx::SqlitePool;

/// A Maryland dynasty with three games: a 42–7 win over BYU, a 28–14 win over
/// No. 9 Iowa, and a 10–20 loss to Oregon.
async fn three_games(pool: &SqlitePool) -> (i64, i64, Vec<i64>) {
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
    for (week, name, rank, ours, theirs) in [
        (1, "BYU", None, 42, 7),
        (2, "Iowa", Some(9), 28, 14),
        (3, "Oregon", None, 10, 20),
    ] {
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
            opponent_rank: rank,
            team_score: Some(ours),
            opponent_score: Some(theirs),
            simulated: false,
        });
    }
    let saved = schedule::save(pool, season, rows, None).await.unwrap();
    let games = saved
        .weeks
        .iter()
        .filter_map(|w| w.game.as_ref().map(|g| g.id))
        .collect();
    (dynasty, season, games)
}

async fn add_player(pool: &SqlitePool, season: i64, last: &str, position: &str) -> i64 {
    let r = roster::add_new_player(
        pool,
        season,
        PlayerInput {
            first_name: Some("A".into()),
            last_name: last.into(),
            position: Some(position.into()),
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

fn record<'a>(book: &'a RecordsBook, section: &str, key: &str) -> &'a RecordCategory {
    book.sections
        .iter()
        .find(|s| s.key == section)
        .unwrap()
        .records
        .iter()
        .find(|r| r.key == key)
        .unwrap()
}

fn values(category: &RecordCategory) -> Vec<f64> {
    category.entries.iter().map(|e| e.value).collect()
}

#[tokio::test]
async fn team_and_coach_records_come_from_the_games() {
    let t = common::open().await;
    let (dynasty, season, games) = three_games(&t.pool).await;

    let book = records_book::get(&t.pool, dynasty, None)
        .await
        .unwrap()
        .unwrap();
    assert_eq!((book.seasons, book.games), (1, 3));
    assert_eq!(book.schools.len(), 1);
    assert_eq!(
        values(record(&book, "teamGame", "points")),
        [42.0, 28.0, 10.0]
    );
    let best = &record(&book, "teamGame", "points").entries[0];
    assert_eq!(best.game.as_ref().unwrap().opponent.school_name, "BYU");
    // Only wins have a margin of victory.
    assert_eq!(values(record(&book, "teamGame", "margin")), [35.0, 14.0]);
    // Fewest allowed: lowest first.
    assert_eq!(
        values(record(&book, "teamGame", "fewestPointsAllowed")),
        [7.0, 14.0, 20.0]
    );
    // No box scores: no yardage records.
    assert!(record(&book, "teamGame", "totalOffense").entries.is_empty());

    // Season values from the games' scores, with a note.
    let points = &record(&book, "teamSeason", "points").entries[0];
    assert_eq!(points.value, 80.0);
    assert_eq!(points.note.as_deref(), Some("From 3 games' box scores"));
    assert_eq!(values(record(&book, "teamSeason", "wins")), [2.0]);
    // A yardage total is left out until every game has it.
    game_page::save_box_scores(
        &t.pool,
        games[0],
        TeamGameStats {
            total_offense: Some(550),
            turnovers: Some(0),
            ..Default::default()
        },
        TeamGameStats {
            total_offense: Some(180),
            turnovers: Some(3),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    let book = records_book::get(&t.pool, dynasty, None)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(values(record(&book, "teamGame", "totalOffense")), [550.0]);
    assert_eq!(
        values(record(&book, "teamGame", "fewestYardsAllowed")),
        [180.0]
    );
    assert_eq!(values(record(&book, "teamGame", "takeaways")), [3.0]);
    assert!(record(&book, "teamSeason", "totalYards").entries.is_empty());

    // Saved season totals win, and per-game values use their game count.
    season_stats::save(
        &t.pool,
        season,
        TeamSeasonStats {
            games: Some(4),
            points: Some(120),
            total_yards: Some(1800),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    let book = records_book::get(&t.pool, dynasty, None)
        .await
        .unwrap()
        .unwrap();
    let points = &record(&book, "teamSeason", "points").entries[0];
    assert_eq!((points.value, points.note.as_deref()), (120.0, None));
    assert_eq!(values(record(&book, "teamSeason", "pointsPerGame")), [30.0]);
    assert_eq!(values(record(&book, "teamSeason", "totalYards")), [1800.0]);
    // Points allowed aren't saved, so they come from the three games.
    assert_eq!(
        values(record(&book, "teamSeason", "pointsAllowedPerGame")),
        [41.0 / 3.0]
    );

    // Coach: a two-game winning streak, and a win over No. 9.
    let streak = &record(&book, "coach", "winStreak").entries[0];
    assert_eq!(streak.value, 2.0);
    assert_eq!(streak.note.as_deref(), Some("2026 Week 1 to 2026 Week 2"));
    let ranked = &record(&book, "coach", "highestRankedWin").entries[0];
    assert_eq!(ranked.value, 9.0);
    assert_eq!(ranked.game.as_ref().unwrap().opponent.school_name, "Iowa");
    assert_eq!(values(record(&book, "coach", "rankedWinsInSeason")), [1.0]);

    // One program only, and never a school the coach hasn't coached.
    let maryland = book.schools[0].id;
    let program = records_book::get(&t.pool, dynasty, Some(maryland))
        .await
        .unwrap()
        .unwrap();
    assert_eq!(program.school.unwrap().school_name, "Maryland");
    let oregon = teams::find_by_name(&t.pool, dynasty, "Oregon")
        .await
        .unwrap()
        .unwrap()
        .id;
    assert!(matches!(
        records_book::get(&t.pool, dynasty, Some(oregon)).await,
        Err(AppError::NotFound(_))
    ));
}

#[tokio::test]
async fn player_records_use_season_totals_before_game_lines() {
    let t = common::open().await;
    let (dynasty, season, games) = three_games(&t.pool).await;
    let lopez = add_player(&t.pool, season, "Lopez", "QB").await;
    let key = add_player(&t.pool, season, "Key", "HB").await;

    for (game, yards) in [(games[0], 320), (games[1], 180)] {
        game_page::save_player_lines(
            &t.pool,
            game,
            PlayerLinesInput {
                passing: vec![PassingLine {
                    player_id: lopez,
                    yards: Some(yards),
                    tds: Some(3),
                    ..Default::default()
                }],
                rushing: vec![RushingLine {
                    player_id: key,
                    carries: Some(20),
                    yards: Some(0),
                    ..Default::default()
                }],
                receiving: vec![],
            },
        )
        .await
        .unwrap();
    }

    let book = records_book::get(&t.pool, dynasty, None)
        .await
        .unwrap()
        .unwrap();
    let game = record(&book, "playerGame", "passingYards");
    assert_eq!(values(game), [320.0, 180.0]);
    assert_eq!(game.entries[0].player.as_ref().unwrap().last_name, "Lopez");
    // A zero isn't a record.
    assert!(
        record(&book, "playerGame", "rushingYards")
            .entries
            .is_empty()
    );
    let season_line = &record(&book, "playerSeason", "passingYards").entries[0];
    assert_eq!(season_line.value, 500.0);
    assert_eq!(season_line.note.as_deref(), Some("From 2 game lines"));
    let career = &record(&book, "playerCareer", "passingTds").entries[0];
    assert_eq!(career.value, 6.0);
    assert_eq!(
        career.note.as_deref(),
        Some("1 season, partly from game lines")
    );

    season_players::save(
        &t.pool,
        season,
        SeasonPlayerLines {
            passing: vec![SeasonPlayerLine {
                player_id: lopez,
                values: json!({"games": 4, "yards": 1100})
                    .as_object()
                    .unwrap()
                    .clone(),
            }],
            defense: vec![SeasonPlayerLine {
                player_id: key,
                values: json!({"solo": 3, "assists": 2, "sacks": 1.5})
                    .as_object()
                    .unwrap()
                    .clone(),
            }],
            ..Default::default()
        },
    )
    .await
    .unwrap();
    let book = records_book::get(&t.pool, dynasty, None)
        .await
        .unwrap()
        .unwrap();
    let season_line = &record(&book, "playerSeason", "passingYards").entries[0];
    assert_eq!(
        (season_line.value, season_line.note.as_deref()),
        (1100.0, None)
    );
    // TDs weren't saved with the season totals: still from the game lines.
    assert_eq!(values(record(&book, "playerSeason", "passingTds")), [6.0]);
    assert_eq!(values(record(&book, "playerSeason", "tackles")), [5.0]);
    assert_eq!(values(record(&book, "playerSeason", "sacks")), [1.5]);
    assert_eq!(values(record(&book, "playerCareer", "sacks")), [1.5]);
}

#[tokio::test]
async fn a_game_reports_the_records_it_holds() {
    let t = common::open().await;
    let (_, _, games) = three_games(&t.pool).await;

    // 42-7 over BYU: most points, largest margin, fewest points allowed.
    let moments = game_moments::get(&t.pool, games[0]).await.unwrap();
    let keys: Vec<&str> = moments.iter().map(|m| m.key.as_str()).collect();
    assert_eq!(
        keys,
        [
            "programRecord:teamGame:points",
            "programRecord:teamGame:margin",
            "programRecord:teamGame:fewestPointsAllowed"
        ]
    );
    assert_eq!((moments[0].value, moments[0].previous), (42.0, Some(28.0)));
    assert!(!moments[0].tied);
    // The loss to Oregon holds nothing.
    assert!(
        game_moments::get(&t.pool, games[2])
            .await
            .unwrap()
            .is_empty()
    );
    assert!(matches!(
        game_moments::get(&t.pool, 9999).await,
        Err(AppError::NotFound(_))
    ));
}
