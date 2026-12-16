//! What the recognition engine read from screenshots, turned into values for
//! one game's page.
//!
//! Nothing here is saved. The game page fills its forms with these values and
//! the user reviews them before saving, so the usual validation still applies.
//! The engine's output format is described in `python/README.md`.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::checks::CheckSide;
use super::enums::ScreenType;
use super::player_names::{NameCandidate, NameMatch, match_name};
use super::stats::TeamGameStats;
use crate::error::{AppError, AppResult};

/// The engine output version this app reads (`SCHEMA_VERSION` in `python/main.py`).
pub const ENGINE_SCHEMA_VERSION: u64 = 10;
/// Below this a value is unclear, and above it but below `REVIEW_CONFIDENCE` only
/// fairly sure. Mirrors `python/parsers/common.py` and `src/lib/confidence.ts`.
pub const LOW_CONFIDENCE: f64 = 0.90;
pub const REVIEW_CONFIDENCE: f64 = 0.97;
/// Most screenshots read at once: two box score screens and a few of each player table.
pub const MAX_SCREENSHOTS: usize = 12;
/// Largest screenshot accepted. A 4K PNG is about 10 MB.
pub const MAX_SCREENSHOT_BYTES: usize = 40 * 1024 * 1024;

// ---------------------------------------------------------------------------
// The upload from the game page

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UploadHeader {
    /// Set by the game page.
    #[serde(default)]
    game_id: Option<i64>,
    /// Set by the schedule page.
    #[serde(default)]
    season_id: Option<i64>,
    images: Vec<UploadImage>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UploadImage {
    pub name: String,
    pub size: usize,
}

/// Screenshots sent by the game page, ready for the engine's standard input.
#[derive(Debug, PartialEq, Eq)]
pub struct Upload {
    pub game_id: Option<i64>,
    pub season_id: Option<i64>,
    pub images: Vec<UploadImage>,
    /// The engine's input: one line of JSON naming the images, then their bytes.
    pub engine_input: Vec<u8>,
}

/// Reads an upload from the game page or the schedule page: one line of JSON,
/// `{"gameId": 5, "images": [{"name": "box-1.png", "size": 123456}, ...]}`
/// (the schedule page sends `seasonId` instead of `gameId`),
/// then each image's bytes, back to back. The images stay in memory.
pub fn parse_upload(body: &[u8]) -> AppResult<Upload> {
    let invalid = || {
        AppError::validation(
            "screenshots",
            "The screenshots could not be sent to the reader.",
        )
    };
    let newline = body.iter().position(|&b| b == b'\n').ok_or_else(invalid)?;
    let header: UploadHeader = serde_json::from_slice(&body[..newline]).map_err(|_| invalid())?;
    let data = &body[newline + 1..];

    if header.images.is_empty() {
        return Err(AppError::validation(
            "screenshots",
            "Choose at least one screenshot.",
        ));
    }
    if header.images.len() > MAX_SCREENSHOTS {
        return Err(AppError::validation(
            "screenshots",
            format!("Read at most {MAX_SCREENSHOTS} screenshots at a time."),
        ));
    }
    let mut images = Vec::with_capacity(header.images.len());
    for image in header.images {
        let name: String = image.name.trim().chars().take(200).collect();
        let name = if name.is_empty() {
            "screenshot".to_owned()
        } else {
            name
        };
        if image.size > MAX_SCREENSHOT_BYTES {
            return Err(AppError::validation(
                "screenshots",
                format!(
                    "{name} is larger than {} MB, too large for a screenshot.",
                    MAX_SCREENSHOT_BYTES / 1024 / 1024
                ),
            ));
        }
        images.push(UploadImage {
            name,
            size: image.size,
        });
    }
    let total: usize = images.iter().map(|i| i.size).sum();
    if total != data.len() {
        return Err(invalid());
    }

    let mut engine_input = serde_json::to_vec(&serde_json::json!({ "images": images }))
        .expect("a list of names and sizes always serializes");
    engine_input.push(b'\n');
    engine_input.extend_from_slice(data);
    Ok(Upload {
        game_id: header.game_id,
        season_id: header.season_id,
        images,
        engine_input,
    })
}

// ---------------------------------------------------------------------------
// The engine's output (only the parts the app uses)

#[derive(Debug, Deserialize)]
pub struct EngineOutput {
    pub schema_version: u64,
    pub screens: Vec<EngineScreen>,
    pub box_score: Option<EngineBoxScore>,
    /// The schedule screenshots joined into one season.
    #[serde(default)]
    pub schedule: Option<super::recognized_schedule::EngineSchedule>,
    /// The Top 25 screenshots, joined per poll.
    #[serde(default)]
    pub polls: Vec<super::recognized_rankings::EnginePoll>,
}

#[derive(Debug, Deserialize)]
pub struct EngineScreen {
    pub file: String,
    pub sha256: Option<String>,
    pub screen_type: Option<String>,
    pub error: Option<String>,
    /// For a player screen: `{"team": "MARYLAND", "players": [{"name": "R.Phenix", "yards": 421, ...}]}`.
    #[serde(default)]
    pub data: Value,
    #[serde(default)]
    pub issues: Vec<EngineIssue>,
    /// For a player screen: `{"players": [{"yards": 0.99, ...}, ...]}`, in the order of the rows.
    #[serde(default)]
    pub confidence: Value,
    pub summary: Option<ScreenSummary>,
}

impl EngineScreen {
    /// The team name a player screen shows in its header bar.
    pub fn team_shown(&self) -> Option<&str> {
        self.data
            .get("team")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|t| !t.is_empty())
    }
}

