//! What the recognition engine read from roster screenshots of other teams
//! (the game's Rosters screen), grouped by team for the Scouting page to
//! review. Nothing here is saved; `save_scouted_roster` saves a reviewed team.
//!
//! The coach's own team is turned away here (its roster is read on the Roster
//! page), just as the Roster page turns other teams away.

use std::collections::HashMap;

use serde::Serialize;
use serde_json::{Map, Value};

use super::dynasty::Team;
use super::recognized::{EngineScreen, LineIssue, RecognizedScreen, screen_entry, sentence};
use super::recognized_roster::{ROSTER_SCREEN, class_year};
use super::scouting::{ScoutedPlayer, TeamRatings};

/// The values read from roster screenshots of other teams.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedScouting {
    /// One entry per screenshot, in the order given.
    pub screens: Vec<RecognizedScreen>,
    /// One per team shown, in the order first seen.
    pub rosters: Vec<RecognizedTeamRoster>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedTeamRoster {
    /// The team as the screen's team selector shows it, like "MARYLAND"; None when cropped out.
    pub shown_name: Option<String>,
    /// The dynasty's team with that name; None when it must be chosen.
    pub team: Option<Team>,
    /// The ratings in the team's title; a value not read is None.
    pub ratings: TeamRatings,
    /// How sure the engine is of each rating, keyed like `ratings`.
    pub ratings_confidence: Map<String, Value>,
    /// One row per player, in screen order; a player on two screenshots is kept once.
    pub players: Vec<RecognizedScoutedRow>,
    /// Notes about the team as a whole, such as a rating not read.
    pub issues: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedScoutedRow {
    pub player: ScoutedPlayer,
    /// How sure the engine is of each value, keyed like `player` (`classYear`
    /// covers the class and "(RS)"), plus `name`.
    pub confidence: Map<String, Value>,
    /// Values to check, by field (keyed like `player`); `field` is None for the whole row.
    pub issues: Vec<LineIssue>,
}

/// The player field an engine field fills.
fn player_field(engine_field: &str) -> Option<&'static str> {
    match engine_field {
        "name" => Some("name"),
        "year" | "redshirted" => Some("classYear"),
        "redshirting" => Some("redshirting"),
        "position" => Some("position"),
        "overall" => Some("overall"),
        _ => None,
    }
}

/// Groups roster screenshots by the team they show. `coach_team` is the
/// coach's team this season, whose screens are turned away; `teams_by_name`
/// holds the dynasty team each shown name matched.
pub fn scouting_rosters(
    screens: &[EngineScreen],
    coach_team: Option<&Team>,
    teams_by_name: &HashMap<String, Option<Team>>,
) -> RecognizedScouting {
    let mut result = RecognizedScouting {
        screens: Vec::with_capacity(screens.len()),
        rosters: Vec::new(),
    };
    for screen in screens {
        let mut entry = screen_entry(screen);
        if screen.screen_type.as_deref() != Some(ROSTER_SCREEN) || screen.error.is_some() {
            if screen.error.is_none() {
                entry.problem = Some(match screen.screen_type.as_deref() {
                    Some("unknown") | None => "Not a roster screen.".into(),
                    _ => "Not a roster screen. Read it on the page it belongs to.".into(),
                });
            }
            entry.summary = None;
            result.screens.push(entry);
            continue;
        }
        entry.problem = None;
        let shown = screen.team_shown().map(str::to_owned);
        let team = shown
            .as_ref()
            .and_then(|name| teams_by_name.get(name).cloned().flatten());
        if let (Some(team), Some(coach)) = (&team, coach_team)
            && team.id == coach.id
        {
            entry.problem = Some(format!(
                "Shows your team, {}. Read your roster on the Roster page.",
                team.school_name
            ));
            entry.summary = None;
            result.screens.push(entry);
            continue;
        }
        let index = match result.rosters.iter().position(|r| match (&r.team, &team) {
            (Some(a), Some(b)) => a.id == b.id,
            (None, None) => r.shown_name == shown,
            _ => false,
        }) {
            Some(index) => index,
            None => {
                let issues = match (&shown, &team) {
                    (Some(name), None) => vec![format!(
                        "No team in this dynasty is called \"{name}\". Choose the team."
                    )],
                    (None, _) => vec!["The team isn't on the screenshot. Choose the team.".into()],
                    _ => Vec::new(),
                };
                result.rosters.push(RecognizedTeamRoster {
                    shown_name: shown.clone(),
                    team: team.clone(),
                    ratings: TeamRatings::default(),
                    ratings_confidence: Map::new(),
                    players: Vec::new(),
                    issues,
                });
                result.rosters.len() - 1
            }
        };
        add_screen(screen, &mut result.rosters[index]);
        result.screens.push(entry);
    }
    result
}

