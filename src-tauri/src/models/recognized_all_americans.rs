//! What the recognition engine read from All-Americans screenshots, turned
//! into lists to review: one per scope (National or a conference) and team,
//! with scrolled screenshots of the same list joined. Only the coach's team's
//! players are kept: each school is matched to the dynasty's teams, other
//! schools' players are left out, and a school that matched nothing is
//! flagged for the user to keep or remove.
//!
//! Nothing here is saved. The Awards page shows the lists, the user fixes them,
//! and `save_all_american_list` saves each with the usual validation.

use std::collections::HashMap;

use serde::Serialize;
use serde_json::{Map, Value};

use super::all_americans::{AllAmericanRowInput, AllAmericanTeam, position_rank, scope_name};
use super::dynasty::Team;
use super::enums::ClassYear;
use super::recognized::{
    EngineScreen, LineIssue, RecognizedScreen, camel_case, screen_entry, sentence,
};

/// The engine's screen type for an All-Americans list.
pub const ALL_AMERICANS_SCREEN: &str = "all_americans";

/// The values read from All-Americans screenshots.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedAllAmericans {
    /// One entry per screenshot, in the order given.
    pub screens: Vec<RecognizedScreen>,
    /// One per list shown, in the order first seen.
    pub lists: Vec<RecognizedAllAmericanList>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedAllAmericanList {
    /// "National" or a conference as the app names it; None when not read.
    pub scope: Option<String>,
    /// The scope as the screen showed it.
    pub scope_shown: Option<String>,
    /// None when the team label wasn't read.
    pub team: Option<AllAmericanTeam>,
    /// Rows in the game's position order; a player on two screenshots is kept once.
    pub rows: Vec<RecognizedAllAmericanRow>,
    /// Notes about the list as a whole, such as a faded row.
    pub issues: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedAllAmericanRow {
    pub row: AllAmericanRowInput,
    /// The school as the screen showed it.
    pub school_shown: Option<String>,
    /// The school shown didn't match any team, so it may not be the coach's player.
    pub school_unmatched: bool,
    /// How sure the engine is of each value read, from 0 to 1, keyed like `row`
    /// (`classYear` covers the class and "(RS)", `school` the school's name).
    pub confidence: Map<String, Value>,
    /// Values to check, by field (keyed like `row`); `field` is None for the whole row.
    pub issues: Vec<LineIssue>,
}

/// The row field an engine field fills.
fn row_field(engine_field: &str) -> &'static str {
    match engine_field {
        "position" => "position",
        "name" => "name",
        "school" => "school",
        "rank" => "rank",
        "year" | "redshirted" => "classYear",
        _ => "",
    }
}

fn class_year(text: &str) -> Option<ClassYear> {
    ClassYear::ALL
        .into_iter()
        .find(|c| c.abbreviation() == text)
}

/// Turns All-Americans screenshots into lists of `team`'s players (the
/// coach's team this season). `schools` holds the dynasty team each school
/// name shown matched (None when none did).
pub fn all_american_lists(
    screens: &[EngineScreen],
    schools: &HashMap<String, Option<Team>>,
    team: &Team,
) -> RecognizedAllAmericans {
    let mut result = RecognizedAllAmericans {
        screens: Vec::with_capacity(screens.len()),
        lists: Vec::new(),
    };
    for screen in screens {
        let mut entry = screen_entry(screen);
        if screen.screen_type.as_deref() != Some(ALL_AMERICANS_SCREEN) || screen.error.is_some() {
            if screen.error.is_none() && entry.problem.is_none() {
                entry.problem = Some("A game screen. Read it on that game's page.".into());
            }
            if screen.error.is_none()
                && entry
                    .problem
                    .as_deref()
                    .is_some_and(|p| p.starts_with("Not a post-game"))
            {
                entry.problem = Some("Not an All-Americans screen.".into());
            }
            entry.summary = None;
            result.screens.push(entry);
            continue;
        }
        entry.problem = None;
        let text = |key: &str| {
            screen
                .data
                .get(key)
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
        };
        let scope_shown = text("scope").map(str::to_owned);
        let scope = scope_shown
            .as_deref()
            .and_then(scope_name)
            .map(str::to_owned);
        let list_team = text("team").and_then(AllAmericanTeam::from_engine);
        let index = match result.lists.iter().position(|l| {
            l.team == list_team
                && match (&l.scope, &scope) {
                    (Some(a), Some(b)) => a == b,
                    _ => l.scope_shown == scope_shown,
                }
        }) {
            Some(index) => index,
            None => {
                let mut issues = Vec::new();
                if scope_shown.is_some() && scope.is_none() {
                    issues.push(format!(
                        "\"{}\" isn't National or a conference. Choose the list's scope.",
                        scope_shown.as_deref().unwrap_or_default()
                    ));
                }
                result.lists.push(RecognizedAllAmericanList {
                    scope: scope.clone(),
                    scope_shown: scope_shown.clone(),
                    team: list_team,
                    rows: Vec::new(),
                    issues,
                });
                result.lists.len() - 1
            }
        };
        let list = &mut result.lists[index];
        let notes = add_rows(screen, schools, team, &mut list.rows);
        for note in notes {
            if !list.issues.contains(&note) {
                list.issues.push(note);
            }
        }
        result.screens.push(entry);
    }
    for list in &mut result.lists {
        list.rows.sort_by_key(|r| position_rank(&r.row.position));
        if list.rows.is_empty() {
            list.issues.push(format!(
                "None of {}'s players are on this list.",
                team.school_name
            ));
        }
    }
    result
}

