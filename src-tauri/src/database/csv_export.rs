//! CSV export: the coach's games, box scores, player lines, season totals,
//! and roster, written as one file per table into a new folder.
//!
//! Games are listed from the coach's side, as the Schedule shows them, so a
//! game's opponent, location and result match the app. Nothing calculated is
//! added (see `models::csv_export`).

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use serde::Serialize;
use sqlx::sqlite::SqliteRow;
use sqlx::{AssertSqlSafe, Row, SqlitePool};

use super::{dynasties, schedule, seasons};
use crate::error::{AppError, AppResult};
use crate::models::csv_export::{
    Cell, CsvTable, ExportTable, clock, decimal, folder_name, validated_tables,
};
use crate::models::{GamePhase, Location, Outcome, Season};

/// What an export wrote, for the page to report.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportResult {
    /// The new folder holding the files.
    pub folder: String,
    pub files: Vec<String>,
}

#[derive(Clone, Copy)]
enum Kind {
    Int,
    Real,
    Clock,
}

/// One exported statistic: its column, its header, and how it is written.
struct Col(&'static str, &'static str, Kind);

const BOX_SCORE: &[Col] = &[
    Col("first_downs", "First downs", Kind::Int),
    Col("total_offense", "Total offense", Kind::Int),
    Col("total_plays", "Total plays", Kind::Int),
    Col("rush_attempts", "Rush attempts", Kind::Int),
    Col("rush_yards", "Rush yards", Kind::Int),
    Col("rush_tds", "Rush TDs", Kind::Int),
    Col("completions", "Completions", Kind::Int),
    Col("pass_attempts", "Pass attempts", Kind::Int),
    Col("passing_yards", "Passing yards", Kind::Int),
    Col("pass_tds", "Pass TDs", Kind::Int),
    Col("third_down_conversions", "3rd down conversions", Kind::Int),
    Col("third_down_attempts", "3rd down attempts", Kind::Int),
    Col("fourth_down_conversions", "4th down conversions", Kind::Int),
    Col("fourth_down_attempts", "4th down attempts", Kind::Int),
    Col("two_point_conversions", "2-point conversions", Kind::Int),
    Col("two_point_attempts", "2-point attempts", Kind::Int),
    Col("red_zone_tds", "Red zone TDs", Kind::Int),
    Col("red_zone_fgs", "Red zone FGs", Kind::Int),
    Col("red_zone_pct", "Red zone %", Kind::Int),
    Col("turnovers", "Turnovers", Kind::Int),
    Col("fumbles_lost", "Fumbles lost", Kind::Int),
    Col("interceptions_thrown", "Interceptions thrown", Kind::Int),
    Col("punt_return_yards", "Punt return yards", Kind::Int),
    Col("kick_return_yards", "Kick return yards", Kind::Int),
    Col("total_yards", "Total yards", Kind::Int),
    Col("punts", "Punts", Kind::Int),
    Col("punt_average", "Punt average", Kind::Real),
    Col("penalties", "Penalties", Kind::Int),
    Col("penalty_yards", "Penalty yards", Kind::Int),
    Col(
        "time_of_possession_seconds",
        "Time of possession",
        Kind::Clock,
    ),
];

const GAME_PASSING: &[Col] = &[
    Col("completions", "Completions", Kind::Int),
    Col("attempts", "Attempts", Kind::Int),
    Col("yards", "Yards", Kind::Int),
    Col("tds", "TDs", Kind::Int),
    Col("interceptions", "Interceptions", Kind::Int),
    Col("long", "Long", Kind::Int),
    Col("sacks", "Sacks", Kind::Int),
    Col("rating", "Rating", Kind::Real),
];

const GAME_RUSHING: &[Col] = &[
    Col("carries", "Carries", Kind::Int),
    Col("yards", "Yards", Kind::Int),
    Col("tds", "TDs", Kind::Int),
    Col("long", "Long", Kind::Int),
    Col("fumbles", "Fumbles", Kind::Int),
    Col("broken_tackles", "Broken tackles", Kind::Int),
    Col("yards_after_contact", "Yards after contact", Kind::Int),
    Col("runs_20_plus", "20+ yard runs", Kind::Int),
];

