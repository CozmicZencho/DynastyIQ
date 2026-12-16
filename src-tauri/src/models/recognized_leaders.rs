//! What the recognition engine read from the national player leader tables
//! (the season Passing, Rushing, Receiving and Defense tables switched to
//! NATIONAL), turned into national ranks for the coach's players.
//!
//! The tables show no rank and no school. A rank is counted from the row's place
//! in the list (rows with the same value share a rank), so each list is assumed
//! to start at No. 1; a scrolled screenshot is placed by the rows it shares with
//! another screenshot of the same list. A row is the coach's player when its
//! name fits one player on this season's roster (`player_names`) and the
//! position agrees; everyone else is another team's player and is not kept
//! (Cozmic's choice: other teams wait for v2.0). Nothing is saved here.

use std::collections::HashMap;

use serde::Serialize;
use serde_json::Value;

use super::national_ranks::NationalStat;
use super::player_names::{NameCandidate, NameMatch, match_name};
use super::recognized::{EngineScreen, RecognizedScreen, screen_entry, sentence};
use super::season_players::SEASON_CATEGORIES;

/// The header bar's first label on a national table.
pub const NATIONAL: &str = "NATIONAL";

/// Which national statistic a table sorted by a column ranks: (screen type,
/// sorted field, statistic). Tackles are sorted by TAK (solo plus assists).
const SORTS: [(&str, &str, NationalStat); 11] = [
    ("season_passing", "yards", NationalStat::PassingYards),
    ("season_passing", "tds", NationalStat::PassingTds),
    ("season_rushing", "yards", NationalStat::RushingYards),
    ("season_rushing", "tds", NationalStat::RushingTds),
    ("season_receiving", "receptions", NationalStat::Receptions),
    ("season_receiving", "yards", NationalStat::ReceivingYards),
    ("season_receiving", "tds", NationalStat::ReceivingTds),
    ("season_defense", "tackles", NationalStat::Tackles),
    (
        "season_defense",
        "tackles_for_loss",
        NationalStat::TacklesForLoss,
    ),
    ("season_defense", "sacks", NationalStat::Sacks),
    (
        "season_defense",
        "interceptions",
        NationalStat::Interceptions,
    ),
];

/// The statistic a national table ranks, from its screen type and sort column.
pub fn stat_for(screen_type: &str, sort: &str) -> Option<NationalStat> {
    SORTS
        .iter()
        .find(|(t, f, _)| *t == screen_type && *f == sort)
        .map(|(_, _, s)| *s)
}

/// The season player category a statistic comes from.
pub fn category_of(stat: NationalStat) -> &'static str {
    let screen_type = SORTS
        .iter()
        .find(|(_, _, s)| *s == stat)
        .map_or("", |(t, _, _)| *t);
    screen_type.trim_start_matches("season_")
}

/// A statistic's value in a saved season line or summed game lines (values
/// keyed in camelCase). Tackles are solo plus assists.
pub fn line_value(stat: NationalStat, values: &serde_json::Map<String, Value>) -> Option<f64> {
    let get = |key: &str| values.get(key).and_then(Value::as_f64);
    match stat {
        NationalStat::Tackles => Some(get("solo")? + get("assists")?),
        _ => {
            let (_, field, _) = SORTS.iter().find(|(_, _, s)| *s == stat)?;
            get(&super::recognized::camel_case(field))
        }
    }
}

/// Whether a season player table shows the national leaders.
pub fn is_national(screen: &EngineScreen) -> bool {
    screen
        .team_shown()
        .is_some_and(|t| t.eq_ignore_ascii_case(NATIONAL))
}

/// One of the coach's players on a national list, as read.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedRank {
    pub stat: NationalStat,
    /// Counted from the top of the list.
    pub rank: i64,
    /// The name as the screen shows it, like "A.Lopez".
    pub screen_name: String,
    pub position: Option<String>,
    /// Who that is on this season's roster.
    pub player: NameMatch,
    /// The value ranked, as the screen shows it.
    pub value: Option<f64>,
    /// Things to check, as sentences.
    pub issues: Vec<String>,
}

