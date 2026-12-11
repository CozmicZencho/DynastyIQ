//! Matching the names the game's player screens show ("R.Phenix") to roster players.
//!
//! The screens show a first initial and the last name. A name matches a
//! player when the last names agree, ignoring case, spaces, and punctuation,
//! and the initial agrees with the first name. Anything less certain is left
//! for the user to choose: a misread name is never matched to a lookalike.

use serde::Serialize;

/// A player a screen name could be.
#[derive(Debug, Clone, Copy)]
pub struct NameCandidate<'a> {
    pub player_id: i64,
    pub first_name: Option<&'a str>,
    pub last_name: &'a str,
    /// On last season's roster, not this one's yet.
    pub returning: bool,
}

/// Who a screen name is.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(
    rename_all = "camelCase",
    rename_all_fields = "camelCase",
    tag = "kind"
)]
pub enum NameMatch {
    /// One player on this season's roster.
    Roster { player_id: i64 },
    /// One player from last season's roster, who isn't on this one yet.
    Returning { player_id: i64 },
    /// More than one player fits; the user chooses.
    Several { player_ids: Vec<i64> },
    /// Nobody fits.
    None,
}

const SUFFIXES: [&str; 5] = ["jr", "sr", "ii", "iii", "iv"];

/// Lower-case letters and digits only, without a trailing suffix ("Jr.", "III").
fn compact(name: &str) -> String {
    let mut words: Vec<String> = name
        .split(|c: char| c.is_whitespace() || c == '.' || c == ',')
        .map(|w| {
            w.chars()
                .filter(|c| c.is_alphanumeric())
                .collect::<String>()
                .to_lowercase()
        })
        .filter(|w| !w.is_empty())
        .collect();
    if words.len() > 1 && words.last().is_some_and(|w| SUFFIXES.contains(&w.as_str())) {
        words.pop();
    }
    words.concat()
}

/// The first initial (if shown) and the compacted last name of a screen name.
/// "R.Phenix" and "R. Phenix" give ('r', "phenix"); "Phenix" gives (None, "phenix");
/// "Roman Hemby" gives ('r', "hemby").
fn split_screen_name(name: &str) -> (Option<char>, String) {
    let name = name.trim();
    if let Some((first, last)) = name.split_once('.') {
        let first = first.trim();
        if (1..=2).contains(&first.chars().count()) && first.chars().all(char::is_alphabetic) {
            return (
                first.chars().next().map(|c| c.to_ascii_lowercase()),
                compact(last),
            );
        }
    }
    match name.split_once(char::is_whitespace) {
        Some((first, last))
            if first.chars().all(char::is_alphabetic) && !compact(last).is_empty() =>
        {
            (
                first.chars().next().map(|c| c.to_ascii_lowercase()),
                compact(last),
            )
        }
        _ => (None, compact(name)),
    }
}

fn fits(initial: Option<char>, last: &str, candidate: &NameCandidate) -> bool {
    if last.is_empty() || compact(candidate.last_name) != last {
        return false;
    }
    match (
        initial,
        candidate.first_name.and_then(|f| f.trim().chars().next()),
    ) {
        (Some(i), Some(f)) => f.to_lowercase().eq(i.to_lowercase()),
        // No initial on screen, or no first name recorded: the last name decides.
        _ => true,
    }
}