const GAME_RECEIVING: &[Col] = &[
    Col("receptions", "Receptions", Kind::Int),
    Col("yards", "Yards", Kind::Int),
    Col("tds", "TDs", Kind::Int),
    Col("long", "Long", Kind::Int),
    Col("run_after_catch", "Yards after catch", Kind::Int),
    Col("drops", "Drops", Kind::Int),
];

const TEAM_SEASON: &[Col] = &[
    Col("games", "Games", Kind::Int),
    Col("points", "Points", Kind::Int),
    Col("total_yards", "Total yards", Kind::Int),
    Col("pass_yards", "Pass yards", Kind::Int),
    Col("pass_tds", "Pass TDs", Kind::Int),
    Col("rush_yards", "Rush yards", Kind::Int),
    Col("rush_tds", "Rush TDs", Kind::Int),
    Col("first_downs", "First downs", Kind::Int),
    Col("points_allowed", "Points allowed", Kind::Int),
    Col("yards_allowed", "Yards allowed", Kind::Int),
    Col("pass_yards_allowed", "Pass yards allowed", Kind::Int),
    Col("rush_yards_allowed", "Rush yards allowed", Kind::Int),
    Col("sacks", "Sacks", Kind::Int),
    Col("interceptions_thrown", "Interceptions thrown", Kind::Int),
    Col("fumbles_lost", "Fumbles lost", Kind::Int),
    Col("interceptions", "Interceptions", Kind::Int),
    Col("fumbles_recovered", "Fumbles recovered", Kind::Int),
];

const SEASON_PASSING: &[Col] = &[
    Col("games", "Games", Kind::Int),
    Col("completions", "Completions", Kind::Int),
    Col("attempts", "Attempts", Kind::Int),
    Col("yards", "Yards", Kind::Int),
    Col("tds", "TDs", Kind::Int),
    Col("interceptions", "Interceptions", Kind::Int),
];

const SEASON_RUSHING: &[Col] = &[
    Col("games", "Games", Kind::Int),
    Col("carries", "Carries", Kind::Int),
    Col("yards", "Yards", Kind::Int),
    Col("tds", "TDs", Kind::Int),
    Col("long", "Long", Kind::Int),
    Col("runs_20_plus", "20+ yard runs", Kind::Int),
    Col("broken_tackles", "Broken tackles", Kind::Int),
    Col("yards_after_contact", "Yards after contact", Kind::Int),
];

const SEASON_RECEIVING: &[Col] = &[
    Col("games", "Games", Kind::Int),
    Col("receptions", "Receptions", Kind::Int),
    Col("yards", "Yards", Kind::Int),
    Col("tds", "TDs", Kind::Int),
    Col("long", "Long", Kind::Int),
    Col("run_after_catch", "Yards after catch", Kind::Int),
    Col("drops", "Drops", Kind::Int),
];

const SEASON_DEFENSE: &[Col] = &[
    Col("games", "Games", Kind::Int),
    Col("solo", "Solo tackles", Kind::Int),
    Col("assists", "Assisted tackles", Kind::Int),
    Col("tackles_for_loss", "Tackles for loss", Kind::Int),
    Col("sacks", "Sacks", Kind::Real),
    Col("interceptions", "Interceptions", Kind::Int),
    Col("interception_yards", "Interception yards", Kind::Int),
    Col("interception_long", "Interception long", Kind::Int),
];

/// `s.a, s.b, …` for a table aliased `s`.
fn select_list(cols: &[Col]) -> String {
    cols.iter()
        .map(|c| format!("s.{}", c.0))
        .collect::<Vec<_>>()
        .join(", ")
}

fn headers(first: &[&str], cols: &[Col]) -> Vec<String> {
    first
        .iter()
        .map(|h| (*h).to_string())
        .chain(cols.iter().map(|c| c.1.to_string()))
        .collect()
}

/// The statistics of a row, read from column `start` on.
fn stat_cells(row: &SqliteRow, start: usize, cols: &[Col]) -> AppResult<Vec<Cell>> {
    cols.iter()
        .enumerate()
        .map(|(i, col)| {
            let at = start + i;
            Ok(match col.2 {
                Kind::Int => Cell::int(row.try_get(at)?),
                Kind::Real => decimal(row.try_get(at)?),
                Kind::Clock => clock(row.try_get(at)?),
            })
        })
        .collect()
}