#[derive(Debug, Deserialize)]
pub struct EngineBoxScore {
    pub data: EngineBoxData,
    #[serde(default)]
    pub issues: Vec<EngineIssue>,
    #[serde(default)]
    pub confidence: EngineBoxConfidence,
    pub summary: Option<ScreenSummary>,
}

/// How sure the engine is of each box score value, from 0 to 1. None for a value not read.
#[derive(Debug, Default, Deserialize)]
pub struct EngineBoxConfidence {
    /// `[left, right]` per statistic, keyed like `EngineBoxData::stats`.
    #[serde(default)]
    pub stats: Map<String, Value>,
    /// Per team in screen order: each period, then the final score.
    #[serde(default)]
    pub scoreboard: Vec<Vec<Option<f64>>>,
}

/// How many values a screenshot gave, and how many the engine was unsure of.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all(serialize = "camelCase"))]
pub struct ScreenSummary {
    pub values: u32,
    /// Read, but below the "sure" level (`REVIEW_CONFIDENCE` in `python/parsers/common.py`).
    pub fairly_sure: u32,
    /// Below the "clear" level (`LOW_CONFIDENCE`); each also comes with an issue.
    pub unclear: u32,
}

#[derive(Debug, Deserialize)]
pub struct EngineBoxData {
    /// Screen order: the left team, then the right team.
    pub teams: Vec<EngineTeam>,
    /// Each statistic as a `[left, right]` pair, keyed by the engine's snake_case name.
    pub stats: Map<String, Value>,
}

#[derive(Debug, Default, Deserialize)]
pub struct EngineTeam {
    pub name: Option<String>,
    pub short_name: Option<String>,
    /// The Top 25 rank in the team's panel; None when unranked or not seen.
    pub rank: Option<i64>,
    #[serde(default)]
    pub quarters: Vec<Option<i64>>,
    #[serde(rename = "final")]
    pub final_score: Option<i64>,
}

