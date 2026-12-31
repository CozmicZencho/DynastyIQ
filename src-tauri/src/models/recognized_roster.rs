//! What the recognition engine read from roster screenshots, turned into
//! roster rows to review: each player's class, redshirt, position, overall,
//! NIL and dev trait, matched to the players already in the dynasty.
//!
//! The game's Rosters screen (any team, no NIL or DEV) is read the same way;
//! NIL and the dev trait are then left empty, and the Roster page keeps what
//! it already has for them. Another team's roster goes to the Scouting page
//! (`recognized_scouting.rs`).
//!
//! Nothing here is saved. The Roster page shows the rows, the user fixes and
//! picks them, and `save_roster_import` saves them with the usual validation.

use std::collections::HashMap;

use serde::Serialize;
use serde_json::{Map, Value};

use super::dynasty::Team;
use super::enums::{ClassYear, DevTrait};
use super::player::RosterEntryInput;
use super::player_names::{NameCandidate, NameMatch, match_name};
use super::recognized::{
    EngineScreen, LineIssue, RecognizedScreen, camel_case, screen_entry, sentence,
};
use super::recognized_scouting::add_ratings;
use super::scouting::TeamRatings;

/// The engine's screen type for the roster.
pub const ROSTER_SCREEN: &str = "roster";

/// The engine's fields, in the order the screen shows them.
const FIELDS: [&str; 7] = [
    "redshirting",
    "year",
    "redshirted",
    "position",
    "overall",
    "nil",
    "dev_trait",
];

/// The values read from roster screenshots.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedRoster {
    /// One entry per screenshot, in the order given.
    pub screens: Vec<RecognizedScreen>,
    /// One row per player, in screen order; a player on two screenshots is kept once.
    pub players: Vec<RecognizedRosterRow>,
    /// The team's overall, offense and defense ratings from the Rosters screen's title;
    /// a value not read is None (the coach's own roster screen doesn't show them).
    pub ratings: TeamRatings,
    /// How sure the engine is of each rating, keyed like `ratings`.
    pub ratings_confidence: Map<String, Value>,
    /// Notes about a table as a whole, such as a column not found.
    pub issues: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedRosterRow {
    /// The name as the screen shows it, like "G.Leamon".
    pub screen_name: String,
    /// The name split for a new player: the initial as the first name.
    pub first_name: Option<String>,
    pub last_name: String,
    /// Who that is in the dynasty, if it is clear.
    pub player: NameMatch,
    /// The roster entry read. Values not read are empty (or false).
    pub entry: RosterEntryInput,
    /// How sure the engine is of each value read, from 0 to 1, keyed like `entry`
    /// (`classYear` covers the class and "(RS)"), plus `name`.
    pub confidence: Map<String, Value>,
    /// Values to check, by field (keyed like `entry`); `field` is None for the whole row.
    pub issues: Vec<LineIssue>,
}

/// "G.Leamon" → (Some("G"), "Leamon"); "Leamon" → (None, "Leamon").
pub fn split_name(screen_name: &str) -> (Option<String>, String) {
    let name = screen_name.trim();
    if let Some((first, last)) = name.split_once('.') {
        let first = first.trim();
        let last = last.trim();
        if (1..=2).contains(&first.chars().count())
            && first.chars().all(char::is_alphabetic)
            && !last.is_empty()
        {
            return (Some(first.to_owned()), last.to_owned());
        }
    }
    (None, name.to_owned())
}

pub(crate) fn class_year(text: &str) -> Option<ClassYear> {
    ClassYear::ALL
        .into_iter()
        .find(|c| c.abbreviation() == text)
}

fn dev_trait(text: &str) -> Option<DevTrait> {
    serde_json::from_value(Value::String(text.to_owned())).ok()
}

/// The entry field an engine field fills.
fn entry_field(engine_field: &str) -> &'static str {
    match engine_field {
        "year" | "redshirted" => "classYear",
        "redshirting" => "redshirting",
        "position" => "position",
        "overall" => "overall",
        "nil" => "nil",
        "dev_trait" => "devTrait",
        _ => "",
    }
}

