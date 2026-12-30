//! What the recognition engine read from schedule screenshots, turned into
//! rows for the schedule grid.
//!
//! Nothing here is saved. The schedule page fills its grid with these values
//! and the user reviews them before saving, so the usual validation applies.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::calendar::{
    CONFERENCE_CHAMPIONSHIP_WEEK, LAST_REGULAR_SEASON_WEEK, week_kind, week_label,
};
use super::dynasty::Team;
use super::enums::GamePhase;
use super::recognized::{
    EngineIssue, LineIssue, RecognizedScreen, ScreenSummary, camel_case, sentence,
};
use super::schedule::Location;

#[derive(Debug, Deserialize)]
pub struct EngineSchedule {
    pub data: EngineScheduleData,
    #[serde(default)]
    pub issues: Vec<EngineIssue>,
    #[serde(default)]
    pub confidence: EngineScheduleConfidence,
    pub summary: Option<ScreenSummary>,
}

#[derive(Debug, Default, Deserialize)]
pub struct EngineScheduleData {
    /// The team name in the screen's header bar.
    pub team: Option<String>,
    #[serde(default)]
    pub weeks: Vec<EngineWeek>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct EngineWeek {
    /// The week as the screen shows it: "3", "Conf Champ".
    pub label: String,
    /// The app's week number, when the label was recognized.
    pub week: Option<i64>,
    #[serde(default)]
    pub bye: bool,
    /// "home" or "away".
    pub location: Option<String>,
    pub opponent: Option<String>,
    pub team_score: Option<i64>,
    pub opponent_score: Option<i64>,
}

/// How sure the engine is of each value, per week in the order of `weeks`:
/// `{"location": 1.0, "opponent": 0.99, "result": 0.95}`.
#[derive(Debug, Default, Deserialize)]
pub struct EngineScheduleConfidence {
    #[serde(default)]
    pub weeks: Vec<Map<String, Value>>,
}

/// The values read from schedule screenshots for one season.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedSchedule {
    /// One entry per screenshot, in the order given.
    pub screens: Vec<RecognizedScreen>,
    /// The weeks read, in week order. Weeks not shown on any screenshot are left out.
    pub weeks: Vec<RecognizedWeek>,
    /// Problems that don't belong to one week, as sentences.
    pub issues: Vec<String>,
    /// Set when the screenshots seem to show another team's schedule.
    pub team_note: Option<String>,
    /// Whether the season has a Week 15, when the screenshots settle it; see `week_15_shown`.
    pub has_week_15: Option<bool>,
    pub summary: Option<ScreenSummary>,
}

/// One week of the schedule as read.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedWeek {
    pub week: i64,
    pub bye: bool,
    /// The opponent's name as the screen shows it.
    pub opponent_shown: Option<String>,
    /// The dynasty team that name matched, if any.
    pub opponent_id: Option<i64>,
    pub location: Option<Location>,
    /// The final score, from your team's side. None for a game not yet played.
    pub team_score: Option<i64>,
    pub opponent_score: Option<i64>,
    /// Set only when the week's label settles it: the national championship is a playoff game.
    pub phase: Option<GamePhase>,
    /// How sure the engine is of each value, keyed like the grid's fields:
    /// `opponentId`, `location`, `score`.
    pub confidence: Map<String, Value>,
    /// Values to check, keyed like `confidence`.
    pub issues: Vec<LineIssue>,
}

/// Whether a week label is the national championship: "Nat'l Champ", which the engine
/// can read as "Nat'I Champ".
fn is_national_championship(label: &str) -> bool {
    let compact: String = label
        .chars()
        .filter(char::is_ascii_alphabetic)
        .collect::<String>()
        .to_ascii_uppercase();
    matches!(
        compact.as_str(),
        "NATLCHAMP" | "NATICHAMP" | "NATIONALCHAMPIONSHIP"
    )
}

/// The grid field an engine field fills.
fn grid_field(engine_field: &str) -> Option<&'static str> {
    match engine_field {
        "opponent" => Some("opponentId"),
        "location" => Some("location"),
        "result" | "team_score" | "opponent_score" => Some("score"),
        _ => None,
    }
}