impl EngineTeam {
    /// The names the screen showed for this team, to match against the dynasty's teams.
    pub fn names(&self) -> Vec<&str> {
        let mut names: Vec<&str> = [&self.name, &self.short_name]
            .into_iter()
            .flatten()
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .collect();
        names.dedup_by(|a, b| a.eq_ignore_ascii_case(b));
        names
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct EngineIssue {
    pub field: String,
    pub message: String,
}

pub fn parse_engine_output(json: Value) -> AppResult<EngineOutput> {
    let output: EngineOutput = serde_json::from_value(json).map_err(|e| {
        log::error!("unexpected recognition engine output: {e}");
        AppError::Unavailable(
            "The recognition engine's answer could not be read. Reinstall DynastyIQ to repair it."
                .into(),
        )
    })?;
    if output.schema_version != ENGINE_SCHEMA_VERSION {
        log::error!(
            "recognition engine schema {} (expected {ENGINE_SCHEMA_VERSION})",
            output.schema_version
        );
        return Err(AppError::Unavailable(
            "The recognition engine doesn't match this version of DynastyIQ. Reinstall DynastyIQ to repair it.".into(),
        ));
    }
    Ok(output)
}

// ---------------------------------------------------------------------------
// What the game page receives

/// The values read from screenshots for one game, from the coach's side.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedGame {
    /// One entry per screenshot, in the order given.
    pub screens: Vec<RecognizedScreen>,
    /// None when no box score screenshot was read.
    pub box_score: Option<RecognizedBoxScore>,
    /// Values to check before saving.
    pub issues: Vec<RecognitionIssue>,
    /// Set when the screen's team names didn't identify the teams, so the
    /// columns may be the wrong way round.
    pub side_note: Option<String>,
    /// Your team's player lines read from the passing, rushing and receiving screens.
    pub players: RecognizedPlayers,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct RecognizedPlayers {
    pub passing: Vec<RecognizedLine>,
    pub rushing: Vec<RecognizedLine>,
    pub receiving: Vec<RecognizedLine>,
}

/// One player row from a player statistics screen.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedLine {
    /// The name as the screen shows it, like "R.Phenix".
    pub screen_name: String,
    /// Who that is on the roster, if it is clear.
    pub player: NameMatch,
    /// The statistics read, keyed like the player line fields (`yards`, `brokenTackles`).
    /// A value not read is null.
    pub values: Map<String, Value>,
    /// Values to check, by field; `field` is None for the whole row.
    pub issues: Vec<LineIssue>,
    /// How sure the engine is of each value read, from 0 to 1, keyed like `values`.
    pub confidence: Map<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LineIssue {
    pub field: Option<String>,
    pub message: String,
}

/// The statistics each screen's lines keep: what the player lines store, not
/// what the game calculates (averages, percentages).
const LINE_FIELDS: [(ScreenType, &[&str]); 3] = [
    (
        ScreenType::Passing,
        &[
            "rating",
            "yards",
            "tds",
            "interceptions",
            "long",
            "sacks",
            "completions",
            "attempts",
        ],
    ),
    (
        ScreenType::Rushing,
        &[
            "carries",
            "yards",
            "tds",
            "fumbles",
            "broken_tackles",
            "yards_after_contact",
            "long",
            "runs_20_plus",
        ],
    ),
    (
        ScreenType::Receiving,
        &[
            "receptions",
            "yards",
            "tds",
            "run_after_catch",
            "long",
            "drops",
        ],
    ),
];

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedScreen {
    pub name: String,
    /// None when the screenshot isn't a statistics screen the engine knows.
    pub screen_type: Option<ScreenType>,
    /// SHA-256 of the image file, kept when the box score is saved to spot duplicates.
    pub image_hash: Option<String>,
    /// Why nothing was read from it, as a sentence.
    pub problem: Option<String>,
    /// Other games in this dynasty this screenshot was already read into.
    pub earlier_game_ids: Vec<i64>,
    /// It was already read into this game.
    pub read_before: bool,
    /// How many values it gave and how many to check. None when nothing was read.
    pub summary: Option<ScreenSummary>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedBoxScore {
    pub team_score: Option<i64>,
    pub opponent_score: Option<i64>,
    /// Points by period, quarters first, then any overtimes. Empty when not read.
    pub team_periods: Vec<Option<i64>>,
    pub opponent_periods: Vec<Option<i64>>,
    /// Each team's rank going into the game, from the rank circle by its logo.
    /// None when the screen showed none (unranked, or cropped out).
    pub team_rank: Option<i64>,
    pub opponent_rank: Option<i64>,
    pub team: TeamGameStats,
    pub opponent: TeamGameStats,
    /// How sure the engine is of each value, from 0 to 1, for values it read.
    pub team_confidence: ReadConfidence,
    pub opponent_confidence: ReadConfidence,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadConfidence {
    pub score: Option<f64>,
    /// Aligned with the periods.
    pub periods: Vec<Option<f64>>,
    /// Keyed like `TeamGameStats` in camelCase.
    pub stats: Map<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognitionIssue {
    /// `score` (the scoreboard) or `box_score` (the statistics table).
    pub area: &'static str,
    pub side: Option<CheckSide>,
    /// The box score statistic, as `TeamGameStats` names it in camelCase.
    pub field: Option<String>,
    pub message: String,
}

/// Which screen column (0 left, 1 right) is the coach's team, and a note when it had to be guessed.
///
/// `matched` holds the dynasty team each column's name matched, if any. When the
/// names don't settle it, the screen is taken to show the away team on the left,
/// as College Football 26 does.
pub fn coach_column(
    matched: [Option<i64>; 2],
    team_id: i64,
    opponent_id: i64,
    coach_is_home: bool,
) -> (usize, Option<String>) {
    let says_left = matched[0] == Some(team_id) || matched[1] == Some(opponent_id);
    let says_right = matched[1] == Some(team_id) || matched[0] == Some(opponent_id);
    match (says_left, says_right) {
        (true, false) => (0, None),
        (false, true) => (1, None),
        _ => (
            usize::from(coach_is_home),
            Some(
                "The team names on the screenshot weren't recognized, so the left column was taken as the away \
                 team. Check that the two teams aren't swapped. Adding the names the screen shows to the team on \
                 the Teams page fixes this for next time."
                    .into(),
            ),
        ),
    }
}

/// Turns the engine's box score into your team's and the opponent's values.
pub fn box_score_for_game(
    box_score: &EngineBoxScore,
    coach_column: usize,
    game_id: i64,
    team_id: i64,
    opponent_id: i64,
) -> (RecognizedBoxScore, Vec<RecognitionIssue>) {
    let ours = coach_column.min(1);
    let theirs = 1 - ours;
    let empty = EngineTeam::default();
    let screen_team = |i: usize| box_score.data.teams.get(i).unwrap_or(&empty);
    let mut issues = Vec::new();

    let stats_for = |column: usize, id: i64, issues: &mut Vec<RecognitionIssue>| {
        let mut values = Map::new();
        for (name, pair) in &box_score.data.stats {
            if let Some(value) = pair.get(column).filter(|v| v.is_number()) {
                values.insert(camel_case(name), value.clone());
            }
        }
        let mut stats: TeamGameStats = serde_json::from_value(Value::Object(values))
            .unwrap_or_else(|e| {
                log::warn!("recognized box score values didn't fit: {e}");
                issues.push(RecognitionIssue {
                    area: "box_score",
                    side: Some(if id == team_id {
                        CheckSide::Team
                    } else {
                        CheckSide::Opponent
                    }),
                    field: None,
                    message: "Some box score values could not be read. Fill them in by hand."
                        .into(),
                });
                TeamGameStats::default()
            });
        stats.game_id = game_id;
        stats.team_id = id;
        stats
    };
    let team = stats_for(ours, team_id, &mut issues);
    let opponent = stats_for(theirs, opponent_id, &mut issues);

    for issue in &box_score.issues {
        let (name, column) = split_issue_field(&issue.field);
        let side = column.map(|c| {
            if c == ours {
                CheckSide::Team
            } else {
                CheckSide::Opponent
            }
        });
        let (area, field) = if name == "scoreboard" {
            ("score", None)
        } else if name == "rank" {
            ("score", Some("rank".to_owned()))
        } else {
            ("box_score", Some(camel_case(name)))
        };
        issues.push(RecognitionIssue {
            area,
            side,
            field,
            message: sentence(&issue.message),
        });
    }

    let confidence_for = |column: usize| {
        let mut stats = Map::new();
        for (name, pair) in &box_score.confidence.stats {
            if let Some(value) = pair.get(column).filter(|v| v.is_number()) {
                stats.insert(camel_case(name), value.clone());
            }
        }
        let scoreboard = box_score
            .confidence
            .scoreboard
            .get(column)
            .cloned()
            .unwrap_or_default();
        let periods = screen_team(column).quarters.len();
        ReadConfidence {
            // The scoreboard lists each period, then the final score.
            score: if scoreboard.len() == periods + 1 {
                scoreboard[periods]
            } else {
                None
            },
            periods: scoreboard.into_iter().take(periods).collect(),
            stats,
        }
    };
    let recognized = RecognizedBoxScore {
        team_score: screen_team(ours).final_score,
        opponent_score: screen_team(theirs).final_score,
        team_periods: screen_team(ours).quarters.clone(),
        opponent_periods: screen_team(theirs).quarters.clone(),
        team_rank: screen_team(ours).rank.filter(|r| (1..=25).contains(r)),
        opponent_rank: screen_team(theirs).rank.filter(|r| (1..=25).contains(r)),
        team,
        opponent,
        team_confidence: confidence_for(ours),
        opponent_confidence: confidence_for(theirs),
    };
    (recognized, issues)
}

/// Player lines from the given player screens, matched to the roster. Rows that
/// repeat across screenshots (a table that scrolls) are kept once; rows that
/// disagree keep the first and are flagged.
pub fn player_lines(
    screens: &[(ScreenType, &EngineScreen)],
    candidates: &[NameCandidate],
) -> (RecognizedPlayers, Vec<RecognitionIssue>) {
    let mut players = RecognizedPlayers::default();
    let mut issues = Vec::new();
    for (screen_type, screen) in screens {
        let Some((_, fields)) = LINE_FIELDS.iter().find(|(t, _)| t == screen_type) else {
            continue;
        };
        let (area, lines) = match screen_type {
            ScreenType::Passing => ("passing", &mut players.passing),
            ScreenType::Rushing => ("rushing", &mut players.rushing),
            ScreenType::Receiving => ("receiving", &mut players.receiving),
            ScreenType::BoxScore => continue,
        };
        for message in add_lines(screen, fields, candidates, lines) {
            issues.push(RecognitionIssue {
                area,
                side: Some(CheckSide::Team),
                field: None,
                message,
            });
        }
    }
    (players, issues)
}

/// Adds a player screen's rows to `lines`, matched to the roster and keeping
/// `fields` (snake_case). A row already in `lines` (a table that scrolls) is
/// kept once; if the screens disagree, the row gets a note. Returns the
/// screen's messages about the table as a whole, such as a column not found.
pub(crate) fn add_lines(
    screen: &EngineScreen,
    fields: &[&str],
    candidates: &[NameCandidate],
    lines: &mut Vec<RecognizedLine>,
) -> Vec<String> {
    let rows = screen
        .data
        .get("players")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let row_confidence = screen
        .confidence
        .get("players")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    for (index, row) in rows.iter().enumerate() {
        let Some(name) = row
            .get("name")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|n| !n.is_empty())
        else {
            continue;
        };
        let mut values = Map::new();
        let mut confidence = Map::new();
        for field in fields.iter() {
            if let Some(c) = row_confidence
                .get(index)
                .and_then(|r| r.get(*field))
                .filter(|c| c.is_number())
            {
                confidence.insert(camel_case(field), c.clone());
            }
            let value = row
                .get(*field)
                .filter(|v| v.is_number())
                .cloned()
                .unwrap_or(Value::Null);
            values.insert(camel_case(field), value);
        }
        let line_issues: Vec<LineIssue> = screen
            .issues
            .iter()
            .filter_map(|issue| {
                let (row_name, field) = issue.field.rsplit_once('.')?;
                let kept = fields.contains(&field);
                // A value the game calculates is only shown, so how clearly it was read doesn't matter.
                if !kept && issue.message.contains("low recognition confidence") {
                    return None;
                }
                (row_name == name).then(|| LineIssue {
                    field: kept.then(|| camel_case(field)),
                    message: sentence(&issue.message),
                })
            })
            .collect();
        if let Some(earlier) = lines
            .iter_mut()
            .find(|l| l.screen_name.eq_ignore_ascii_case(name))
        {
            if earlier.values != values {
                earlier.issues.push(LineIssue {
                    field: None,
                    message:
                        "Two screenshots show different statistics for this player. Check them."
                            .into(),
                });
            }
            continue;
        }
        lines.push(RecognizedLine {
            screen_name: name.to_owned(),
            player: match_name(name, candidates),
            values,
            issues: line_issues,
            confidence,
        });
    }
    // Problems with the table as a whole, such as a column not found.
    screen
        .issues
        .iter()
        .filter(|issue| {
            !issue.field.rsplit_once('.').is_some_and(|(row, _)| {
                rows.iter()
                    .any(|r| r.get("name").and_then(Value::as_str) == Some(row))
            })
        })
        .map(|issue| sentence(&issue.message))
        .collect()
}

/// The engine's screen entry, without the database's duplicate details.
pub fn screen_entry(screen: &EngineScreen) -> RecognizedScreen {
    let screen_type = match screen.screen_type.as_deref() {
        Some("box_score") => Some(ScreenType::BoxScore),
        Some("passing") => Some(ScreenType::Passing),
        Some("rushing") => Some(ScreenType::Rushing),
        Some("receiving") => Some(ScreenType::Receiving),
        _ => None,
    };
    let problem = match (&screen.error, screen_type) {
        (Some(error), _) => Some(sentence(error)),
        (None, None) if screen.screen_type.as_deref() == Some("schedule") => {
            Some("This is the season schedule. Read it on the Schedule page.".into())
        }
        (None, None) if screen.screen_type.as_deref() == Some("roster") => {
            Some("This is the roster. Read it on the Roster page.".into())
        }
        (None, None) if matches!(screen.screen_type.as_deref(), Some("poll" | "cfp_bracket")) => {
            Some("A Top 25 or playoff bracket screen. Read it on the Rankings page.".into())
        }
        (None, None)
            if screen
                .screen_type
                .as_deref()
                .is_some_and(|t| t.starts_with("team_")) =>
        {
            Some("A season team statistics table. Read it on the Season stats page.".into())
        }
        (None, None) if screen.screen_type.as_deref() == Some("all_americans") => {
            Some("This is an All-Americans list. Read it on the Awards page.".into())
        }
        (None, None)
            if screen
                .screen_type
                .as_deref()
                .is_some_and(|t| t.starts_with("season_")) =>
        {
            Some("A season player statistics table. Read it on the Season stats page.".into())
        }
        (None, None)
            if matches!(
                screen.screen_type.as_deref(),
                Some("defense" | "kick_return" | "punt_return")
            ) =>
        {
            Some(
                "Defense and return statistics aren't recorded for each game yet, so this screen was skipped."
                    .into(),
            )
        }
        (None, None) => Some("Not a post-game statistics screen.".into()),
        _ => None,
    };
    RecognizedScreen {
        name: screen.file.clone(),
        screen_type,
        image_hash: screen.sha256.clone().filter(|h| h.len() == 64),
        problem,
        earlier_game_ids: Vec::new(),
        read_before: false,
        summary: screen.summary.filter(|s| s.values > 0),
    }
}

/// `rush_attempts[left]` → (`rush_attempts`, Some(0)).
fn split_issue_field(field: &str) -> (&str, Option<usize>) {
    match field.split_once('[') {
        Some((name, "left]")) => (name, Some(0)),
        Some((name, "right]")) => (name, Some(1)),
        Some((name, _)) => (name, None),
        None => (field, None),
    }
}

pub(crate) fn camel_case(snake: &str) -> String {
    let mut out = String::with_capacity(snake.len());
    let mut upper = false;
    for c in snake.chars() {
        if c == '_' {
            upper = true;
        } else if upper {
            out.extend(c.to_uppercase());
            upper = false;
        } else {
            out.push(c);
        }
    }
    out
}

/// The engine's lower-case notes as sentences, without its confidence scores.
pub(crate) fn sentence(message: &str) -> String {
    let mut text = message.trim().to_owned();
    if let Some(start) = text.find("low recognition confidence (")
        && let Some(len) = text[start..].find(") for ")
    {
        text.replace_range(start..start + len + ") for ".len(), "not read clearly: ");
    }
    let mut chars = text.chars();
    let mut text: String = match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => return String::new(),
    };
    if !text.ends_with('.') {
        text.push('.');
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn upload(header: Value, data: &[u8]) -> Vec<u8> {
        let mut body = serde_json::to_vec(&header).unwrap();
        body.push(b'\n');
        body.extend_from_slice(data);
        body
    }

    #[test]
    fn an_upload_becomes_the_engines_input() {
        let body = upload(
            json!({ "gameId": 7, "images": [{ "name": " box-1.png ", "size": 3 }, { "name": "", "size": 2 }] }),
            b"abcde",
        );
        let parsed = parse_upload(&body).unwrap();
        assert_eq!((parsed.game_id, parsed.season_id), (Some(7), None));
        assert_eq!(parsed.images[0].name, "box-1.png");
        assert_eq!(parsed.images[1].name, "screenshot");
        let expected = upload(
            json!({ "images": [{ "name": "box-1.png", "size": 3 }, { "name": "screenshot", "size": 2 }] }),
            b"abcde",
        );
        assert_eq!(parsed.engine_input, expected);
    }

    #[test]
    fn a_bad_upload_names_the_screenshots() {
        let short = upload(
            json!({ "gameId": 7, "images": [{ "name": "a", "size": 9 }] }),
            b"abc",
        );
        let none = upload(json!({ "gameId": 7, "images": [] }), b"");
        let huge = upload(
            json!({ "gameId": 7, "images": [{ "name": "a", "size": MAX_SCREENSHOT_BYTES + 1 }] }),
            b"",
        );
        let many: Vec<_> = (0..=MAX_SCREENSHOTS)
            .map(|_| json!({ "name": "a", "size": 0 }))
            .collect();
        let many = upload(json!({ "gameId": 7, "images": many }), b"");
        for body in [b"no newline".to_vec(), short, none, huge, many] {
            match parse_upload(&body).unwrap_err() {
                AppError::Validation { field, message } => {
                    assert_eq!(field, "screenshots");
                    assert!(message.ends_with('.'), "{message}");
                }
                other => panic!("{other:?}"),
            }
        }
    }

    fn engine_box_score() -> EngineBoxScore {
        // BYU (left, away) at Maryland (right, home), as in python/tests/fixtures/expected/sample-01.json.
        serde_json::from_value(json!({
            "screen_type": "box_score",
            "data": {
                "teams": [
                    { "name": "BYU", "short_name": "BYU", "rank": 5, "quarters": [7, 3, 10, 0], "final": 20 },
                    { "name": "MARYLAND", "short_name": "TERPS", "rank": 1, "quarters": [7, 7, 14, null], "final": 56 }
                ],
                "stats": {
                    "score": [20, 56],
                    "first_downs": [8, 28],
                    "yards_per_play": [4.9, 14.5],
                    "rush_attempts": [27, null],
                    "punt_average": [45.7, 0.0],
                    "time_of_possession_seconds": [702, 498]
                }
            },
            "confidence": {
                "stats": { "first_downs": [0.81, 0.99], "rush_attempts": [0.95, null], "punt_average": [1.0, 0.98] },
                "scoreboard": [[0.99, 0.99, 0.99, 0.99, 0.999], [0.97, 0.5672, 0.99, null, 0.99]]
            },
            "issues": [
                { "field": "rush_attempts[right]", "kind": "missing", "message": "no value found for Rushes - Yards - TDs" },
                { "field": "first_downs[left]", "kind": "review", "message": "First Downs: low recognition confidence (0.81) for '8'" },
                { "field": "scoreboard[right]", "kind": "missing", "message": "a period score was not found" },
                { "field": "turnovers", "kind": "review", "message": "screenshots disagree: [0, 2] vs [0, 3]" }
            ]
        }))
        .unwrap()
    }

    #[test]
    fn the_box_score_is_turned_to_the_coachs_side() {
        let (recognized, issues) = box_score_for_game(&engine_box_score(), 1, 9, 100, 200);
        assert_eq!(recognized.team_score, Some(56));
        assert_eq!(recognized.opponent_score, Some(20));
        // Ranks follow the columns: Maryland (#1) on the right is the coach's team.
        assert_eq!(
            (recognized.team_rank, recognized.opponent_rank),
            (Some(1), Some(5))
        );
        assert_eq!(
            recognized.team_periods,
            vec![Some(7), Some(7), Some(14), None]
        );
        assert_eq!(
            recognized.opponent_periods,
            vec![Some(7), Some(3), Some(10), Some(0)]
        );
        assert_eq!((recognized.team.game_id, recognized.team.team_id), (9, 100));
        assert_eq!(recognized.team.first_downs, Some(28));
        assert_eq!(recognized.team.rush_attempts, None);
        assert_eq!(recognized.team.punt_average, Some(0.0));
        assert_eq!(recognized.opponent.team_id, 200);
        assert_eq!(recognized.opponent.first_downs, Some(8));
        assert_eq!(recognized.opponent.punt_average, Some(45.7));
        assert_eq!(recognized.opponent.time_of_possession_seconds, Some(702));
        let ours = &recognized.team_confidence;
        assert_eq!(ours.score, Some(0.99));
        assert_eq!(
            ours.periods,
            vec![Some(0.97), Some(0.5672), Some(0.99), None]
        );
        assert_eq!(ours.stats["firstDowns"], json!(0.99));
        assert!(
            !ours.stats.contains_key("rushAttempts"),
            "no confidence for a value not read"
        );
        assert_eq!(
            recognized.opponent_confidence.stats["firstDowns"],
            json!(0.81)
        );
        assert_eq!(recognized.opponent_confidence.score, Some(0.999));

        assert_eq!(
            issues,
            vec![
                RecognitionIssue {
                    area: "box_score",
                    side: Some(CheckSide::Team),
                    field: Some("rushAttempts".into()),
                    message: "No value found for Rushes - Yards - TDs.".into(),
                },
                RecognitionIssue {
                    area: "box_score",
                    side: Some(CheckSide::Opponent),
                    field: Some("firstDowns".into()),
                    message: "First Downs: not read clearly: '8'.".into(),
                },
                RecognitionIssue {
                    area: "score",
                    side: Some(CheckSide::Team),
                    field: None,
                    message: "A period score was not found.".into(),
                },
                RecognitionIssue {
                    area: "box_score",
                    side: None,
                    field: Some("turnovers".into()),
                    message: "Screenshots disagree: [0, 2] vs [0, 3].".into(),
                },
            ]
        );
    }

    #[test]
    fn team_names_decide_the_columns_before_home_and_away() {
        let (team, opponent) = (100, 200);
        assert_eq!(
            coach_column([None, Some(team)], team, opponent, false),
            (1, None)
        );
        assert_eq!(
            coach_column([Some(opponent), None], team, opponent, false),
            (1, None)
        );
        assert_eq!(
            coach_column([Some(team), Some(opponent)], team, opponent, true),
            (0, None)
        );
        // Unknown names, or names that contradict each other: the away team is on the left.
        let (column, note) = coach_column([None, None], team, opponent, true);
        assert_eq!(column, 1);
        assert!(note.unwrap().ends_with('.'));
        assert_eq!(
            coach_column([Some(team), Some(team)], team, opponent, false).0,
            0
        );
    }

    #[test]
    fn screens_report_what_was_not_read() {
        let screen = |screen_type: Option<&str>, error: Option<&str>| EngineScreen {
            file: "a.png".into(),
            sha256: Some("a".repeat(64)),
            screen_type: screen_type.map(str::to_owned),
            error: error.map(str::to_owned),
            data: Value::Null,
            issues: Vec::new(),
            confidence: Value::Null,
            summary: Some(ScreenSummary {
                values: 30,
                fairly_sure: 2,
                unclear: 1,
            }),
        };
        let box_score = screen_entry(&screen(Some("box_score"), None));
        assert_eq!(box_score.screen_type, Some(ScreenType::BoxScore));
        assert_eq!(box_score.problem, None);
        assert_eq!(box_score.image_hash, Some("a".repeat(64)));
        assert_eq!(box_score.summary.map(|s| s.fairly_sure), Some(2));
        let unknown = screen_entry(&screen(
            Some("unknown"),
            Some("not a recognized post-game statistics screen"),
        ));
        assert_eq!(unknown.screen_type, None);
        assert_eq!(
            unknown.problem.as_deref(),
            Some("Not a recognized post-game statistics screen.")
        );
        let defense = screen_entry(&screen(Some("defense"), None));
        assert_eq!(defense.screen_type, None);
        assert_eq!(
            defense.problem.as_deref(),
            Some(
                "Defense and return statistics aren't recorded for each game yet, so this screen was skipped."
            )
        );
        let unreadable = screen_entry(&screen(None, Some("could not read image: a.png")));
        assert_eq!(
            unreadable.problem.as_deref(),
            Some("Could not read image: a.png.")
        );
    }

    #[test]
    fn engine_output_of_another_version_is_refused() {
        let output = json!({ "schema_version": 5, "screens": [], "box_score": null, "checks": [] });
        assert!(matches!(
            parse_engine_output(output),
            Err(AppError::Unavailable(_))
        ));
        let output =
            json!({ "schema_version": 10, "screens": [], "box_score": null, "checks": [] });
        assert!(parse_engine_output(output).unwrap().box_score.is_none());
    }

    fn player_screen(players: Value, issues: Value) -> EngineScreen {
        // Each value read with 0.99 confidence, except Phenix's yards (0.93).
        let confidence: Vec<Value> = players
            .as_array()
            .unwrap()
            .iter()
            .map(|p| {
                let mut c = Map::new();
                for (k, v) in p.as_object().unwrap() {
                    if v.is_number() {
                        let sure = if p["name"] == "R.Phenix" && k == "yards" {
                            0.93
                        } else {
                            0.99
                        };
                        c.insert(k.clone(), json!(sure));
                    }
                }
                Value::Object(c)
            })
            .collect();
        serde_json::from_value(json!({
            "file": "rushing.png", "sha256": null, "screen_type": "rushing",
            "data": { "team": "MARYLAND", "players": players }, "issues": issues,
            "confidence": { "players": confidence },
            "summary": { "values": 9, "fairly_sure": 1, "unclear": 0, "lowest": 0.93 }
        }))
        .unwrap()
    }

    #[test]
    fn player_rows_become_lines_matched_to_the_roster() {
        let candidates = [
            NameCandidate {
                player_id: 11,
                first_name: Some("Rob"),
                last_name: "Phenix",
                returning: false,
            },
            NameCandidate {
                player_id: 12,
                first_name: Some("Dante"),
                last_name: "Atwell",
                returning: true,
            },
        ];
        let first = player_screen(
            json!([
                { "name": "R.Phenix", "carries": 6, "yards": 79, "average": 13.2, "tds": 1, "fumbles": 0,
                  "broken_tackles": 0, "yards_after_contact": null, "long": 19, "runs_20_plus": 0 },
                { "name": "D.Atwell", "carries": 8, "yards": 63, "average": 7.9, "tds": 0, "fumbles": 0,
                  "broken_tackles": 1, "yards_after_contact": 22, "long": 15, "runs_20_plus": 0 }
            ]),
            json!([
                { "field": "R.Phenix.yards_after_contact", "kind": "missing", "message": "YAC value not found" },
                { "field": "20+", "kind": "review", "message": "unrecognized rushing column '20+'" }
            ]),
        );
        // The table scrolled: Atwell again (same values), then a new name nobody matches.
        let second = player_screen(
            json!([
                { "name": "D.Atwell", "carries": 8, "yards": 63, "average": 7.9, "tds": 0, "fumbles": 0,
                  "broken_tackles": 1, "yards_after_contact": 22, "long": 15, "runs_20_plus": 0 },
                { "name": "Z.Nobody", "carries": 1, "yards": 2, "tds": 0 }
            ]),
            json!([]),
        );
        let (players, issues) = player_lines(
            &[
                (ScreenType::Rushing, &first),
                (ScreenType::Rushing, &second),
            ],
            &candidates,
        );

        let lines = &players.rushing;
        assert_eq!(lines.len(), 3);
        assert_eq!(lines[0].player, NameMatch::Roster { player_id: 11 });
        assert_eq!(lines[0].values["yards"], json!(79));
        assert_eq!(lines[0].values["yardsAfterContact"], Value::Null);
        assert_eq!(lines[0].values["runs20Plus"], json!(0));
        assert_eq!(lines[0].confidence["yards"], json!(0.93));
        assert_eq!(lines[0].confidence["brokenTackles"], json!(0.99));
        assert!(!lines[0].confidence.contains_key("yardsAfterContact"));
        assert!(!lines[0].confidence.contains_key("average"));
        assert!(
            !lines[0].values.contains_key("average"),
            "calculated values are not kept"
        );
        assert_eq!(
            lines[0].issues,
            vec![LineIssue {
                field: Some("yardsAfterContact".into()),
                message: "YAC value not found.".into()
            }]
        );
        assert_eq!(lines[1].player, NameMatch::Returning { player_id: 12 });
        assert!(
            lines[1].issues.is_empty(),
            "the same row twice is not a disagreement"
        );
        assert_eq!(lines[2].player, NameMatch::None);
        assert_eq!(lines[2].values["fumbles"], Value::Null);
        assert_eq!(issues.len(), 1);
        assert_eq!(issues[0].area, "rushing");
        assert_eq!(issues[0].message, "Unrecognized rushing column '20+'.");
    }

    #[test]
    fn rows_that_disagree_across_screenshots_are_flagged() {
        let screen = |yards: i64| {
            player_screen(
                json!([{ "name": "R.Phenix", "carries": 6, "yards": yards }]),
                json!([]),
            )
        };
        let (a, b) = (screen(79), screen(97));
        let (players, _) =
            player_lines(&[(ScreenType::Rushing, &a), (ScreenType::Rushing, &b)], &[]);
        assert_eq!(players.rushing.len(), 1);
        assert_eq!(players.rushing[0].values["yards"], json!(79));
        assert_eq!(players.rushing[0].issues.len(), 1);
    }

    #[test]
    fn names_are_listed_once() {
        let team = EngineTeam {
            name: Some("BYU".into()),
            short_name: Some("byu".into()),
            ..Default::default()
        };
        assert_eq!(team.names(), vec!["BYU"]);
    }
}