/// Adds a screenshot's rows to a list; returns its notes about the list as a whole.
fn add_rows(
    screen: &EngineScreen,
    schools: &HashMap<String, Option<Team>>,
    team: &Team,
    rows: &mut Vec<RecognizedAllAmericanRow>,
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
    let mut others = 0;
    for (index, player) in read.iter().enumerate() {
        let Some(name) = player
            .get("name")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|n| !n.is_empty())
        else {
            continue;
        };
        names.push(name);
        let text = |field: &str| {
            player
                .get(field)
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
        };
        let school_shown = text("school").map(str::to_owned);
        let school = school_shown
            .as_deref()
            .and_then(|s| schools.get(s).cloned().flatten());
        if school.as_ref().is_some_and(|s| s.id != team.id) {
            // Another school's player: not kept.
            others += 1;
            continue;
        }
        let row = AllAmericanRowInput {
            position: text("position").unwrap_or_default().to_owned(),
            name: name.to_owned(),
            rank: player.get("rank").and_then(Value::as_i64),
            class_year: text("year").and_then(class_year),
            redshirted: player
                .get("redshirted")
                .and_then(Value::as_bool)
                .unwrap_or(false),
        };

        let mut confidence = Map::new();
        if let Some(read_confidence) = confidences.get(index) {
            for field in ["name", "position", "school", "rank", "year"] {
                if let Some(c) = read_confidence.get(field).filter(|c| c.is_number()) {
                    confidence.insert(row_field(field).to_owned(), c.clone());
                }
            }
        }
        let mut issues: Vec<LineIssue> = screen
            .issues
            .iter()
            .filter_map(|issue| {
                let (row_name, field) = issue.field.rsplit_once('.')?;
                (row_name == name).then(|| LineIssue {
                    field: Some(row_field(field))
                        .filter(|f| !f.is_empty())
                        .map(str::to_owned)
                        .or_else(|| Some(camel_case(field))),
                    message: sentence(&issue.message),
                })
            })
            .collect();
        if let Some(shown) = &school_shown
            && school.is_none()
        {
            issues.push(LineIssue {
                field: None,
                message: format!(
                    "The school \"{shown}\" didn't match a team. Remove this player unless they play for {}.",
                    team.school_name
                ),
            });
        }

        if let Some(earlier) = rows
            .iter_mut()
            .find(|r| r.row.name.eq_ignore_ascii_case(name) && r.row.position == row.position)
        {
            if earlier.row != row {
                earlier.issues.push(LineIssue {
                    field: None,
                    message: "Two screenshots show different values for this player. Check them."
                        .into(),
                });
            }
            continue;
        }
        rows.push(RecognizedAllAmericanRow {
            school_unmatched: school.is_none(),
            row,
            school_shown,
            confidence,
            issues,
        });
    }
    let faded = screen
        .data
        .get("faded_rows")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    screen
        .issues
        .iter()
        .filter(|issue| {
            !issue
                .field
                .rsplit_once('.')
                .is_some_and(|(row, _)| names.contains(&row))
                && issue.field != "rows"
        })
        .map(|issue| sentence(&issue.message))
        .chain((others > 0).then(|| {
            format!(
                "{}: {others} player{} from other schools left out; only {}'s players are kept.",
                screen.file,
                if others > 1 { "s" } else { "" },
                team.school_name,
            )
        }))
        .chain((faded > 0).then(|| {
            format!(
                "{}: {faded} faded row{} (the list was still scrolling) couldn't be read. Add a screenshot that shows {} clearly, or add the player by hand.",
                screen.file,
                if faded > 1 { "s" } else { "" },
                if faded > 1 { "them" } else { "it" },
            )
        }))
        .collect()
}

