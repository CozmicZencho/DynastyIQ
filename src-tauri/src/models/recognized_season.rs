//! What the recognition engine read from the season statistics tables, turned
//! into your team's season totals: the team tables (Offense, Defense,
//! Turnovers) and the player tables (Passing, Rushing, Receiving, Defense).
//!
//! The team tables list many teams; only your team's row is used (other teams'
//! statistics are v2.0). Player tables of another team are turned away. Nothing
//! here is saved: the Season page fills its forms with these values and the
//! user reviews them before saving.

use std::collections::HashMap;

use serde::Serialize;
use serde_json::{Map, Value};

use super::dynasty::Team;
use super::player_names::NameCandidate;
use super::recognized::{
    EngineScreen, LOW_CONFIDENCE, LineIssue, REVIEW_CONFIDENCE, RecognizedLine, RecognizedScreen,
    ScreenSummary, add_lines, camel_case, screen_entry, sentence,
};
use super::season_players::SEASON_CATEGORIES;

/// The engine's screen types for the season team tables.
pub const TEAM_TABLES: [&str; 3] = ["team_offense", "team_defense", "team_turnovers"];

/// The fields kept from each table (snake_case, as the engine names them). The
/// rest of each table is calculated by the game and only cross-checked.
const KEPT: [&str; 17] = [
    "games",
    "points",
    "total_yards",
    "pass_yards",
    "pass_tds",
    "rush_yards",
    "rush_tds",
    "first_downs",
    "points_allowed",
    "yards_allowed",
    "pass_yards_allowed",
    "rush_yards_allowed",
    "sacks",
    "interceptions_thrown",
    "fumbles_lost",
    "interceptions",
    "fumbles_recovered",
];

/// Your team's season totals as read, keyed like `TeamSeasonStats` in camelCase.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedSeasonTotals {
    /// One entry per screenshot, in the order given.
    pub screens: Vec<RecognizedScreen>,
    /// The values read; a value not read is left out.
    pub stats: Map<String, Value>,
    /// How sure the engine is of each value, from 0 to 1, keyed like `stats`.
    pub confidence: Map<String, Value>,
    /// Values to check; `field` is None for a note about the row as a whole.
    pub issues: Vec<LineIssue>,
    /// Your players' rows from the season player tables, matched to the roster.
    pub players: RecognizedSeasonPlayers,
}

/// Player rows by category, keyed like `SeasonPlayerLine` values.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct RecognizedSeasonPlayers {
    pub passing: Vec<RecognizedLine>,
    pub rushing: Vec<RecognizedLine>,
    pub receiving: Vec<RecognizedLine>,
    pub defense: Vec<RecognizedLine>,
}

impl RecognizedSeasonPlayers {
    fn category_mut(&mut self, name: &str) -> &mut Vec<RecognizedLine> {
        match name {
            "passing" => &mut self.passing,
            "rushing" => &mut self.rushing,
            "receiving" => &mut self.receiving,
            _ => &mut self.defense,
        }
    }
}

/// The table name for messages.
fn table_label(screen_type: &str) -> &'static str {
    match screen_type {
        "team_offense" => "Offense",
        "team_defense" => "Defense",
        _ => "Turnovers",
    }
}

/// Whether a name on the table is `team`: the name matched it in the dynasty's
/// teams (`teams_by_name`), or it is the school name itself.
fn is_team(name: &str, team: &Team, teams_by_name: &HashMap<String, Option<Team>>) -> bool {
    match teams_by_name.get(name) {
        Some(Some(found)) => found.id == team.id,
        _ => name.eq_ignore_ascii_case(&team.school_name),
    }
}

/// Whether the engine's screen type is a season player table.
pub fn is_player_table(screen_type: &str) -> bool {
    SEASON_CATEGORIES
        .iter()
        .any(|c| c.screen_type == screen_type)
}

/// The names to look up for `totals_for_team`: every team table row's name and
/// the team each player table shows.
pub fn names_to_match(screens: &[&EngineScreen]) -> Vec<String> {
    let mut names: Vec<String> = screens
        .iter()
        .flat_map(|s| rows(s).iter().filter_map(|r| row_name(r)))
        .chain(screens.iter().filter_map(|s| s.team_shown()))
        .map(str::to_owned)
        .collect();
    names.sort();
    names.dedup();
    names
}

fn rows(screen: &EngineScreen) -> &[Value] {
    screen
        .data
        .get("teams")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[])
}

fn row_name(row: &Value) -> Option<&str> {
    row.get("name")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|n| !n.is_empty())
}

