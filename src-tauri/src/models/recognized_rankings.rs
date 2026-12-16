//! What the recognition engine read from the Top 25 screens (the Media and
//! Coaches poll tables, the End of Season Recap's Top 25 grid) and the playoff
//! bracket, with each school matched to the dynasty's teams.
//!
//! Nothing here is saved. The Rankings page shows what was read, the user
//! chooses the poll and week and fixes any team, and `save_imported_poll` /
//! `save_imported_bracket` save it.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::enums::{PlayoffRound, Poll};
use super::recognized::{EngineScreen, RecognizedScreen, screen_entry, sentence};

/// The engine's screen types for the Rankings page.
pub const POLL_SCREEN: &str = "poll";
pub const BRACKET_SCREEN: &str = "cfp_bracket";

// ---------------------------------------------------------------------------
// The engine's output

/// One poll as read: a poll table (one or more scrolled screenshots joined) or the Top 25 grid.
#[derive(Debug, Clone, Deserialize)]
pub struct EnginePoll {
    /// "ap", "coaches", "cfp", or None when the screen doesn't say (the grid).
    pub poll: Option<String>,
    pub layout: String,
    /// True when the screen said it is the end-of-season recap.
    #[serde(rename = "final")]
    pub is_final: Option<bool>,
    pub season: Option<i64>,
    pub entries: Vec<EnginePollEntry>,
    #[serde(default)]
    pub confidence: EnginePollConfidence,
    #[serde(default)]
    pub issues: Vec<super::recognized::EngineIssue>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct EnginePollEntry {
    pub rank: Option<i64>,
    pub name: Option<String>,
    pub first_place_votes: Option<i64>,
    pub points: Option<i64>,
    pub last_week: Option<i64>,
    pub record: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct EnginePollConfidence {
    #[serde(default)]
    pub entries: Vec<Map<String, Value>>,
}

/// The bracket screen's `data`.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct EngineBracketData {
    pub season: Option<i64>,
    #[serde(default)]
    pub seeds: Vec<EngineSeed>,
    #[serde(default)]
    pub games: Vec<EngineBracketGame>,
    pub champion: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct EngineSeed {
    pub seed: i64,
    pub name: String,
    pub rank: Option<i64>,
    #[serde(default)]
    pub automatic: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct EngineBracketGame {
    pub round: PlayoffRound,
    pub slot: i64,
    pub teams: Vec<EngineBracketSide>,
    pub winner_seed: Option<i64>,
}

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EngineBracketSide {
    pub seed: i64,
    pub score: Option<i64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct EngineBracketConfidence {
    #[serde(default)]
    pub seeds: Vec<Map<String, Value>>,
    #[serde(default)]
    pub games: Vec<Map<String, Value>>,
}

// ---------------------------------------------------------------------------
// What the Rankings page receives

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedRankings {
    /// One entry per screenshot, in the order given.
    pub screens: Vec<RecognizedScreen>,
    pub polls: Vec<RecognizedPoll>,
    pub bracket: Option<RecognizedBracket>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedPoll {
    /// The poll the screen named; None for the Top 25 grid, whose order is the Media (AP) poll's.
    pub poll: Option<Poll>,
    /// "table" (a poll table) or "grid" (the End of Season Recap's Top 25).
    pub layout: String,
    /// The screen said it is the end-of-season recap, so this is the final poll.
    pub is_final: bool,
    /// The season year the screen showed, if any.
    pub season_year: Option<i64>,
    pub entries: Vec<RecognizedPollEntry>,
    /// Notes about the poll as a whole, as sentences.
    pub issues: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedPollEntry {
    pub rank: Option<i64>,
    /// The school as the screen shows it.
    pub name: Option<String>,
    /// The dynasty's team it matched, if any.
    pub team_id: Option<i64>,
    pub first_place_votes: Option<i64>,
    pub points: Option<i64>,
    /// Last week's rank (LW column); shown for review, not saved.
    pub last_week: Option<i64>,
    /// The record shown; not saved (other teams' records are v2.0).
    pub record: Option<String>,
    /// How sure the engine is of `rank`, `name` and `points`, from 0 to 1.
    pub confidence: Map<String, Value>,
    /// Things to check on this row, as sentences.
    pub issues: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedBracket {
    pub season_year: Option<i64>,
    pub seeds: Vec<RecognizedSeed>,
    pub games: Vec<RecognizedBracketGame>,
    /// The champion's banner, matched like the seeds.
    pub champion: Option<String>,
    pub champion_team_id: Option<i64>,
    pub issues: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedSeed {
    pub seed: i64,
    pub name: String,
    pub team_id: Option<i64>,
    /// The CFP rank printed in front of the name.
    pub rank: Option<i64>,
    /// Marked * on the screen: an automatic qualifier (conference champion).
    pub automatic: bool,
    pub confidence: Map<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedBracketGame {
    pub round: PlayoffRound,
    pub slot: i64,
    /// Higher seed first.
    pub teams: Vec<EngineBracketSide>,
    pub winner_seed: Option<i64>,
    pub confidence: Map<String, Value>,
}

/// Every school name the screens show, to look up in the dynasty's teams.
pub fn names_to_match(polls: &[EnginePoll], bracket: Option<&EngineBracketData>) -> Vec<String> {
    let mut names: Vec<String> = polls
        .iter()
        .flat_map(|p| p.entries.iter().filter_map(|e| e.name.clone()))
        .chain(bracket.into_iter().flat_map(|b| {
            b.seeds
                .iter()
                .map(|s| s.name.clone())
                .chain(b.champion.clone())
        }))
        .collect();
    names.sort();
    names.dedup();
    names
}

/// The poll the engine named.
fn poll_of(name: Option<&str>) -> Option<Poll> {
    match name? {
        "ap" => Some(Poll::Ap),
        "coaches" => Some(Poll::Coaches),
        "cfp" => Some(Poll::Cfp),
        _ => None,
    }
}

/// Splits an engine issue's field ("rank.8.points") into the rank it is about.
fn issue_rank(field: &str) -> Option<i64> {
    field.strip_prefix("rank.")?.split('.').next()?.parse().ok()
}

/// Turns the engine's polls and bracket into what the Rankings page shows.
/// `teams` holds the dynasty team each name matched (see `names_to_match`).
pub fn rankings(
    screens: &[EngineScreen],
    polls: Vec<EnginePoll>,
    bracket: Option<(EngineBracketData, EngineBracketConfidence, Vec<String>)>,
    season_year: i64,
    teams: &HashMap<String, Option<i64>>,
) -> RecognizedRankings {
    let team = |name: &str| teams.get(name).copied().flatten();
    let other_season = |year: Option<i64>| {
        year.filter(|&y| y != season_year)
            .map(|y| format!("These screens are from {y}, but you are recording {season_year}."))
    };

    let polls = polls
        .into_iter()
        .map(|p| {
            let mut issues: Vec<String> = other_season(p.season).into_iter().collect();
            let mut by_rank: HashMap<i64, Vec<String>> = HashMap::new();
            for issue in &p.issues {
                match issue_rank(&issue.field) {
                    Some(rank) => by_rank.entry(rank).or_default().push(sentence(
                        issue
                            .message
                            .split_once(": ")
                            .map_or(&issue.message[..], |(_, m)| m),
                    )),
                    None => issues.push(sentence(&issue.message)),
                }
            }
            let entries = p
                .entries
                .iter()
                .enumerate()
                .map(|(i, e)| {
                    let team_id = e.name.as_deref().and_then(team);
                    let mut row_issues =
                        e.rank.and_then(|r| by_rank.remove(&r)).unwrap_or_default();
                    if let Some(name) = &e.name
                        && team_id.is_none()
                    {
                        row_issues.push(format!(
                            "No team named \"{name}\" was found. Choose the team."
                        ));
                    }
                    RecognizedPollEntry {
                        rank: e.rank,
                        name: e.name.clone(),
                        team_id,
                        first_place_votes: e.first_place_votes,
                        points: e.points,
                        last_week: e.last_week,
                        record: e.record.clone(),
                        confidence: p.confidence.entries.get(i).cloned().unwrap_or_default(),
                        issues: row_issues,
                    }
                })
                .collect();
            RecognizedPoll {
                poll: poll_of(p.poll.as_deref()),
                layout: p.layout,
                is_final: p.is_final.unwrap_or(false),
                season_year: p.season,
                entries,
                issues,
            }
        })
        .collect();

    let bracket = bracket.map(|(data, confidence, engine_issues)| {
        let mut issues: Vec<String> = other_season(data.season).into_iter().collect();
        issues.extend(engine_issues);
        let seeds = data
            .seeds
            .iter()
            .enumerate()
            .map(|(i, s)| {
                let team_id = team(&s.name);
                if team_id.is_none() {
                    issues.push(format!(
                        "No team named \"{}\" was found for seed {}. Choose the team.",
                        s.name, s.seed
                    ));
                }
                RecognizedSeed {
                    seed: s.seed,
                    name: s.name.clone(),
                    team_id,
                    rank: s.rank,
                    automatic: s.automatic,
                    confidence: confidence.seeds.get(i).cloned().unwrap_or_default(),
                }
            })
            .collect();
        let games = data
            .games
            .iter()
            .enumerate()
            .map(|(i, g)| RecognizedBracketGame {
                round: g.round,
                slot: g.slot,
                teams: g.teams.clone(),
                winner_seed: g.winner_seed,
                confidence: confidence.games.get(i).cloned().unwrap_or_default(),
            })
            .collect();
        RecognizedBracket {
            season_year: data.season,
            champion_team_id: data.champion.as_deref().and_then(team),
            champion: data.champion,
            seeds,
            games,
            issues,
        }
    });

    RecognizedRankings {
        screens: screens.iter().map(rankings_screen).collect(),
        polls,
        bracket,
    }
}

/// The screen entry, with a problem for screens the Rankings page doesn't read.
fn rankings_screen(screen: &EngineScreen) -> RecognizedScreen {
    let mut entry = screen_entry(screen);
    let ours = matches!(
        screen.screen_type.as_deref(),
        Some(POLL_SCREEN | BRACKET_SCREEN)
    );
    if ours && screen.error.is_none() {
        entry.problem = None;
    } else if entry.problem.is_none() {
        entry.problem = Some("Not a Top 25 or playoff bracket screen.".into());
    }
    entry
}

/// Splits the bracket screen out of the engine's screens: its data, confidence and issues.
pub fn bracket_screen(
    screens: &[EngineScreen],
) -> Option<(EngineBracketData, EngineBracketConfidence, Vec<String>)> {
    let screen = screens
        .iter()
        .find(|s| s.screen_type.as_deref() == Some(BRACKET_SCREEN) && s.error.is_none())?;
    let data = serde_json::from_value(screen.data.clone()).ok()?;
    let confidence = serde_json::from_value(screen.confidence.clone()).unwrap_or_default();
    let issues = screen.issues.iter().map(|i| sentence(&i.message)).collect();
    Some((data, confidence, issues))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn poll(value: Value) -> EnginePoll {
        serde_json::from_value(value).unwrap()
    }

    #[test]
    fn poll_rows_are_matched_and_their_notes_kept_by_rank() {
        let polls = vec![poll(json!({
            "poll": "ap", "layout": "table", "final": null, "season": null,
            "entries": [
                {"rank": 1, "name": "Maryland", "first_place_votes": 65, "points": 1625, "last_week": 3, "record": "16-0"},
                {"rank": 2, "name": "APP ST.", "first_place_votes": null, "points": 987, "last_week": 7, "record": "12-4"}
            ],
            "confidence": {"entries": [{"rank": 1.0, "name": 1.0, "points": 1.0}, {"rank": 1.0, "name": 0.99, "points": 0.86}]},
            "issues": [{"field": "rank.2.points", "kind": "review", "message": "rank 2: check the points"},
                       {"field": "entries", "kind": "review", "message": "some ranks read don't follow the rows' order"}]
        }))];
        let teams = HashMap::from([
            ("Maryland".to_owned(), Some(7)),
            ("APP ST.".to_owned(), None),
        ]);
        let read = rankings(&[], polls, None, 2031, &teams);
        let p = &read.polls[0];
        assert_eq!((p.poll, p.is_final), (Some(Poll::Ap), false));
        assert_eq!(p.entries[0].team_id, Some(7));
        assert_eq!(p.entries[0].first_place_votes, Some(65));
        assert_eq!(
            p.entries[1].issues,
            [
                "Check the points.",
                "No team named \"APP ST.\" was found. Choose the team."
            ]
        );
        assert_eq!(p.issues, ["Some ranks read don't follow the rows' order."]);
    }

    #[test]
    fn a_screen_from_another_season_is_pointed_out() {
        let polls = vec![poll(json!({
            "poll": null, "layout": "grid", "final": true, "season": 2031, "entries": []
        }))];
        let read = rankings(&[], polls, None, 2030, &HashMap::new());
        assert!(read.polls[0].is_final);
        assert_eq!(
            read.polls[0].issues,
            ["These screens are from 2031, but you are recording 2030."]
        );
    }
}