/// Turns the engine's schedule into grid rows for `team`'s season.
///
/// `teams_by_name` holds the dynasty team each name on the screenshots matched
/// (the header's team and each opponent), or None when it matched none.
pub fn schedule_for_season(
    schedule: &EngineSchedule,
    team: &Team,
    teams_by_name: &HashMap<String, Option<Team>>,
) -> (Vec<RecognizedWeek>, Vec<String>, Option<String>) {
    let lookup = |name: &str| teams_by_name.get(name).cloned().flatten();
    let mut issues = Vec::new();

    let team_note = match schedule.data.team.as_deref() {
        Some(shown) => match lookup(shown) {
            Some(found) if found.id != team.id => Some(format!(
                "These screenshots show {}'s schedule, not {}'s. Check that you picked the right season.",
                found.school_name, team.school_name
            )),
            Some(_) => None,
            None => Some(format!(
                "The screenshots name the team \"{shown}\", which wasn't recognized. Check that they show {}'s \
                 schedule.",
                team.school_name
            )),
        },
        None => None,
    };

    let mut weeks: Vec<RecognizedWeek> = Vec::new();
    for (index, read) in schedule.data.weeks.iter().enumerate() {
        let Some(week) = read.week.filter(|w| week_kind(*w).is_some()) else {
            issues.push(format!(
                "The week \"{}\" wasn't recognized, so that row was left out.",
                read.label
            ));
            continue;
        };
        if weeks.iter().any(|w| w.week == week) {
            issues.push(format!(
                "{} appears twice on the screenshots; the first one was kept.",
                week_label(week)
            ));
            continue;
        }
        let engine_confidence = schedule.confidence.weeks.get(index);
        let mut confidence = Map::new();
        if let Some(values) = engine_confidence {
            for (name, value) in values {
                if let Some(field) = grid_field(name)
                    && value.is_number()
                {
                    confidence.insert(field.to_owned(), value.clone());
                }
            }
        }
        // The engine names a week's issues "week {label}.{field}".
        let prefix = format!("week {}.", read.label);
        let mut line_issues: Vec<LineIssue> = schedule
            .issues
            .iter()
            .filter_map(|issue| {
                let field = issue.field.strip_prefix(&prefix)?;
                Some(LineIssue {
                    field: grid_field(field)
                        .map(str::to_owned)
                        .or_else(|| (field != "week").then(|| camel_case(field))),
                    message: sentence(&issue.message),
                })
            })
            .collect();

        let mut row = RecognizedWeek {
            week,
            bye: read.bye,
            opponent_shown: None,
            opponent_id: None,
            location: None,
            team_score: None,
            opponent_score: None,
            phase: None,
            confidence,
            issues: Vec::new(),
        };
        if !read.bye {
            row.location = match read.location.as_deref() {
                Some("home") => Some(Location::Home),
                Some("away") => Some(Location::Away),
                _ => None,
            };
            // The national championship ("Nat'l Champ") is the playoff final, at a neutral site,
            // though the screen shows "vs".
            if is_national_championship(&read.label) {
                row.phase = Some(GamePhase::Playoff);
                if row.location == Some(Location::Home) {
                    row.location = Some(Location::Neutral);
                }
            }
            row.team_score = read.team_score;
            row.opponent_score = read.opponent_score;
            if let Some(name) = read
                .opponent
                .as_deref()
                .map(str::trim)
                .filter(|n| !n.is_empty())
            {
                row.opponent_shown = Some(name.to_owned());
                match lookup(name) {
                    Some(found) if found.id == team.id => line_issues.push(LineIssue {
                        field: Some("opponentId".into()),
                        message: format!("The opponent was read as {name}, your own team."),
                    }),
                    Some(found) => row.opponent_id = Some(found.id),
                    None => line_issues.push(LineIssue {
                        field: Some("opponentId".into()),
                        message: format!(
                            "\"{name}\" isn't a team in this dynasty. Pick the opponent, or add the name to \
                             its team on the Teams page."
                        ),
                    }),
                }
            }
        }
        row.issues = line_issues;
        weeks.push(row);
    }
    weeks.sort_by_key(|w| w.week);

    // Problems that are not about one week, such as columns not found.
    for issue in &schedule.issues {
        if !issue.field.starts_with("week ") && issue.field != "team" {
            issues.push(sentence(&issue.message));
        }
    }
    if let Some(issue) = schedule.issues.iter().find(|i| i.field == "team")
        && team_note.is_none()
    {
        issues.push(sentence(&issue.message));
    }
    (weeks, issues, team_note)
}