/// Picks `team`'s row from each team table and joins them into one set of
/// totals, and matches the player tables' rows to the roster (`candidates`).
///
/// A value shown on two screenshots (games played is on every table, and a
/// table that scrolls repeats columns or rows) keeps the first reading; if they
/// disagree, that is pointed out.
pub fn totals_for_team(
    screens: &[EngineScreen],
    team: &Team,
    teams_by_name: &HashMap<String, Option<Team>>,
    candidates: &[NameCandidate],
) -> RecognizedSeasonTotals {
    let mut result = RecognizedSeasonTotals {
        screens: Vec::with_capacity(screens.len()),
        stats: Map::new(),
        confidence: Map::new(),
        issues: Vec::new(),
        players: RecognizedSeasonPlayers::default(),
    };
    for screen in screens {
        let mut entry = screen_entry(screen);
        let screen_type = screen.screen_type.as_deref().unwrap_or("");
        if let Some(category) = SEASON_CATEGORIES
            .iter()
            .find(|c| c.screen_type == screen_type)
            && screen.error.is_none()
        {
            entry.problem = None;
            let shown = screen.team_shown().and_then(|name| teams_by_name.get(name));
            if super::recognized_leaders::is_national(screen) {
                entry.problem = Some(
                    "This is a national leaders table. Read it on the Season stats page's National leaders tab."
                        .into(),
                );
                entry.summary = None;
            } else if let Some(Some(other)) =
                shown.filter(|t| t.as_ref().is_some_and(|t| t.id != team.id))
            {
                entry.problem = Some(format!(
                    "Shows {}'s players. Only {}'s player statistics are recorded.",
                    other.school_name, team.school_name
                ));
                entry.summary = None;
            } else {
                let fields: Vec<&str> = category.columns.iter().map(|c| c.field).collect();
                let label = sentence(category.name);
                let label = label.trim_end_matches('.');
                for message in add_lines(
                    screen,
                    &fields,
                    candidates,
                    result.players.category_mut(category.name),
                ) {
                    result.issues.push(LineIssue {
                        field: None,
                        message: format!("{label}: {message}"),
                    });
                }
            }
            result.screens.push(entry);
            continue;
        }
        if !TEAM_TABLES.contains(&screen_type) {
            if entry.problem.is_none() || screen.error.is_none() {
                entry.problem = Some(match screen_type {
                    "schedule" => {
                        "This is the season schedule. Read it on the Schedule page.".into()
                    }
                    "box_score" | "passing" | "rushing" | "receiving" | "defense"
                    | "kick_return" | "punt_return" => {
                        "A game screen. Read it on that game's page.".into()
                    }
                    "roster" => "This is the roster. Read it on the Roster page.".into(),
                    _ => "Not a season statistics table.".into(),
                });
            }
            entry.summary = None;
            result.screens.push(entry);
            continue;
        }
        entry.problem = None;
        entry.summary = None;
        let label = table_label(screen_type);
        let confidences = screen
            .confidence
            .get("teams")
            .and_then(Value::as_array)
            .map(Vec::as_slice)
            .unwrap_or(&[]);
        let found = rows(screen)
            .iter()
            .enumerate()
            .find(|(_, row)| row_name(row).is_some_and(|n| is_team(n, team, teams_by_name)));
        let Some((index, row)) = found else {
            entry.problem = Some(format!(
                "{}'s row isn't on this screenshot. Scroll the table until it shows, then take the screenshot \
                 again.",
                team.school_name
            ));
            result.screens.push(entry);
            continue;
        };
        let name = row_name(row).unwrap_or_default();
        let row_confidence = confidences.get(index);

        let mut summary = ScreenSummary::default();
        for field in KEPT {
            let Some(value) = row.get(field).filter(|v| v.is_number()) else {
                continue;
            };
            let key = camel_case(field);
            let confidence = row_confidence
                .and_then(|c| c.get(field))
                .and_then(Value::as_f64);
            if let Some(c) = confidence {
                summary.values += 1;
                if c < LOW_CONFIDENCE {
                    summary.unclear += 1;
                } else if c < REVIEW_CONFIDENCE {
                    summary.fairly_sure += 1;
                }
            }
            match result.stats.get(&key) {
                None => {
                    result.stats.insert(key.clone(), value.clone());
                    if let Some(c) = confidence {
                        result.confidence.insert(key, Value::from(c));
                    }
                }
                Some(earlier) if earlier.as_f64() != value.as_f64() => {
                    result.issues.push(LineIssue {
                        field: Some(key),
                        message: format!(
                            "The {label} table shows {value}, but another screenshot shows {earlier}."
                        ),
                    });
                }
                Some(_) => {}
            }
        }
        entry.summary = Some(summary).filter(|s| s.values > 0);

        // The engine names a row's issues "{name}.{field}". Issues about values the game
        // calculates only matter when they are a check (a total that doesn't add up).
        let prefix = format!("{name}.");
        for issue in &screen.issues {
            let Some(field) = issue.field.strip_prefix(&prefix) else {
                continue;
            };
            let kept = KEPT.contains(&field);
            let check = issue.message.contains("should be") || issue.message.contains(" over ");
            if !kept && !check {
                continue;
            }
            let issue = LineIssue {
                field: kept.then(|| camel_case(field)),
                message: format!("{label}: {}", sentence(&issue.message)),
            };
            if !result.issues.contains(&issue) {
                result.issues.push(issue);
            }
        }
        result.screens.push(entry);
    }
    result
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn team(id: i64, school: &str) -> Team {
        Team {
            id,
            dynasty_id: 1,
            school_name: school.into(),
            nickname: None,
            abbreviation: None,
            conference: None,
            fcs: false,
            replaced_school: None,
        }
    }

    fn screen(screen_type: &str, rows: Value, confidence: Value, issues: Value) -> EngineScreen {
        serde_json::from_value(json!({
            "file": format!("{screen_type}.png"),
            "sha256": "a".repeat(64),
            "screen_type": screen_type,
            "data": {"scope": "NATIONAL", "teams": rows},
            "issues": issues,
            "confidence": {"teams": confidence},
        }))
        .unwrap()
    }

    fn names() -> HashMap<String, Option<Team>> {
        HashMap::from([
            ("Maryland".to_owned(), Some(team(1, "Maryland"))),
            ("SMU".to_owned(), Some(team(2, "SMU"))),
        ])
    }

    fn offense() -> EngineScreen {
        screen(
            "team_offense",
            json!([
                {"name": "SMU", "rank": 5, "games": 10, "points": 484, "points_per_game": 48.4},
                {"name": "Maryland", "rank": 2, "games": 11, "points": 739, "points_per_game": 67.2,
                 "pass_yards": 2967}
            ]),
            json!([
                {"games": 0.99, "points": 0.99, "points_per_game": 0.99},
                {"games": 0.99, "points": 0.95, "points_per_game": 0.5, "pass_yards": 0.8}
            ]),
            json!([
                {"field": "SMU.points", "kind": "review", "message": "PTS: low recognition confidence (0.80) for '484'"},
                {"field": "Maryland.pass_yards", "kind": "review", "message": "PASS: low recognition confidence (0.80) for '2,967'"},
                {"field": "Maryland.points_per_game", "kind": "review", "message": "PPG: low recognition confidence (0.50) for '67.2'"}
            ]),
        )
    }

    fn turnovers(games: i64) -> EngineScreen {
        screen(
            "team_turnovers",
            json!([
                {"name": "Maryland", "rank": 2, "games": games, "takeaways": 17, "interceptions": 10,
                 "fumbles_recovered": 6}
            ]),
            json!([{"games": 1.0, "takeaways": 1.0, "interceptions": 1.0, "fumbles_recovered": 1.0}]),
            json!([
                {"field": "Maryland.takeaways", "kind": "review",
                 "message": "takeaways should be interceptions plus fumbles recovered (17 shown, 16 added up)"}
            ]),
        )
    }

    #[test]
    fn your_row_is_picked_and_calculated_values_are_left_out() {
        let read = totals_for_team(
            &[offense(), turnovers(11)],
            &team(1, "Maryland"),
            &names(),
            &[],
        );
        assert_eq!(
            Value::Object(read.stats.clone()),
            json!({"games": 11, "points": 739, "passYards": 2967, "interceptions": 10, "fumblesRecovered": 6})
        );
        assert_eq!(read.confidence.get("points"), Some(&json!(0.95)));
        // Other teams' issues and issues about calculated values are left out; checks stay.
        assert_eq!(
            read.issues,
            [
                LineIssue {
                    field: Some("passYards".into()),
                    message: "Offense: PASS: not read clearly: '2,967'.".into()
                },
                LineIssue {
                    field: None,
                    message: "Turnovers: Takeaways should be interceptions plus fumbles recovered (17 shown, 16 \
                              added up)."
                        .into()
                },
            ]
        );
        let summary = read.screens[0].summary.unwrap();
        assert_eq!(
            (summary.values, summary.fairly_sure, summary.unclear),
            (3, 1, 1)
        );
    }

    #[test]
    fn values_that_disagree_across_tables_are_pointed_out() {
        let read = totals_for_team(
            &[offense(), turnovers(12)],
            &team(1, "Maryland"),
            &names(),
            &[],
        );
        assert_eq!(read.stats.get("games"), Some(&json!(11)));
        assert!(
            read.issues
                .iter()
                .any(|i| i.field.as_deref() == Some("games")
                    && i.message
                        == "The Turnovers table shows 12, but another screenshot shows 11.")
        );
    }

    #[test]
    fn a_table_without_your_row_says_so() {
        let read = totals_for_team(&[offense()], &team(3, "Iowa"), &names(), &[]);
        assert!(read.stats.is_empty());
        assert_eq!(
            read.screens[0].problem.as_deref(),
            Some(
                "Iowa's row isn't on this screenshot. Scroll the table until it shows, then take the screenshot again."
            )
        );
    }

    #[test]
    fn names_to_match_lists_each_row_once() {
        assert_eq!(
            names_to_match(&[&offense(), &turnovers(11)]),
            ["Maryland", "SMU"]
        );
    }
}