/// National ranks read from screenshots, for the National leaders tab to review.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecognizedNationalRanks {
    /// One entry per screenshot, in the order given.
    pub screens: Vec<RecognizedScreen>,
    /// The statistics whose lists were read, in `NationalStat::ALL` order. Saving
    /// the read replaces the ranks of these statistics only.
    pub stats: Vec<NationalStat>,
    /// The coach's players found, by statistic, then rank.
    pub ranks: Vec<RecognizedRank>,
    /// Notes about the read as a whole.
    pub notes: Vec<String>,
}

/// What the roster knows about one of the coach's players, to tell them from
/// another team's player with the same name.
#[derive(Debug, Clone, Default)]
pub struct KnownPlayer {
    pub position: Option<String>,
    /// Saved season totals (or summed game lines) for each statistic.
    pub values: HashMap<NationalStat, f64>,
}

/// One row of a national list.
#[derive(Debug, Clone)]
struct ListRow {
    name: String,
    position: Option<String>,
    value: Option<f64>,
    /// Issues the engine gave about the sorted value.
    unclear: bool,
}

fn rows(screen: &EngineScreen, sort: &str) -> Vec<ListRow> {
    let players = screen
        .data
        .get("players")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    players
        .iter()
        .filter_map(|row| {
            let name = row
                .get("name")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|n| !n.is_empty())?;
            let field = format!("{name}.{sort}");
            Some(ListRow {
                name: name.to_owned(),
                position: row
                    .get("position")
                    .and_then(Value::as_str)
                    .map(str::trim)
                    .filter(|p| !p.is_empty())
                    .map(str::to_owned),
                value: row.get(sort).and_then(Value::as_f64),
                unclear: screen.issues.iter().any(|i| i.field == field),
            })
        })
        .collect()
}

fn same_row(a: &ListRow, b: &ListRow) -> bool {
    a.name.eq_ignore_ascii_case(&b.name) && a.value == b.value
}

/// Joins `more` into `list` where they share rows: after it when `more` starts
/// inside `list`, before it when `list` starts inside `more`. False when they
/// share no row, so `more`'s place in the list is unknown.
fn join(list: &mut Vec<ListRow>, more: Vec<ListRow>) -> bool {
    let Some(first) = more.first() else {
        return true;
    };
    if let Some(at) = list.iter().position(|r| same_row(r, first)) {
        let overlap = list.len() - at;
        list.extend(more.into_iter().skip(overlap));
        return true;
    }
    if let Some(top) = list.first()
        && let Some(at) = more.iter().position(|r| same_row(r, top))
    {
        let below = std::mem::take(list);
        let overlap = more.len() - at;
        *list = more;
        list.extend(below.into_iter().skip(overlap));
        return true;
    }
    false
}