/// Whether the screenshots show that the season has a Week 15. Some years of the game
/// go from Week 14 straight to the conference championships, so a read that reaches the
/// conference championship without a Week 15 row means the season skips it. A read that
/// stops before then settles nothing.
pub fn week_15_shown(weeks: &[RecognizedWeek]) -> Option<bool> {
    if weeks.iter().any(|w| w.week == LAST_REGULAR_SEASON_WEEK) {
        Some(true)
    } else if weeks.iter().any(|w| w.week == CONFERENCE_CHAMPIONSHIP_WEEK) {
        Some(false)
    } else {
        None
    }
}

/// The names to look up for `schedule_for_season`: the header's team and every opponent.
pub fn names_to_match(schedule: &EngineSchedule) -> Vec<String> {
    let mut names: Vec<String> = schedule
        .data
        .team
        .iter()
        .chain(
            schedule
                .data
                .weeks
                .iter()
                .filter_map(|w| w.opponent.as_ref()),
        )
        .map(|n| n.trim().to_owned())
        .filter(|n| !n.is_empty())
        .collect();
    names.sort();
    names.dedup();
    names
}

#[cfg(test)]
mod tests {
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

    fn engine(json: Value) -> EngineSchedule {
        serde_json::from_value(json).unwrap()
    }

    fn sample() -> EngineSchedule {
        engine(serde_json::json!({
            "data": {"team": "MARYLAND", "weeks": [
                {"label": "0", "week": 0, "bye": true},
                {"label": "1", "week": 1, "bye": false, "location": "home", "opponent": "Florida",
                 "result": "win", "team_score": 49, "opponent_score": 10},
                {"label": "2", "week": 2, "bye": false, "location": "away", "opponent": "Wake Forrest",
                 "result": "win", "team_score": 65, "opponent_score": 17},
                {"label": "14", "week": 14, "bye": false, "location": "home", "opponent": "Miami",
                 "result": null, "team_score": null, "opponent_score": null},
                {"label": "Bowl?", "week": null, "bye": true}
            ]},
            "issues": [
                {"field": "week 1.result", "kind": "review", "message": "result: low recognition confidence (0.80) for 'W 49-10'"}
            ],
            "confidence": {"weeks": [
                {}, {"location": 1.0, "opponent": 0.99, "result": 0.8},
                {"location": 1.0, "opponent": 0.99, "result": 0.99},
                {"location": 1.0, "opponent": 0.99, "result": null}, {}
            ]},
            "summary": {"values": 9, "fairly_sure": 0, "unclear": 1, "lowest": 0.8}
        }))
    }

    fn names() -> HashMap<String, Option<Team>> {
        HashMap::from([
            ("MARYLAND".to_owned(), Some(team(1, "Maryland"))),
            ("Florida".to_owned(), Some(team(2, "Florida"))),
            ("Wake Forrest".to_owned(), None),
            ("Miami".to_owned(), Some(team(3, "Miami"))),
        ])
    }