/// The school names the screenshots show, to match against the dynasty's teams.
pub fn school_names(screens: &[EngineScreen]) -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    for screen in screens {
        if screen.screen_type.as_deref() != Some(ALL_AMERICANS_SCREEN) {
            continue;
        }
        let players = screen.data.get("players").and_then(Value::as_array);
        for player in players.into_iter().flatten() {
            if let Some(school) = player.get("school").and_then(Value::as_str)
                && !names.iter().any(|n| n == school)
            {
                names.push(school.to_owned());
            }
        }
    }
    names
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

    fn screen(file: &str, data: Value, confidence: Value, issues: Value) -> EngineScreen {
        serde_json::from_value(json!({
            "file": file, "sha256": null, "screen_type": "all_americans", "error": null,
            "data": data, "issues": issues, "confidence": confidence,
            "summary": {"values": 6, "fairly_sure": 0, "unclear": 0}
        }))
        .unwrap()
    }

    fn player(
        position: &str,
        name: &str,
        school: &str,
        rank: Option<i64>,
        year: &str,
        rs: bool,
    ) -> Value {
        json!({"position": position, "name": name, "school": school, "rank": rank, "year": year,
               "redshirted": rs})
    }

    #[test]
    fn scrolled_screenshots_join_into_one_list_of_your_players() {
        let maryland = team(1, "Maryland");
        let schools = HashMap::from([
            ("Maryland".to_owned(), Some(maryland.clone())),
            ("SMU".to_owned(), Some(team(2, "SMU"))),
            ("Mryland".to_owned(), None),
        ]);
        // The first screenshot was taken while the list scrolled: its first row is faded.
        let faded = screen(
            "faded.png",
            json!({"scope": "NATIONAL", "team": "first", "faded_rows": 1,
                   "players": [player("HB", "JaMichael Savage", "SMU", Some(4), "JR", false),
                               player("HB", "George Godleveske", "Maryland", Some(1), "SR", false)]}),
            json!({"players": [{}, {"name": 1.0, "position": 0.98, "school": 0.9, "rank": 0.9, "year": 1.0}]}),
            json!([{"field": "rows", "message": "1 faded row could not be read"}]),
        );
        let full = screen(
            "full.png",
            json!({"scope": "NATIONAL", "team": "first", "faded_rows": 0,
                   "players": [player("QB", "Alex Lopez", "Maryland", Some(1), "FR", true),
                               player("HB", "JaMichael Savage", "SMU", Some(4), "JR", false),
                               player("HB", "George Godleveske", "Maryland", Some(1), "SR", false),
                               player("RT", "Tim Hutton", "Mryland", Some(1), "SR", true)]}),
            json!({"players": [{"name": 1.0}, {}, {}, {}]}),
            json!([{"field": "Alex Lopez.position", "message": "POS: low recognition confidence (0.84) for 'QB'"}]),
        );
        let read = all_american_lists(&[faded, full], &schools, &maryland);

        assert_eq!(read.lists.len(), 1);
        let list = &read.lists[0];
        assert_eq!(list.scope.as_deref(), Some("National"));
        assert_eq!(list.team, Some(AllAmericanTeam::First));
        let names: Vec<_> = list.rows.iter().map(|r| r.row.name.as_str()).collect();
        // Back in the game's order, each player once; SMU's player is left out.
        assert_eq!(names, ["Alex Lopez", "George Godleveske", "Tim Hutton"]);
        let lopez = &list.rows[0];
        assert_eq!(
            lopez.row,
            AllAmericanRowInput {
                position: "QB".into(),
                name: "Alex Lopez".into(),
                rank: Some(1),
                class_year: Some(ClassYear::Fr),
                redshirted: true,
            }
        );
        assert_eq!(lopez.issues[0].field.as_deref(), Some("position"));
        assert_eq!(lopez.issues[0].message, "POS: not read clearly: 'QB'.");
        assert_eq!(list.rows[1].confidence["school"], json!(0.9));
        // A school that matched nothing is kept, flagged.
        let hutton = &list.rows[2];
        assert!(hutton.school_unmatched);
        assert_eq!(hutton.issues[0].field, None);
        assert!(
            hutton.issues[0]
                .message
                .contains("unless they play for Maryland")
        );
        assert_eq!(list.issues.len(), 3);
        assert_eq!(
            list.issues[0],
            "faded.png: 1 player from other schools left out; only Maryland's players are kept."
        );
        assert!(list.issues[1].starts_with("faded.png: 1 faded row"));
    }

    #[test]
    fn different_lists_stay_apart_and_other_screens_are_turned_away() {
        let schools = HashMap::new();
        let acc = screen(
            "acc.png",
            json!({"scope": "ACC", "team": "freshman", "players": []}),
            json!({}),
            json!([]),
        );
        let national = screen(
            "national.png",
            json!({"scope": "NATIONAL", "team": "freshman", "players": []}),
            json!({}),
            json!([]),
        );
        let mut roster = screen("roster.png", json!({}), json!({}), json!([]));
        roster.screen_type = Some("roster".into());
        let read = all_american_lists(&[acc, national, roster], &schools, &team(1, "Maryland"));
        assert_eq!(read.lists.len(), 2);
        assert_eq!(read.lists[0].scope.as_deref(), Some("ACC"));
        assert_eq!(
            read.lists[0].issues,
            ["None of Maryland's players are on this list."]
        );
        assert_eq!(
            read.screens[2].problem.as_deref(),
            Some("This is the roster. Read it on the Roster page.")
        );
    }
}