/// Adds a screenshot's ratings and rows to its team's roster.
fn add_screen(screen: &EngineScreen, roster: &mut RecognizedTeamRoster) {
    add_ratings(
        screen,
        &mut roster.ratings,
        &mut roster.ratings_confidence,
        &mut roster.issues,
    );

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
        let flag = |field: &str| row.get(field).and_then(Value::as_bool).unwrap_or(false);
        let player = ScoutedPlayer {
            name: name.to_owned(),
            class_year: row.get("year").and_then(Value::as_str).and_then(class_year),
            redshirted: flag("redshirted"),
            redshirting: flag("redshirting"),
            position: row
                .get("position")
                .and_then(Value::as_str)
                .map(str::to_owned),
            overall: row.get("overall").and_then(Value::as_i64),
        };
        let mut confidence = Map::new();
        if let Some(row_confidence) = confidences.get(index) {
            for engine in ["name", "year", "redshirting", "position", "overall"] {
                if let (Some(key), Some(c)) = (
                    player_field(engine),
                    row_confidence.get(engine).filter(|c| c.is_number()),
                ) {
                    confidence.insert(key.to_owned(), c.clone());
                }
            }
        }
        let issues: Vec<LineIssue> = screen
            .issues
            .iter()
            .filter_map(|issue| {
                let (row_name, field) = issue.field.rsplit_once('.')?;
                let field = player_field(field)?;
                (row_name == name).then(|| LineIssue {
                    field: Some(field.to_owned()),
                    message: sentence(&issue.message),
                })
            })
            .collect();
        if let Some(earlier) = roster
            .players
            .iter_mut()
            .find(|r| r.player.name.eq_ignore_ascii_case(name))
        {
            if earlier.player != player {
                earlier.issues.push(LineIssue {
                    field: None,
                    message: "Two screenshots show different values for this player. Check them."
                        .into(),
                });
            }
            continue;
        }
        roster.players.push(RecognizedScoutedRow {
            player,
            confidence,
            issues,
        });
    }
    // Notes about the table or the team's ratings, not a player's value.
    for issue in &screen.issues {
        let about_player = issue
            .field
            .rsplit_once('.')
            .is_some_and(|(row, _)| names.contains(&row));
        let not_on_this_screen = matches!(issue.field.as_str(), "nil" | "dev");
        if !about_player && !not_on_this_screen {
            let message = sentence(&issue.message);
            if !roster.issues.contains(&message) {
                roster.issues.push(message);
            }
        }
    }
}