    #[test]
    fn weeks_become_grid_rows_from_your_side() {
        let (weeks, issues, note) = schedule_for_season(&sample(), &team(1, "Maryland"), &names());
        assert_eq!(note, None);
        assert_eq!(
            weeks.iter().map(|w| w.week).collect::<Vec<_>>(),
            [0, 1, 2, 14]
        );
        assert!(weeks[0].bye && weeks[0].opponent_id.is_none());
        let week1 = &weeks[1];
        assert_eq!(week1.opponent_id, Some(2));
        assert_eq!(week1.location, Some(Location::Home));
        assert_eq!(
            (week1.team_score, week1.opponent_score),
            (Some(49), Some(10))
        );
        assert_eq!(week1.confidence.get("score"), Some(&serde_json::json!(0.8)));
        assert_eq!(week1.issues.len(), 1);
        assert_eq!(week1.issues[0].field.as_deref(), Some("score"));
        assert_eq!(
            week1.issues[0].message,
            "Result: not read clearly: 'W 49-10'."
        );
        // A game not yet played has no score.
        assert_eq!((weeks[3].team_score, weeks[3].opponent_score), (None, None));
        assert_eq!(
            issues,
            ["The week \"Bowl?\" wasn't recognized, so that row was left out."]
        );
    }

    #[test]
    fn an_unknown_opponent_is_flagged_not_guessed() {
        let (weeks, _, _) = schedule_for_season(&sample(), &team(1, "Maryland"), &names());
        let week2 = &weeks[2];
        assert_eq!(week2.opponent_id, None);
        assert_eq!(week2.opponent_shown.as_deref(), Some("Wake Forrest"));
        assert_eq!(week2.issues[0].field.as_deref(), Some("opponentId"));
        assert!(
            week2.issues[0]
                .message
                .contains("isn't a team in this dynasty")
        );
    }

    #[test]
    fn another_teams_schedule_is_pointed_out() {
        let (_, _, note) = schedule_for_season(&sample(), &team(3, "Miami"), &names());
        assert_eq!(
            note.as_deref(),
            Some(
                "These screenshots show Maryland's schedule, not Miami's. Check that you picked the right season."
            )
        );
    }

    #[test]
    fn names_to_match_lists_each_name_once() {
        assert_eq!(
            names_to_match(&sample()),
            ["Florida", "MARYLAND", "Miami", "Wake Forrest"]
        );
    }

    #[test]
    fn the_national_championship_is_a_neutral_site_playoff_game() {
        let schedule = engine(serde_json::json!({
            "data": {"team": "MARYLAND", "weeks": [
                {"label": "Bowl 3", "week": 19, "bye": false, "location": "home", "opponent": "Florida",
                 "result": "win", "team_score": 45, "opponent_score": 16},
                {"label": "Nat'I Champ", "week": 20, "bye": false, "location": "home", "opponent": "Miami",
                 "result": "win", "team_score": 45, "opponent_score": 7}
            ]},
            "issues": [],
            "confidence": {"weeks": [{}, {}]}
        }));
        let (weeks, _, _) = schedule_for_season(&schedule, &team(1, "Maryland"), &names());
        assert_eq!(
            (weeks[0].phase, weeks[0].location),
            (None, Some(Location::Home))
        );
        assert_eq!(
            (weeks[1].phase, weeks[1].location),
            (Some(GamePhase::Playoff), Some(Location::Neutral))
        );
        assert!(is_national_championship("Nat'l Champ"));
        assert!(!is_national_championship("Conf Champ"));
    }

    #[test]
    fn week_15_is_settled_only_by_a_read_that_reaches_the_conference_championship() {
        let read = |labels: &[(&str, i64)]| {
            let weeks: Vec<Value> = labels
                .iter()
                .map(|(label, week)| serde_json::json!({"label": label, "week": week, "bye": true}))
                .collect();
            let confidence: Vec<Value> = labels.iter().map(|_| serde_json::json!({})).collect();
            let schedule = engine(serde_json::json!({
                "data": {"team": "MARYLAND", "weeks": weeks},
                "issues": [],
                "confidence": {"weeks": confidence}
            }));
            let (weeks, _, _) = schedule_for_season(&schedule, &team(1, "Maryland"), &names());
            week_15_shown(&weeks)
        };
        assert_eq!(
            read(&[("14", 14), ("15", 15), ("Conf Champ", 16)]),
            Some(true)
        );
        assert_eq!(
            read(&[("13", 13), ("Conf Champ", 16), ("16", 17)]),
            Some(false)
        );
        assert_eq!(read(&[("0", 0), ("8", 8)]), None);
    }
}