/// Turns the roster screenshots into rows for `team`, matched to `candidates`
/// (this season's roster, then last season's returning players). A roster of
/// another team (`teams_by_name` holds the dynasty team each shown name
/// matched) is turned away.
pub fn roster_rows(
    screens: &[EngineScreen],
    team: &Team,
    teams_by_name: &HashMap<String, Option<Team>>,
    candidates: &[NameCandidate],
) -> RecognizedRoster {
    let mut result = RecognizedRoster {
        screens: Vec::with_capacity(screens.len()),
        players: Vec::new(),
        ratings: TeamRatings::default(),
        ratings_confidence: Map::new(),
        issues: Vec::new(),
    };
    for screen in screens {
        let mut entry = screen_entry(screen);
        if screen.screen_type.as_deref() != Some(ROSTER_SCREEN) || screen.error.is_some() {
            if screen.error.is_none() {
                entry.problem = Some(match screen.screen_type.as_deref() {
                    Some("schedule") => {
                        "This is the season schedule. Read it on the Schedule page.".into()
                    }
                    Some(
                        "box_score" | "passing" | "rushing" | "receiving" | "defense"
                        | "kick_return" | "punt_return",
                    ) => "A game screen. Read it on that game's page.".into(),
                    Some(t) if t.starts_with("team_") || t.starts_with("season_") => {
                        "A season statistics table. Read it on the Season stats page.".into()
                    }
                    _ => "Not a roster screen.".into(),
                });
            }
            entry.summary = None;
            result.screens.push(entry);
            continue;
        }
        entry.problem = None;
        let shown = screen.team_shown().and_then(|name| teams_by_name.get(name));
        if let Some(Some(other)) = shown.filter(|t| t.as_ref().is_some_and(|t| t.id != team.id)) {
            entry.problem = Some(format!(
                "Shows {}'s roster. Read other teams' rosters on the Scouting page.",
                other.school_name
            ));
            entry.summary = None;
            result.screens.push(entry);
            continue;
        }
        add_ratings(
            screen,
            &mut result.ratings,
            &mut result.ratings_confidence,
            &mut result.issues,
        );
        for issue in add_rows(screen, candidates, &mut result.players) {
            if !result.issues.contains(&issue) {
                result.issues.push(issue);
            }
        }
        result.screens.push(entry);
    }
    result
}