/// A played or scheduled game of the coach's, as the Schedule shows it.
struct GameContext {
    year: i64,
    week: i64,
    label: String,
    team_id: i64,
    opponent: String,
}

/// Everything an export needs from each season: the coach's games in week order.
struct SeasonData {
    season: Season,
    rows: Vec<Vec<Cell>>,
    games: HashMap<i64, GameContext>,
}

async fn season_data(pool: &SqlitePool, season: Season) -> AppResult<SeasonData> {
    let schedule = schedule::get(pool, season.id).await?;
    let mut rows = Vec::new();
    let mut games = HashMap::new();
    if let Some(team) = &schedule.team {
        for week in &schedule.weeks {
            let Some(game) = &week.game else { continue };
            games.insert(
                game.id,
                GameContext {
                    year: season.year,
                    week: week.week,
                    label: week.label.clone(),
                    team_id: team.id,
                    opponent: game.opponent.school_name.clone(),
                },
            );
            rows.push(vec![
                Cell::int(Some(season.year)),
                Cell::text(&week.label),
                Cell::text(phase_name(game.phase)),
                Cell::opt_text(game.name.clone()),
                Cell::text(&team.school_name),
                Cell::text(&game.opponent.school_name),
                Cell::text(match game.location {
                    Location::Home => "Home",
                    Location::Away => "Away",
                    Location::Neutral => "Neutral",
                }),
                Cell::yes_no(game.conference_game),
                Cell::int(game.team_rank),
                Cell::int(game.opponent_rank),
                Cell::int(game.team_score),
                Cell::int(game.opponent_score),
                Cell::opt_text(game.outcome.map(|o| match o {
                    Outcome::Win => "W",
                    Outcome::Loss => "L",
                })),
                Cell::yes_no(game.simulated),
                Cell::yes_no(game.coached),
            ]);
        }
    }
    Ok(SeasonData {
        season,
        rows,
        games,
    })
}

fn phase_name(phase: GamePhase) -> &'static str {
    match phase {
        GamePhase::RegularSeason => "Regular season",
        GamePhase::ConferenceChampionship => "Conference championship",
        GamePhase::Bowl => "Bowl",
        GamePhase::Playoff => "Playoff",
    }
}

const GAME_HEADERS: [&str; 15] = [
    "Season",
    "Week",
    "Phase",
    "Game name",
    "School",
    "Opponent",
    "Location",
    "Conference game",
    "School rank",
    "Opponent rank",
    "Points for",
    "Points against",
    "Result",
    "Simulated",
    "Coached",
];

/// Rows ordered by the game's week, keeping the query's order within a week.
fn by_week(mut rows: Vec<(i64, Vec<Cell>)>) -> Vec<Vec<Cell>> {
    rows.sort_by_key(|(week, _)| *week);
    rows.into_iter().map(|(_, row)| row).collect()
}

async fn box_scores(pool: &SqlitePool, data: &SeasonData) -> AppResult<Vec<Vec<Cell>>> {
    let sql = format!(
        "SELECT s.game_id, s.team_id, t.school_name, {} FROM game_team_stats s \
         JOIN team t ON t.id = s.team_id JOIN game g ON g.id = s.game_id \
         WHERE g.season_id = ?",
        select_list(BOX_SCORE)
    );
    let mut rows = Vec::new();
    for row in sqlx::query(AssertSqlSafe(sql))
        .bind(data.season.id)
        .fetch_all(pool)
        .await?
    {
        let Some(game) = data.games.get(&row.try_get::<i64, _>(0)?) else {
            continue;
        };
        let ours = row.try_get::<i64, _>(1)? == game.team_id;
        let mut cells = vec![
            Cell::int(Some(game.year)),
            Cell::text(&game.label),
            Cell::text(&game.opponent),
            Cell::text(if ours { "School" } else { "Opponent" }),
            Cell::text(row.try_get::<String, _>(2)?),
        ];
        cells.extend(stat_cells(&row, 3, BOX_SCORE)?);
        // Within a game, the coach's team first.
        rows.push((game.week * 2 + i64::from(!ours), cells));
    }
    Ok(by_week(rows))
}