/// Turns national tables into ranks for the coach's players. `candidates` is
/// this season's roster only; `known` is what is known of each of them.
pub fn national_ranks(
    screens: &[EngineScreen],
    candidates: &[NameCandidate],
    known: &HashMap<i64, KnownPlayer>,
) -> RecognizedNationalRanks {
    let mut entries = Vec::with_capacity(screens.len());
    // Each list in the order first read: its statistic and rows, top first.
    let mut lists: Vec<(NationalStat, Vec<ListRow>)> = Vec::new();
    for screen in screens {
        let mut entry = screen_entry(screen);
        let screen_type = screen.screen_type.as_deref().unwrap_or("");
        let category = SEASON_CATEGORIES
            .iter()
            .find(|c| c.screen_type == screen_type);
        if screen.error.is_some() {
            entries.push(entry);
            continue;
        }
        let Some(category) = category else {
            if screen_type.starts_with("season_") || screen_type.starts_with("team_") {
                entry.problem = Some(
                    "A season statistics table that isn't a player table. Read it on the Season stats page's \
                     Team totals tab."
                        .into(),
                );
            }
            entry.summary = None;
            entries.push(entry);
            continue;
        };
        entry.problem = None;
        if !is_national(screen) {
            entry.problem = Some(
                "Shows one team's players, not the country's. Switch the table to National, or read it on \
                 the Season stats page's Team totals tab."
                    .into(),
            );
            entry.summary = None;
            entries.push(entry);
            continue;
        }
        let sort = screen.data.get("sort").and_then(Value::as_str);
        let Some(sort) = sort else {
            entry.problem = Some(
                "Couldn't tell which column the table is sorted by. Take a screenshot that shows more rows."
                    .into(),
            );
            entries.push(entry);
            continue;
        };
        let Some(stat) = stat_for(screen_type, sort) else {
            entry.problem = Some(format!(
                "Sorted by a column that isn't a national leader statistic here ({}). Sort the {} table by \
                 one of: {}.",
                sort.replace('_', " "),
                category.name,
                SORTS
                    .iter()
                    .filter(|(t, _, _)| *t == screen_type)
                    .map(|(_, _, s)| s.label())
                    .collect::<Vec<_>>()
                    .join(", ")
            ));
            entry.summary = None;
            entries.push(entry);
            continue;
        };
        let read = rows(screen, sort);
        match lists.iter_mut().find(|(s, _)| *s == stat) {
            None => lists.push((stat, read)),
            Some((_, list)) => {
                if !join(list, read) {
                    entry.problem = Some(format!(
                        "Shares no rows with the other {} screenshot, so its ranks aren't known. Add a \
                         screenshot that overlaps both.",
                        stat.label()
                    ));
                    entry.summary = None;
                }
            }
        }
        entries.push(entry);
    }

    let mut ranks = Vec::new();
    for (stat, list) in &lists {
        let mut rank = 0;
        for (index, row) in list.iter().enumerate() {
            // Rows with the same value share a rank, as in "T-4".
            let tied = index > 0 && row.value.is_some() && list[index - 1].value == row.value;
            if !tied {
                rank = index as i64 + 1;
            }
            let player = match_name(&row.name, candidates);
            let mut issues = Vec::new();
            match &player {
                NameMatch::Roster { player_id } => {
                    let mine = known.get(player_id).cloned().unwrap_or_default();
                    if let (Some(shown), Some(roster)) = (&row.position, &mine.position)
                        && !shown.eq_ignore_ascii_case(roster)
                    {
                        // Same name, another position: another team's player.
                        continue;
                    }
                    match (row.value, mine.values.get(stat)) {
                        (Some(shown), Some(saved)) if shown != *saved => issues.push(format!(
                            "Your saved totals show {} {}, not {}. Check this is your player.",
                            number(*saved),
                            stat.label(),
                            number(shown)
                        )),
                        (_, None) => issues.push(
                            "No season totals saved to compare with, so check this is your player."
                                .into(),
                        ),
                        _ => {}
                    }
                }
                NameMatch::Several { .. } => issues
                    .push("More than one player on your roster has this name. Choose one.".into()),
                NameMatch::Returning { .. } | NameMatch::None => continue,
            }
            if row.unclear || row.value.is_none() {
                issues.push(sentence(&format!(
                    "the {} value wasn't read clearly, so the rank may be off",
                    stat.label()
                )));
            }
            ranks.push(RecognizedRank {
                stat: *stat,
                rank,
                screen_name: row.name.clone(),
                position: row.position.clone(),
                player,
                value: row.value,
                issues,
            });
        }
    }
    ranks.sort_by_key(|r| (order(r.stat), r.rank));
    let mut stats: Vec<NationalStat> = lists.iter().map(|(s, _)| *s).collect();
    stats.sort_by_key(|s| order(*s));
    let mut notes = Vec::new();
    if !lists.is_empty() {
        notes.push(
            "Ranks are counted from the top row of each list. If a screenshot didn't start at No. 1, add \
             one that does."
                .into(),
        );
    }
    RecognizedNationalRanks {
        screens: entries,
        stats,
        ranks,
        notes,
    }
}

fn order(stat: NationalStat) -> usize {
    NationalStat::ALL
        .iter()
        .position(|s| *s == stat)
        .unwrap_or(usize::MAX)
}