/// Adds a roster screenshot's rows; returns its notes about the table as a whole.
fn add_rows(
    screen: &EngineScreen,
    candidates: &[NameCandidate],
    rows: &mut Vec<RecognizedRosterRow>,
) -> Vec<String> {
    let read = screen
        .data
        .get("players")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let confidences = screen
        .confidence
        .get("players")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let mut names = Vec::new();
    for (index, row) in read.iter().enumerate() {
        let Some(name) = row
            .get("name")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|n| !n.is_empty())
        else {
            continue;
        };
        names.push(name);
        let text = |field: &str| row.get(field).and_then(Value::as_str);
        let number = |field: &str| row.get(field).and_then(Value::as_i64);
        let flag = |field: &str| row.get(field).and_then(Value::as_bool).unwrap_or(false);
        let entry = RosterEntryInput {
            jersey_number: None,
            class_year: text("year").and_then(class_year),
            redshirting: flag("redshirting"),
            redshirted: flag("redshirted"),
            position: text("position").map(str::to_owned),
            overall: number("overall"),
            nil: number("nil"),
            dev_trait: text("dev_trait").and_then(dev_trait),
        };

        let mut confidence = Map::new();
        if let Some(row_confidence) = confidences.get(index) {
            for field in std::iter::once("name").chain(FIELDS) {
                let key = if field == "name" {
                    "name"
                } else {
                    entry_field(field)
                };
                if let Some(c) = row_confidence.get(field).filter(|c| c.is_number()) {
                    confidence.insert(key.to_owned(), c.clone());
                }
            }
        }
        let issues: Vec<LineIssue> = screen
            .issues
            .iter()
            .filter_map(|issue| {
                let (row_name, field) = issue.field.rsplit_once('.')?;
                (row_name == name).then(|| LineIssue {
                    field: Some(entry_field(field))
                        .filter(|f| !f.is_empty())
                        .map(str::to_owned)
                        .or_else(|| (field == "name").then(|| camel_case(field))),
                    message: sentence(&issue.message),
                })
            })
            .collect();

        if let Some(earlier) = rows
            .iter_mut()
            .find(|r| r.screen_name.eq_ignore_ascii_case(name))
        {
            if earlier.entry != entry {
                earlier.issues.push(LineIssue {
                    field: None,
                    message: "Two screenshots show different values for this player. Check them."
                        .into(),
                });
            }
            continue;
        }
        let (first_name, last_name) = split_name(name);
        rows.push(RecognizedRosterRow {
            screen_name: name.to_owned(),
            first_name,
            last_name,
            player: match_name(name, candidates),
            entry,
            confidence,
            issues,
        });
    }
    screen
        .issues
        .iter()
        .filter(|issue| {
            !issue
                .field
                .rsplit_once('.')
                .is_some_and(|(row, _)| names.contains(&row))
        })
        .map(|issue| sentence(&issue.message))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn team(id: i64, name: &str) -> Team {
        Team {
            id,
            dynasty_id: 1,
            school_name: name.into(),
            nickname: None,
            abbreviation: None,
            conference: None,
            fcs: false,
            replaced_school: None,
        }
    }

    fn screen(data: Value, confidence: Value, issues: Value) -> EngineScreen {
        serde_json::from_value(json!({
            "file": "roster.png", "sha256": null, "screen_type": "roster", "error": null,
            "data": data, "issues": issues, "confidence": confidence,
            "summary": {"values": 6, "fairly_sure": 0, "unclear": 0}
        }))
        .unwrap()
    }

    fn leamon() -> Value {
        json!({"name": "G.Leamon", "redshirting": false, "year": "SR", "redshirted": true, "position": "WR",
               "overall": 86, "nil": 70, "dev_trait": "star"})
    }

    #[test]
    fn rows_are_read_matched_and_kept_once() {
        let vt = team(1, "Virginia Tech");
        let first = screen(
            json!({"team": "VIRGINIA TECH", "players": [leamon(),
                {"name": "J.Oluwatimi", "redshirting": false, "year": "FR", "redshirted": false,
                 "position": "FS", "overall": 57, "nil": 0, "dev_trait": null}]}),
            json!({"players": [
                {"name": 1.0, "year": 1.0, "position": 1.0, "overall": 1.0, "nil": 1.0, "dev_trait": 1.0,
                 "redshirting": null},
                {"name": 0.95, "year": 1.0, "position": 1.0, "overall": 1.0, "nil": 1.0, "dev_trait": null}]}),
            json!([{"field": "J.Oluwatimi.dev_trait", "message": "DEV: the dev trait icon wasn't recognized"}]),
        );
        let mut changed = leamon();
        changed["overall"] = json!(87);
        let second = screen(
            json!({"team": "VIRGINIA TECH", "players": [changed]}),
            json!({"players": [{}]}),
            json!([]),
        );
        let teams = HashMap::from([("VIRGINIA TECH".to_owned(), Some(vt.clone()))]);
        let candidates = [NameCandidate {
            player_id: 7,
            first_name: Some("Gerald"),
            last_name: "Leamon",
            returning: true,
        }];
        let read = roster_rows(&[first, second], &vt, &teams, &candidates);

        assert_eq!(read.players.len(), 2);
        let leamon = &read.players[0];
        assert_eq!(leamon.player, NameMatch::Returning { player_id: 7 });
        assert_eq!(
            leamon.entry,
            RosterEntryInput {
                class_year: Some(ClassYear::Sr),
                redshirted: true,
                position: Some("WR".into()),
                overall: Some(86),
                nil: Some(70),
                dev_trait: Some(DevTrait::Star),
                ..Default::default()
            }
        );
        assert_eq!(leamon.confidence["classYear"], json!(1.0));
        assert_eq!(leamon.confidence["devTrait"], json!(1.0));
        assert!(!leamon.confidence.contains_key("redshirting"));
        // The second screenshot disagreed.
        assert_eq!(leamon.issues.len(), 1);

        let new = &read.players[1];
        assert_eq!(new.player, NameMatch::None);
        assert_eq!(
            (new.first_name.as_deref(), new.last_name.as_str()),
            (Some("J"), "Oluwatimi")
        );
        assert_eq!(new.entry.dev_trait, None);
        assert_eq!(
            new.issues,
            [LineIssue {
                field: Some("devTrait".into()),
                message: "DEV: the dev trait icon wasn't recognized.".into(),
            }]
        );
        assert!(read.screens.iter().all(|s| s.problem.is_none()));
    }

    #[test]
    fn another_teams_roster_and_other_screens_are_turned_away() {
        let vt = team(1, "Virginia Tech");
        let teams = HashMap::from([("MARYLAND".to_owned(), Some(team(2, "Maryland")))]);
        let other = screen(
            json!({"team": "MARYLAND", "players": [leamon()]}),
            json!({}),
            json!([]),
        );
        let mut schedule = screen(json!({}), json!({}), json!([]));
        schedule.screen_type = Some("schedule".into());
        let read = roster_rows(&[other, schedule], &vt, &teams, &[]);
        assert!(read.players.is_empty());
        assert_eq!(
            read.screens[0].problem.as_deref(),
            Some("Shows Maryland's roster. Read other teams' rosters on the Scouting page.")
        );
        assert_eq!(
            read.screens[1].problem.as_deref(),
            Some("This is the season schedule. Read it on the Schedule page.")
        );
    }

    #[test]
    fn names_split_into_initial_and_last_name() {
        assert_eq!(split_name("G.Leamon"), (Some("G".into()), "Leamon".into()));
        assert_eq!(split_name("Leamon"), (None, "Leamon".into()));
    }
}