async fn player_lines(
    pool: &SqlitePool,
    data: &SeasonData,
    table: &'static str,
    cols: &[Col],
) -> AppResult<Vec<Vec<Cell>>> {
    let sql = format!(
        "SELECT s.game_id, p.first_name, p.last_name, p.position, t.school_name, {} FROM {table} s \
         JOIN player p ON p.id = s.player_id JOIN team t ON t.id = s.team_id \
         JOIN game g ON g.id = s.game_id WHERE g.season_id = ? \
         ORDER BY p.last_name COLLATE NOCASE, p.first_name COLLATE NOCASE",
        select_list(cols)
    );
    let mut rows = Vec::new();
    for row in sqlx::query(AssertSqlSafe(sql))
        .bind(data.season.id)
        .fetch_all(pool)
        .await?
    {
        let Some(game) = data.games.get(&row.try_get::<i64, _>(0)?) else {
            continue;
        };
        let mut cells = vec![
            Cell::int(Some(game.year)),
            Cell::text(&game.label),
            Cell::text(&game.opponent),
            Cell::text(row.try_get::<String, _>(4)?),
            Cell::opt_text(row.try_get::<Option<String>, _>(1)?),
            Cell::text(row.try_get::<String, _>(2)?),
            Cell::opt_text(row.try_get::<Option<String>, _>(3)?),
        ];
        cells.extend(stat_cells(&row, 5, cols)?);
        rows.push((game.week, cells));
    }
    Ok(by_week(rows))
}

const PLAYER_LINE_HEADERS: [&str; 7] = [
    "Season",
    "Week",
    "Opponent",
    "School",
    "First name",
    "Last name",
    "Position",
];

async fn team_season_totals(pool: &SqlitePool, data: &SeasonData) -> AppResult<Vec<Vec<Cell>>> {
    let sql = format!(
        "SELECT t.school_name, {} FROM team_season_stats s \
         JOIN team_season ts ON ts.id = s.team_season_id JOIN team t ON t.id = ts.team_id \
         WHERE ts.season_id = ? ORDER BY t.school_name",
        select_list(TEAM_SEASON)
    );
    let mut rows = Vec::new();
    for row in sqlx::query(AssertSqlSafe(sql))
        .bind(data.season.id)
        .fetch_all(pool)
        .await?
    {
        let mut cells = vec![
            Cell::int(Some(data.season.year)),
            Cell::text(row.try_get::<String, _>(0)?),
        ];
        cells.extend(stat_cells(&row, 1, TEAM_SEASON)?);
        rows.push(cells);
    }
    Ok(rows)
}

async fn player_season_totals(
    pool: &SqlitePool,
    data: &SeasonData,
    table: &'static str,
    cols: &[Col],
) -> AppResult<Vec<Vec<Cell>>> {
    let sql = format!(
        "SELECT t.school_name, p.first_name, p.last_name, ps.position, {} FROM {table} s \
         JOIN team_season ts ON ts.id = s.team_season_id JOIN team t ON t.id = ts.team_id \
         JOIN player p ON p.id = s.player_id \
         LEFT JOIN player_season ps ON ps.player_id = s.player_id AND ps.team_season_id = s.team_season_id \
         WHERE ts.season_id = ? ORDER BY p.last_name COLLATE NOCASE, p.first_name COLLATE NOCASE",
        select_list(cols)
    );
    let mut rows = Vec::new();
    for row in sqlx::query(AssertSqlSafe(sql))
        .bind(data.season.id)
        .fetch_all(pool)
        .await?
    {
        let mut cells = vec![
            Cell::int(Some(data.season.year)),
            Cell::text(row.try_get::<String, _>(0)?),
            Cell::opt_text(row.try_get::<Option<String>, _>(1)?),
            Cell::text(row.try_get::<String, _>(2)?),
            Cell::opt_text(row.try_get::<Option<String>, _>(3)?),
        ];
        cells.extend(stat_cells(&row, 4, cols)?);
        rows.push(cells);
    }
    Ok(rows)
}

const SEASON_PLAYER_HEADERS: [&str; 5] =
    ["Season", "School", "First name", "Last name", "Position"];