/// Matches one screen name. This season's roster comes first; last season's
/// is only searched when nobody on this one fits.
pub fn match_name(screen_name: &str, candidates: &[NameCandidate]) -> NameMatch {
    let (initial, last) = split_screen_name(screen_name);
    for returning in [false, true] {
        let mut ids: Vec<i64> = candidates
            .iter()
            .filter(|c| c.returning == returning && fits(initial, &last, c))
            .map(|c| c.player_id)
            .collect();
        ids.dedup();
        match ids.len() {
            0 => continue,
            1 if returning => return NameMatch::Returning { player_id: ids[0] },
            1 => return NameMatch::Roster { player_id: ids[0] },
            _ => return NameMatch::Several { player_ids: ids },
        }
    }
    NameMatch::None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn player<'a>(
        player_id: i64,
        first: &'a str,
        last: &'a str,
        returning: bool,
    ) -> NameCandidate<'a> {
        NameCandidate {
            player_id,
            first_name: (!first.is_empty()).then_some(first),
            last_name: last,
            returning,
        }
    }

    #[test]
    fn an_initial_and_last_name_find_the_player() {
        let roster = [
            player(1, "Rob", "Phenix", false),
            player(2, "Dante", "Atwell", false),
            player(3, "Sam", "O'Neil-Smith", false),
        ];
        assert_eq!(
            match_name("R.Phenix", &roster),
            NameMatch::Roster { player_id: 1 }
        );
        assert_eq!(
            match_name(" r. PHENIX ", &roster),
            NameMatch::Roster { player_id: 1 }
        );
        assert_eq!(
            match_name("D.Atwell", &roster),
            NameMatch::Roster { player_id: 2 }
        );
        assert_eq!(
            match_name("S.ONeil-Smith", &roster),
            NameMatch::Roster { player_id: 3 }
        );
        assert_eq!(
            match_name("Dante Atwell", &roster),
            NameMatch::Roster { player_id: 2 }
        );
        assert_eq!(
            match_name("Atwell", &roster),
            NameMatch::Roster { player_id: 2 }
        );
    }

    #[test]
    fn a_wrong_initial_or_a_misread_name_matches_nobody() {
        let roster = [player(1, "Rob", "Phenix", false)];
        assert_eq!(match_name("T.Phenix", &roster), NameMatch::None);
        assert_eq!(match_name("R.Phen1x", &roster), NameMatch::None);
        assert_eq!(match_name("", &roster), NameMatch::None);
    }

    #[test]
    fn suffixes_are_ignored_on_either_side() {
        let roster = [
            player(1, "Marvin", "Harrison Jr.", false),
            player(2, "Will", "Smith", false),
        ];
        assert_eq!(
            match_name("M.Harrison", &roster),
            NameMatch::Roster { player_id: 1 }
        );
        assert_eq!(
            match_name("W.Smith III", &roster),
            NameMatch::Roster { player_id: 2 }
        );
    }

    #[test]
    fn two_players_who_fit_are_left_to_choose() {
        let roster = [
            player(1, "Jalen", "Smith", false),
            player(2, "Jordan", "Smith", false),
        ];
        assert_eq!(
            match_name("J.Smith", &roster),
            NameMatch::Several {
                player_ids: vec![1, 2]
            }
        );
    }

    #[test]
    fn last_season_is_searched_only_when_this_roster_has_nobody() {
        let players = [
            player(1, "Kai", "Lee", false),
            player(2, "Kenny", "Lee", true),
            player(3, "Ty", "Hart", true),
        ];
        assert_eq!(
            match_name("K.Lee", &players),
            NameMatch::Roster { player_id: 1 }
        );
        assert_eq!(
            match_name("T.Hart", &players),
            NameMatch::Returning { player_id: 3 }
        );
    }

    #[test]
    fn matches_reach_the_frontend_tagged_by_kind() {
        let json = |m: NameMatch| serde_json::to_value(m).unwrap();
        assert_eq!(
            json(NameMatch::Roster { player_id: 3 }),
            serde_json::json!({ "kind": "roster", "playerId": 3 })
        );
        assert_eq!(
            json(NameMatch::Several {
                player_ids: vec![1, 2]
            }),
            serde_json::json!({ "kind": "several", "playerIds": [1, 2] })
        );
        assert_eq!(json(NameMatch::None), serde_json::json!({ "kind": "none" }));
    }

    #[test]
    fn a_player_without_a_first_name_matches_on_the_last_name() {
        let roster = [player(1, "", "Tate", false)];
        assert_eq!(
            match_name("B.Tate", &roster),
            NameMatch::Roster { player_id: 1 }
        );
    }
}