/// A value as the screen would show it: halves for sacks, whole numbers otherwise.
fn number(value: f64) -> String {
    if value.fract() == 0.0 {
        format!("{}", value as i64)
    } else {
        format!("{value}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn screen(screen_type: &str, team: &str, sort: Option<&str>, players: Value) -> EngineScreen {
        serde_json::from_value(json!({
            "file": "leaders.png", "sha256": null, "screen_type": screen_type, "error": null,
            "data": {"team": team, "sort": sort, "players": players},
            "issues": [], "confidence": {"players": []},
            "summary": {"values": 10, "fairly_sure": 0, "unclear": 0}
        }))
        .unwrap()
    }

    fn row(name: &str, position: &str, yards: i64) -> Value {
        json!({"name": name, "position": position, "games": 12, "yards": yards})
    }

    fn candidates() -> Vec<NameCandidate<'static>> {
        vec![
            NameCandidate {
                player_id: 1,
                first_name: Some("Alex"),
                last_name: "Lopez",
                returning: false,
            },
            NameCandidate {
                player_id: 2,
                first_name: Some("Sean"),
                last_name: "Turbin",
                returning: false,
            },
        ]
    }

    fn known(position: &str, stat: NationalStat, value: f64) -> KnownPlayer {
        KnownPlayer {
            position: Some(position.into()),
            values: HashMap::from([(stat, value)]),
        }
    }

    #[test]
    fn your_players_get_their_place_in_the_list() {
        let passing = screen(
            "season_passing",
            "NATIONAL",
            Some("yards"),
            json!([
                row("C.Connors", "QB", 5296),
                row("M.Lamm", "QB", 5295),
                row("D.Brown", "QB", 4963),
                row("A.Lopez", "QB", 4901)
            ]),
        );
        let known = HashMap::from([(1, known("QB", NationalStat::PassingYards, 4901.0))]);
        let read = national_ranks(&[passing], &candidates(), &known);
        assert_eq!(read.stats, [NationalStat::PassingYards]);
        assert_eq!(read.ranks.len(), 1);
        let lopez = &read.ranks[0];
        assert_eq!(lopez.rank, 4);
        assert_eq!(lopez.player, NameMatch::Roster { player_id: 1 });
        assert_eq!(lopez.value, Some(4901.0));
        assert!(lopez.issues.is_empty());
        assert_eq!(read.screens[0].problem, None);
    }

    #[test]
    fn ties_share_a_rank() {
        let defense = screen(
            "season_defense",
            "NATIONAL",
            Some("tackles"),
            json!([
                {"name": "C.Witherspoon", "position": "MIKE", "tackles": 141},
                {"name": "D.Key", "position": "FS", "tackles": 126},
                {"name": "A.Lopez", "position": "MIKE", "tackles": 126},
                {"name": "N.Hamm", "position": "MIKE", "tackles": 125}
            ]),
        );
        let known = HashMap::from([(1, known("MIKE", NationalStat::Tackles, 126.0))]);
        let read = national_ranks(&[defense], &candidates(), &known);
        assert_eq!(read.ranks[0].stat, NationalStat::Tackles);
        assert_eq!(read.ranks[0].rank, 2);
    }

    #[test]
    fn scrolled_screenshots_join_on_the_rows_they_share_in_either_order() {
        let top = json!([
            row("C.Connors", "QB", 5296),
            row("M.Lamm", "QB", 5295),
            row("D.Brown", "QB", 4963)
        ]);
        let lower = json!([
            row("D.Brown", "QB", 4963),
            row("L.Moses", "QB", 4884),
            row("A.Lopez", "QB", 4800)
        ]);
        let known = HashMap::from([(1, known("QB", NationalStat::PassingYards, 4800.0))]);
        for order in [[top.clone(), lower.clone()], [lower, top]] {
            let screens: Vec<_> = order
                .iter()
                .map(|p| screen("season_passing", "NATIONAL", Some("yards"), p.clone()))
                .collect();
            let read = national_ranks(&screens, &candidates(), &known);
            assert_eq!(read.ranks[0].rank, 5);
        }
        // A screenshot that shares nothing can't be placed.
        let far = screen(
            "season_passing",
            "NATIONAL",
            Some("yards"),
            json!([row("A.Lopez", "QB", 4000)]),
        );
        let first = screen(
            "season_passing",
            "NATIONAL",
            Some("yards"),
            json!([row("C.Connors", "QB", 5296)]),
        );
        let read = national_ranks(&[first, far], &candidates(), &known);
        assert!(read.ranks.is_empty());
        assert!(
            read.screens[1]
                .problem
                .as_deref()
                .unwrap()
                .contains("Shares no rows")
        );
    }

    #[test]
    fn same_name_at_another_position_is_another_teams_player() {
        let receiving = screen(
            "season_receiving",
            "NATIONAL",
            Some("yards"),
            json!([row("S.Turbin", "WR", 1744), row("A.Lopez", "WR", 1699)]),
        );
        let known = HashMap::from([
            (1, known("QB", NationalStat::PassingYards, 4901.0)),
            (2, KnownPlayer::default()),
        ]);
        let read = national_ranks(&[receiving], &candidates(), &known);
        assert_eq!(read.ranks.len(), 1);
        assert_eq!(read.ranks[0].player, NameMatch::Roster { player_id: 2 });
        assert_eq!(read.ranks[0].stat, NationalStat::ReceivingYards);
        // Nothing saved to compare with: flagged, not guessed.
        assert!(read.ranks[0].issues[0].contains("check this is your player"));
    }

    #[test]
    fn values_unlike_your_saved_totals_are_flagged() {
        let passing = screen(
            "season_passing",
            "NATIONAL",
            Some("yards"),
            json!([row("A.Lopez", "QB", 4901)]),
        );
        let known = HashMap::from([(1, known("QB", NationalStat::PassingYards, 2822.0))]);
        let read = national_ranks(&[passing], &candidates(), &known);
        assert_eq!(
            read.ranks[0].issues,
            ["Your saved totals show 2822 passing yards, not 4901. Check this is your player."]
        );
    }

    #[test]
    fn team_tables_and_other_sorts_are_turned_away() {
        let team = screen(
            "season_passing",
            "MARYLAND",
            None,
            json!([row("A.Lopez", "QB", 4901)]),
        );
        let unsorted = screen("season_passing", "NATIONAL", None, json!([]));
        let by_average = screen("season_rushing", "NATIONAL", Some("average"), json!([]));
        let read = national_ranks(
            &[team, unsorted, by_average],
            &candidates(),
            &HashMap::new(),
        );
        assert!(read.ranks.is_empty() && read.stats.is_empty() && read.notes.is_empty());
        let problems: Vec<_> = read
            .screens
            .iter()
            .map(|s| s.problem.clone().unwrap())
            .collect();
        assert!(problems[0].starts_with("Shows one team's players"));
        assert!(problems[1].starts_with("Couldn't tell which column"));
        assert!(problems[2].contains("rushing yards, rushing touchdowns"));
    }

    #[test]
    fn saved_lines_give_the_value_ranked() {
        let values = json!({"solo": 100, "assists": 26, "tacklesForLoss": 7, "yards": null})
            .as_object()
            .unwrap()
            .clone();
        assert_eq!(line_value(NationalStat::Tackles, &values), Some(126.0));
        assert_eq!(line_value(NationalStat::TacklesForLoss, &values), Some(7.0));
        assert_eq!(line_value(NationalStat::RushingYards, &values), None);
        assert_eq!(category_of(NationalStat::Sacks), "defense");
    }

    #[test]
    fn every_sort_names_a_column_of_its_table() {
        for (screen_type, field, _) in SORTS {
            let category = SEASON_CATEGORIES
                .iter()
                .find(|c| c.screen_type == screen_type)
                .unwrap();
            // Tackles is calculated (solo plus assists), so the season table doesn't store it.
            assert!(field == "tackles" || category.columns.iter().any(|c| c.field == field));
        }
        assert_eq!(SORTS.len(), NationalStat::ALL.len());
    }
}
