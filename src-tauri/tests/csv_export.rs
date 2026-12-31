//! CSV export: what each table holds, and the folder it is written to.

mod common;

use dynastyiq_lib::database::{csv_export, dynasties, game_page, roster, schedule, seasons, teams};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::csv_export::{CsvTable, ExportTable};
use dynastyiq_lib::models::season_players::{SeasonPlayerLine, SeasonPlayerLines};
use dynastyiq_lib::models::*;
use serde_json::json;
use sqlx::SqlitePool;

/// A Maryland dynasty with a home win over BYU (Week 1) and a loss at Oregon (Week 2).
async fn two_games(pool: &SqlitePool) -> (i64, i64, Vec<i64>) {
    let summary = dynasties::start(
        pool,
        StartDynastyInput {
            name: "Terps: Year 1".into(),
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
    for (week, name, location, ours, theirs) in [
        (1, "BYU", Location::Home, 42, 7),
        (2, "Oregon", Location::Away, 10, 20),
    ] {
        let opponent = teams::find_by_name(pool, dynasty, name)
            .await
            .unwrap()
            .unwrap()
            .id;
        rows.push(ScheduleRowInput {
            week,
            opponent_id: Some(opponent),
            location,
            phase: None,
            name: None,
            team_rank: None,
            opponent_rank: if name == "Oregon" { Some(4) } else { None },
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

fn table(built: &[(ExportTable, CsvTable)], which: ExportTable) -> &CsvTable {
    &built.iter().find(|(t, _)| *t == which).unwrap().1
}

/// The cell under `header` in each row, as written.
fn column(table: &CsvTable, header: &str) -> Vec<String> {
    let at = table.headers.iter().position(|h| h == header).unwrap();
    let csv = table.to_csv();
    csv.trim_start_matches('\u{feff}')
        .lines()
        .skip(1)
        .map(|line| line.split(',').nth(at).unwrap_or("").to_string())
        .collect()
}

#[tokio::test]
async fn games_box_scores_and_player_lines_read_from_the_coachs_side() {
    let t = common::open().await;
    let (dynasty, season, games) = two_games(&t.pool).await;
    let r = roster::add_new_player(
        &t.pool,
        season,
        PlayerInput {
            first_name: Some("Malik".into()),
            last_name: "Washington".into(),
            position: Some("QB".into()),
        },
        RosterEntryInput {
            position: Some("QB".into()),
            jersey_number: Some(6),
            overall: Some(84),
            dev_trait: Some(DevTrait::Star),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    let qb = r.players[0].player_id;
    game_page::save_box_scores(
        &t.pool,
        games[1],
        TeamGameStats {
            total_offense: Some(301),
            time_of_possession_seconds: Some(1865),
            punt_average: Some(41.5),
            ..Default::default()
        },
        TeamGameStats {
            total_offense: Some(455),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    game_page::save_player_lines(
        &t.pool,
        games[0],
        PlayerLinesInput {
            passing: vec![PassingLine {
                player_id: qb,
                yards: Some(310),
                tds: Some(4),
                ..Default::default()
            }],
            rushing: vec![],
            receiving: vec![],
        },
    )
    .await
    .unwrap();

    let built = csv_export::build(&t.pool, dynasty, None, &ExportTable::ALL)
        .await
        .unwrap();
    assert_eq!(built.len(), ExportTable::ALL.len());

    let games_table = table(&built, ExportTable::Games);
    assert_eq!(column(games_table, "Opponent"), ["BYU", "Oregon"]);
    assert_eq!(column(games_table, "Location"), ["Home", "Away"]);
    assert_eq!(column(games_table, "Points for"), ["42", "10"]);
    assert_eq!(column(games_table, "Result"), ["W", "L"]);
    assert_eq!(column(games_table, "Opponent rank"), ["", "4"]);

    // Both sides of the Oregon game, the coach's team first.
    let box_scores = table(&built, ExportTable::BoxScores);
    assert_eq!(column(box_scores, "Side"), ["School", "Opponent"]);
    assert_eq!(column(box_scores, "Team"), ["Maryland", "Oregon"]);
    assert_eq!(column(box_scores, "Total offense"), ["301", "455"]);
    assert_eq!(column(box_scores, "Time of possession"), ["31:05", ""]);
    assert_eq!(column(box_scores, "Punt average"), ["41.5", ""]);

    let passing = table(&built, ExportTable::PassingLines);
    assert_eq!(column(passing, "Last name"), ["Washington"]);
    assert_eq!(column(passing, "Opponent"), ["BYU"]);
    assert_eq!(column(passing, "Yards"), ["310"]);
    assert!(table(&built, ExportTable::RushingLines).rows.is_empty());

    let roster_table = table(&built, ExportTable::Roster);
    assert_eq!(column(roster_table, "Jersey"), ["6"]);
    assert_eq!(column(roster_table, "Dev trait"), ["Star"]);
    assert_eq!(column(roster_table, "Redshirted"), ["No"]);
}

#[tokio::test]
async fn season_totals_are_exported_with_half_sacks() {
    let t = common::open().await;
    let (dynasty, season, _) = two_games(&t.pool).await;
    let r = roster::add_new_player(
        &t.pool,
        season,
        PlayerInput {
            first_name: Some("Jaishawn".into()),
            last_name: "Barham".into(),
            position: Some("LB".into()),
        },
        RosterEntryInput {
            position: Some("LB".into()),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    let lb = r.players[0].player_id;
    dynastyiq_lib::database::season_stats::save(
        &t.pool,
        season,
        TeamSeasonStats {
            games: Some(12),
            points: Some(400),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    let defense = SeasonPlayerLine {
        player_id: lb,
        values: json!({"games": 12, "sacks": 7.5, "solo": 40})
            .as_object()
            .unwrap()
            .clone(),
    };
    dynastyiq_lib::database::season_players::save(
        &t.pool,
        season,
        SeasonPlayerLines {
            defense: vec![defense],
            ..Default::default()
        },
    )
    .await
    .unwrap();

    let built = csv_export::build(
        &t.pool,
        dynasty,
        Some(season),
        &[
            ExportTable::DefenseSeasonTotals,
            ExportTable::TeamSeasonTotals,
        ],
    )
    .await
    .unwrap();
    // Listed in the usual order, whatever order they were picked in.
    assert_eq!(built[0].0, ExportTable::TeamSeasonTotals);
    let team = table(&built, ExportTable::TeamSeasonTotals);
    assert_eq!(column(team, "School"), ["Maryland"]);
    assert_eq!(column(team, "Points"), ["400"]);
    let defense = table(&built, ExportTable::DefenseSeasonTotals);
    assert_eq!(column(defense, "Last name"), ["Barham"]);
    assert_eq!(column(defense, "Sacks"), ["7.5"]);
    assert_eq!(column(defense, "Solo tackles"), ["40"]);
}

#[tokio::test]
async fn another_dynastys_season_is_refused() {
    let t = common::open().await;
    let (_, season, _) = two_games(&t.pool).await;
    let other = common::sample(&t.pool).await;
    assert!(matches!(
        csv_export::build(&t.pool, other.dynasty.id, Some(season), &ExportTable::ALL).await,
        Err(AppError::NotFound(_))
    ));
    assert!(matches!(
        csv_export::build(&t.pool, other.dynasty.id, None, &[]).await,
        Err(AppError::Validation { .. })
    ));
}

#[tokio::test]
async fn each_export_gets_a_new_folder() {
    let t = common::open().await;
    let (dynasty, season, _) = two_games(&t.pool).await;
    let out = tempfile::tempdir().unwrap();

    let first = csv_export::write(
        &t.pool,
        dynasty,
        Some(season),
        &[ExportTable::Games, ExportTable::Roster],
        out.path(),
        "2026-12-31",
    )
    .await
    .unwrap();
    assert!(first.folder.ends_with("Terps Year 1 2026 CSV 2026-12-31"));
    assert_eq!(first.files, ["games.csv", "roster.csv"]);
    let games = std::fs::read_to_string(out.path().join(&first.folder).join("games.csv")).unwrap();
    assert!(games.starts_with("\u{feff}Season,Week,"));
    assert!(games.contains("2026,Week 1,Regular season,,Maryland,BYU,Home,"));

    let second = csv_export::write(
        &t.pool,
        dynasty,
        None,
        &[ExportTable::Games],
        out.path(),
        "2026-12-31",
    )
    .await
    .unwrap();
    assert!(
        second
            .folder
            .ends_with("Terps Year 1 All seasons CSV 2026-12-31")
    );
    let third = csv_export::write(
        &t.pool,
        dynasty,
        None,
        &[ExportTable::Games],
        out.path(),
        "2026-12-31",
    )
    .await
    .unwrap();
    assert!(third.folder.ends_with("All seasons CSV 2026-12-31 (2)"));
}