const ROSTER_HEADERS: [&str; 12] = [
    "Season",
    "School",
    "First name",
    "Last name",
    "Jersey",
    "Position",
    "Class",
    "Redshirted",
    "Redshirting",
    "Overall",
    "Dev trait",
    "NIL",
];

async fn roster(pool: &SqlitePool, data: &SeasonData) -> AppResult<Vec<Vec<Cell>>> {
    let rows = sqlx::query(
        "SELECT t.school_name, p.first_name, p.last_name, ps.jersey_number, \
         COALESCE(ps.position, p.position), ps.class_year, ps.redshirted, ps.redshirting, \
         ps.overall, ps.dev_trait, ps.nil FROM player_season ps \
         JOIN team_season ts ON ts.id = ps.team_season_id JOIN team t ON t.id = ts.team_id \
         JOIN player p ON p.id = ps.player_id \
         WHERE ts.season_id = ? ORDER BY ps.overall IS NULL, ps.overall DESC, \
         p.last_name COLLATE NOCASE, p.first_name COLLATE NOCASE",
    )
    .bind(data.season.id)
    .fetch_all(pool)
    .await?;
    rows.iter()
        .map(|row| {
            Ok(vec![
                Cell::int(Some(data.season.year)),
                Cell::text(row.try_get::<String, _>(0)?),
                Cell::opt_text(row.try_get::<Option<String>, _>(1)?),
                Cell::text(row.try_get::<String, _>(2)?),
                Cell::int(row.try_get(3)?),
                Cell::opt_text(row.try_get::<Option<String>, _>(4)?),
                Cell::opt_text(row.try_get::<Option<String>, _>(5)?),
                Cell::yes_no(row.try_get(6)?),
                Cell::yes_no(row.try_get(7)?),
                Cell::int(row.try_get(8)?),
                Cell::opt_text(
                    row.try_get::<Option<String>, _>(9)?
                        .map(|d| dev_trait_name(&d)),
                ),
                Cell::int(row.try_get(10)?),
            ])
        })
        .collect()
}

fn dev_trait_name(stored: &str) -> String {
    match stored {
        "normal" => "Normal".into(),
        "impact" => "Impact".into(),
        "star" => "Star".into(),
        "elite" => "Elite".into(),
        other => other.into(),
    }
}

async fn table_rows(
    pool: &SqlitePool,
    table: ExportTable,
    data: &SeasonData,
) -> AppResult<Vec<Vec<Cell>>> {
    match table {
        ExportTable::Games => Ok(data.rows.clone()),
        ExportTable::BoxScores => box_scores(pool, data).await,
        ExportTable::PassingLines => {
            player_lines(pool, data, "player_game_passing", GAME_PASSING).await
        }
        ExportTable::RushingLines => {
            player_lines(pool, data, "player_game_rushing", GAME_RUSHING).await
        }
        ExportTable::ReceivingLines => {
            player_lines(pool, data, "player_game_receiving", GAME_RECEIVING).await
        }
        ExportTable::TeamSeasonTotals => team_season_totals(pool, data).await,
        ExportTable::PassingSeasonTotals => {
            player_season_totals(pool, data, "player_season_passing", SEASON_PASSING).await
        }
        ExportTable::RushingSeasonTotals => {
            player_season_totals(pool, data, "player_season_rushing", SEASON_RUSHING).await
        }
        ExportTable::ReceivingSeasonTotals => {
            player_season_totals(pool, data, "player_season_receiving", SEASON_RECEIVING).await
        }
        ExportTable::DefenseSeasonTotals => {
            player_season_totals(pool, data, "player_season_defense", SEASON_DEFENSE).await
        }
        ExportTable::Roster => roster(pool, data).await,
    }
}