/// Adds the team ratings a Rosters screenshot shows in its title (overall, offense, defense) to
/// `ratings`, with their confidence. A value already read from another screenshot is kept, and a
/// different one is noted in `issues` to check. Shared by the Scouting and Roster pages' reads.
pub fn add_ratings(
    screen: &EngineScreen,
    ratings: &mut TeamRatings,
    confidence: &mut Map<String, Value>,
    issues: &mut Vec<String>,
) {
    let read = screen.data.get("team_ratings");
    let read_confidence = screen.confidence.get("team_ratings");
    for key in ["overall", "offense", "defense"] {
        let Some(value) = read.and_then(|r| r.get(key)).and_then(Value::as_i64) else {
            continue;
        };
        let slot = match key {
            "overall" => &mut ratings.overall,
            "offense" => &mut ratings.offense,
            _ => &mut ratings.defense,
        };
        match slot {
            Some(earlier) if *earlier != value => issues.push(format!(
                "Two screenshots show different {key} ratings ({earlier} and {value}). Check it."
            )),
            Some(_) => {}
            None => {
                *slot = Some(value);
                if let Some(c) = read_confidence
                    .and_then(|c| c.get(key))
                    .filter(|c| c.is_number())
                {
                    confidence.insert(key.to_owned(), c.clone());
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::ClassYear;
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

    fn screen(team: Option<&str>, players: Value, issues: Value) -> EngineScreen {
        serde_json::from_value(json!({
            "file": "rosters.png", "sha256": null, "screen_type": "roster", "error": null,
            "data": {"team": team, "team_ratings": {"overall": 99, "offense": 98, "defense": 97}, "players": players},
            "issues": issues,
            "confidence": {"team_ratings": {"overall": 0.99, "offense": 0.99, "defense": 0.99},
                           "players": [{"name": 1.0, "year": 0.95, "position": 1.0, "overall": 1.0}]},
            "summary": {"values": 6, "fairly_sure": 0, "unclear": 0}
        }))
        .unwrap()
    }

    fn godleveske() -> Value {
        json!({"name": "G.Godleveske", "redshirting": false, "year": "SR", "redshirted": false,
               "position": "HB", "overall": 99, "nil": null, "dev_trait": null})
    }

    #[test]
    fn screens_are_grouped_by_team_and_players_kept_once() {
        let vt = team(1, "Virginia Tech");
        let maryland = team(2, "Maryland");
        let teams = HashMap::from([
            ("MARYLAND".to_owned(), Some(maryland.clone())),
            ("VIRGINIA TECH".to_owned(), Some(vt.clone())),
            ("NOWHERE".to_owned(), None),
        ]);
        let first = screen(
            Some("MARYLAND"),
            json!([godleveske(), {"name": "S.Turbin", "redshirting": false, "year": "JR", "redshirted": true,
                                  "position": "WR", "overall": 99}]),
            json!([{"field": "S.Turbin.position", "message": "POS: low recognition confidence (0.90) for 'WR'"},
                   {"field": "nil", "message": "column NIL not found"}]),
        );
        let mut changed = godleveske();
        changed["overall"] = json!(98);
        let second = screen(Some("MARYLAND"), json!([changed]), json!([]));
        let own = screen(Some("VIRGINIA TECH"), json!([godleveske()]), json!([]));
        let unknown = screen(Some("NOWHERE"), json!([godleveske()]), json!([]));
        let read = scouting_rosters(&[first, second, own, unknown], Some(&vt), &teams);

        assert_eq!(read.rosters.len(), 2);
        let md = &read.rosters[0];
        assert_eq!(md.team.as_ref().map(|t| t.id), Some(2));
        assert_eq!(
            md.ratings,
            TeamRatings {
                overall: Some(99),
                offense: Some(98),
                defense: Some(97)
            }
        );
        assert_eq!(md.players.len(), 2);
        let g = &md.players[0];
        assert_eq!(g.player.class_year, Some(ClassYear::Sr));
        assert_eq!(g.confidence["classYear"], json!(0.95));
        // The second screenshot disagreed.
        assert_eq!(g.issues.len(), 1);
        assert_eq!(
            md.players[1].issues,
            [LineIssue {
                field: Some("position".into()),
                message: "POS: not read clearly: 'WR'.".into(),
            }]
        );
        // A column this screen never has isn't a note.
        assert!(md.issues.is_empty());

        assert_eq!(
            read.screens[2].problem.as_deref(),
            Some("Shows your team, Virginia Tech. Read your roster on the Roster page.")
        );
        let other = &read.rosters[1];
        assert!(other.team.is_none());
        assert_eq!(other.shown_name.as_deref(), Some("NOWHERE"));
        assert_eq!(other.issues.len(), 1);
    }

    #[test]
    fn other_screens_are_turned_away() {
        let mut schedule = screen(None, json!([]), json!([]));
        schedule.screen_type = Some("schedule".into());
        let read = scouting_rosters(&[schedule], None, &HashMap::new());
        assert!(read.rosters.is_empty());
        assert_eq!(
            read.screens[0].problem.as_deref(),
            Some("Not a roster screen. Read it on the page it belongs to.")
        );
    }
}