fn table_headers(table: ExportTable) -> Vec<String> {
    match table {
        ExportTable::Games => headers(&GAME_HEADERS, &[]),
        ExportTable::BoxScores => {
            headers(&["Season", "Week", "Opponent", "Side", "Team"], BOX_SCORE)
        }
        ExportTable::PassingLines => headers(&PLAYER_LINE_HEADERS, GAME_PASSING),
        ExportTable::RushingLines => headers(&PLAYER_LINE_HEADERS, GAME_RUSHING),
        ExportTable::ReceivingLines => headers(&PLAYER_LINE_HEADERS, GAME_RECEIVING),
        ExportTable::TeamSeasonTotals => headers(&["Season", "School"], TEAM_SEASON),
        ExportTable::PassingSeasonTotals => headers(&SEASON_PLAYER_HEADERS, SEASON_PASSING),
        ExportTable::RushingSeasonTotals => headers(&SEASON_PLAYER_HEADERS, SEASON_RUSHING),
        ExportTable::ReceivingSeasonTotals => headers(&SEASON_PLAYER_HEADERS, SEASON_RECEIVING),
        ExportTable::DefenseSeasonTotals => headers(&SEASON_PLAYER_HEADERS, SEASON_DEFENSE),
        ExportTable::Roster => headers(&ROSTER_HEADERS, &[]),
    }
}

/// The seasons to export: one of the dynasty's, or all of them, oldest first.
async fn export_seasons(
    pool: &SqlitePool,
    dynasty_id: i64,
    season_id: Option<i64>,
) -> AppResult<Vec<Season>> {
    match season_id {
        Some(id) => {
            let season = seasons::get(pool, id).await?;
            if season.dynasty_id != dynasty_id {
                return Err(AppError::not_found("The season"));
            }
            Ok(vec![season])
        }
        None => {
            let mut all = seasons::list_for_dynasty(pool, dynasty_id).await?;
            all.sort_by_key(|s| s.year);
            Ok(all)
        }
    }
}

/// Builds the picked tables for one season of a dynasty, or for all its seasons.
pub async fn build(
    pool: &SqlitePool,
    dynasty_id: i64,
    season_id: Option<i64>,
    tables: &[ExportTable],
) -> AppResult<Vec<(ExportTable, CsvTable)>> {
    let tables = validated_tables(tables)?;
    dynasties::get(pool, dynasty_id).await?;
    let mut data = Vec::new();
    for season in export_seasons(pool, dynasty_id, season_id).await? {
        data.push(season_data(pool, season).await?);
    }
    let mut out = Vec::new();
    for table in tables {
        let mut rows = Vec::new();
        for season in &data {
            rows.extend(table_rows(pool, table, season).await?);
        }
        out.push((
            table,
            CsvTable {
                headers: table_headers(table),
                rows,
            },
        ));
    }
    Ok(out)
}

/// Writes the picked tables into a new folder inside `parent`, named after the
/// dynasty, the seasons, and `date` ("2026-12-31"). An existing folder is never
/// written into: a number is added to the name instead.
pub async fn write(
    pool: &SqlitePool,
    dynasty_id: i64,
    season_id: Option<i64>,
    tables: &[ExportTable],
    parent: &Path,
    date: &str,
) -> AppResult<ExportResult> {
    let built = build(pool, dynasty_id, season_id, tables).await?;
    let dynasty = dynasties::get(pool, dynasty_id).await?;
    let scope = match season_id {
        Some(id) => seasons::get(pool, id).await?.year.to_string(),
        None => "All seasons".to_string(),
    };
    if !tokio::fs::metadata(parent).await.is_ok_and(|m| m.is_dir()) {
        return Err(AppError::validation(
            "folder",
            "The folder picked for the export can't be found.",
        ));
    }
    let base = folder_name(&dynasty.name, &scope, date);
    let folder = new_folder(parent, &base).await?;
    let mut files = Vec::new();
    for (table, csv) in built {
        tokio::fs::write(folder.join(table.file_name()), csv.to_csv()).await?;
        files.push(table.file_name().to_string());
    }
    Ok(ExportResult {
        folder: folder.to_string_lossy().into_owned(),
        files,
    })
}

/// Creates `parent/base`, or `parent/base (2)` and so on when it is taken.
async fn new_folder(parent: &Path, base: &str) -> AppResult<PathBuf> {
    for n in 1..1000 {
        let name = if n == 1 {
            base.to_string()
        } else {
            format!("{base} ({n})")
        };
        let path = parent.join(name);
        match tokio::fs::create_dir(&path).await {
            Ok(()) => return Ok(path),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.into()),
        }
    }
    Err(AppError::Conflict(
        "There are too many exports with this name in that folder. Pick another folder.".into(),
    ))
}
