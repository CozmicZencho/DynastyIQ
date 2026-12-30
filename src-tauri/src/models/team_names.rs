//! Matching a school name read off a screenshot to a dynasty's team when the
//! plain lookup (`teams::find_by_name`) finds nothing.
//!
//! Two things get in the way of the plain lookup:
//! - OCR confuses letters that look alike in the game's font: "Iowa" comes back as
//!   "lowa", "Ole Miss" as "OIe Miss", an "O" as a zero. Names are compared with those
//!   letters folded together (`name_key`).
//! - A logo drawn just left of the name is read as text, sometimes in the same box:
//!   "TCU TCU", "Uela UCLA" (UCLA's script logo), "Uela 16 UCLA" (with the rank),
//!   "UelaUCLA" with no space, "14UCLA*". The name is tried again without that text
//!   (`read_name_candidates`).
//!
//! A name only matches when it points at exactly one team. A shortened name is turned
//! down when it could be the end of another school's name that starts like the text
//! that was cut ("Sarn Houston" is not cut to Houston, because of Sam Houston). The
//! user reviews every match before anything is saved.

use std::collections::BTreeSet;

use super::{Team, TeamAlias};

/// The longest piece of text taken for a logo: logos are read as a few letters
/// ("TCU", "Uela", "WF", "Ptt"), and longer words are kept as part of the name.
const LOGO_TEXT_MAX: usize = 4;

/// A name as compared: lower case, letters OCR mixes up folded together (l and 1 as
/// i, 0 as o), punctuation other than "&" left out, spaces collapsed.
pub fn name_key(name: &str) -> String {
    key(name, true)
}

/// `name_key`, or with `fold` false, the name as compared without folding letters together.
fn key(name: &str, fold: bool) -> String {
    let folded: String = name
        .chars()
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'l' | '1' | '|' if fold => 'i',
            '0' if fold => 'o',
            c => c,
        })
        .map(|c| {
            if c.is_alphanumeric() || c == '&' {
                c
            } else {
                ' '
            }
        })
        .collect();
    folded.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// A name to try, and the text cut off its front to get it ("" for the name as read).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Candidate {
    pub name: String,
    pub cut: String,
}

fn is_rank(word: &str) -> bool {
    !word.is_empty() && word.len() <= 2 && word.chars().all(|c| c.is_ascii_digit())
}

/// The part of a word after logo text read into it with no space: a rank ("14UCLA"),
/// a doubled name ("TCUTCU"), or a script logo before a capitalized name ("UelaUCLA",
/// "lowaIOWA"). Returns (cut, rest).
fn split_glued(word: &str) -> Option<(String, String)> {
    let chars: Vec<char> = word.chars().collect();
    let n = chars.len();
    // A rank of one or two digits, alone or after the logo, followed by the name.
    if let Some(end) = (1..n)
        .rev()
        .find(|&i| chars[i - 1].is_ascii_digit() && chars[i].is_alphabetic())
    {
        let digits = chars[..end]
            .iter()
            .rev()
            .take_while(|c| c.is_ascii_digit())
            .count();
        if digits <= 2 {
            return Some((chars[..end].iter().collect(), chars[end..].iter().collect()));
        }
    }
    if n >= 4 && n.is_multiple_of(2) {
        let (a, b) = chars.split_at(n / 2);
        if a.iter().collect::<String>().to_lowercase()
            == b.iter().collect::<String>().to_lowercase()
        {
            return Some((a.iter().collect(), b.iter().collect()));
        }
    }
    // The last place a lower-case letter is followed by a capital, leaving at least two capitals.
    let at = (1..n.saturating_sub(1)).rev().find(|&i| {
        chars[i - 1].is_lowercase() && chars[i].is_uppercase() && chars[i + 1].is_uppercase()
    })?;
    Some((chars[..at].iter().collect(), chars[at..].iter().collect()))
}

/// The names to try for a name read off a screenshot, best first: the name as read
/// (without a trailing "*", which marks a playoff team), then without logo text and
/// a rank at its front.
pub fn read_name_candidates(read: &str) -> Vec<Candidate> {
    let mut out: Vec<Candidate> = Vec::new();
    let mut push = |name: String, cut: String| {
        let name = name.trim().to_string();
        if !name.is_empty() && !out.iter().any(|c| c.name == name) {
            out.push(Candidate { name, cut });
        }
    };
    let cleaned = read.trim().trim_end_matches('*');
    let words: Vec<&str> = cleaned.split_whitespace().collect();
    if words.is_empty() {
        return out;
    }
    push(words.join(" "), String::new());

    // Whole words at the front: logo text and a rank.
    let mut start = 0;
    while start + 1 < words.len()
        && (is_rank(words[start]) || words[start].chars().count() <= LOGO_TEXT_MAX)
    {
        start += 1;
        push(words[start..].join(" "), words[..start].join(" "));
    }
    // Logo text or a rank glued to the first word left.
    let mut cut: Vec<String> = words[..start].iter().map(|w| w.to_string()).collect();
    let mut first = words[start].to_string();
    while let Some((glued, rest)) = split_glued(&first) {
        cut.push(glued);
        first = rest;
        let name = std::iter::once(first.as_str())
            .chain(words[start + 1..].iter().copied())
            .collect::<Vec<_>>()
            .join(" ");
        push(name, cut.join(" "));
    }
    out
}

/// The team a name read off a screenshot stands for, or `None` when no candidate
/// name points at exactly one team.
pub fn match_read_name<'a>(
    read: &str,
    teams: &'a [Team],
    aliases: &[TeamAlias],
) -> Option<&'a Team> {
    // Every name each team goes by, and whether it is a full name (school or alias), not an
    // abbreviation or nickname. A nickname counts only if no other team has it.
    let mut raw: Vec<(&str, &Team, bool)> = Vec::new();
    for team in teams {
        raw.push((&team.school_name, team, true));
        if let Some(abbreviation) = &team.abbreviation {
            raw.push((abbreviation, team, false));
        }
        if let Some(nickname) = &team.nickname {
            let shared = teams.iter().any(|o| {
                o.id != team.id
                    && o.nickname
                        .as_deref()
                        .is_some_and(|n| key(n, false) == key(nickname, false))
            });
            if !shared {
                raw.push((nickname, team, false));
            }
        }
    }
    for alias in aliases {
        if let Some(team) = teams.iter().find(|t| t.id == alias.team_id) {
            raw.push((&alias.alias, team, true));
        }
    }
    // Names as read first, then with look-alike letters folded ("LSU" is not Iowa State's "ISU").
    for fold in [false, true] {
        let names: Vec<(String, &Team, bool)> = raw
            .iter()
            .map(|(n, t, full)| (key(n, fold), *t, *full))
            .collect();
        if let Some(team) = match_candidates(read, &names, fold) {
            return teams.iter().find(|t| t.id == team);
        }
    }
    None
}

fn match_candidates(read: &str, names: &[(String, &Team, bool)], fold: bool) -> Option<i64> {
    for candidate in read_name_candidates(read) {
        let wanted = key(&candidate.name, fold);
        if wanted.is_empty() {
            continue;
        }
        if !candidate.cut.is_empty() {
            // "Sarn Houston" cut to "Houston" could be Sam Houston misread: turn it down.
            let cut_initial = key(&candidate.cut, fold).chars().next();
            let suffix = format!(" {wanted}");
            let another_ends_so = names.iter().any(|(name, _, full)| {
                *full && name.ends_with(&suffix) && name.chars().next() == cut_initial
            });
            if another_ends_so {
                continue;
            }
        }
        let matched: BTreeSet<i64> = names
            .iter()
            .filter(|(name, ..)| *name == wanted)
            .map(|(_, t, _)| t.id)
            .collect();
        if matched.len() == 1 {
            return matched.first().copied();
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::FBS_TEAMS;

    fn fbs() -> Vec<Team> {
        FBS_TEAMS
            .iter()
            .enumerate()
            .map(|(i, t)| Team {
                id: i as i64 + 1,
                dynasty_id: 1,
                school_name: t.school_name.into(),
                nickname: Some(t.nickname.into()),
                abbreviation: Some(t.abbreviation.into()),
                conference: Some(t.conference.into()),
                fcs: false,
                replaced_school: None,
            })
            .collect()
    }

    fn matched(read: &str) -> Option<String> {
        let teams = fbs();
        match_read_name(read, &teams, &[]).map(|t| t.school_name.clone())
    }

    #[test]
    fn letters_ocr_mixes_up_still_match() {
        assert_eq!(matched("LSU").as_deref(), Some("LSU"));
        assert_eq!(matched("ISU").as_deref(), Some("Iowa State"));
        // Could be either, so neither.
        assert_eq!(matched("1SU"), None);
        assert_eq!(matched("lowa").as_deref(), Some("Iowa"));
        assert_eq!(matched("lOWA").as_deref(), Some("Iowa"));
        assert_eq!(matched("lowa State").as_deref(), Some("Iowa State"));
        assert_eq!(matched("OIe Miss").as_deref(), Some("Ole Miss"));
        assert_eq!(matched("0klahoma").as_deref(), Some("Oklahoma"));
        assert_eq!(matched("lllinois").as_deref(), Some("Illinois"));
    }

    #[test]
    fn logo_text_in_front_of_the_name_is_cut_off() {
        for read in ["TCU TCU", "TCU 3 TCU", "TCUTCU", "3 TCU"] {
            assert_eq!(matched(read).as_deref(), Some("TCU"), "{read}");
        }
        for read in [
            "Uela UCLA",
            "Uela 16 UCLA",
            "UelaUCLA",
            "Ucla UCLA",
            "14UCLA*",
            "Uela16UCLA",
        ] {
            assert_eq!(matched(read).as_deref(), Some("UCLA"), "{read}");
        }
        assert_eq!(matched("Ptt Pittsburgh").as_deref(), Some("Pittsburgh"));
        assert_eq!(matched("WF Wake Forest").as_deref(), Some("Wake Forest"));
        assert_eq!(matched("M Michigan").as_deref(), Some("Michigan"));
        assert_eq!(matched("lowaIOWA").as_deref(), Some("Iowa"));
        assert_eq!(matched("I 12 lowa").as_deref(), Some("Iowa"));
    }

    #[test]
    fn a_cut_that_could_be_another_school_is_turned_down() {
        assert_eq!(matched("Sarn Houston"), None);
        assert_eq!(matched("Wes Michigan"), None);
        assert_eq!(matched("Nrth Illinois"), None);
        // Long words are part of the name, never a logo.
        assert_eq!(matched("Centrl Michigan"), None);
        assert_eq!(matched("Ohio Stale"), None);
    }

    #[test]
    fn no_two_fbs_names_look_alike_once_folded() {
        let teams = fbs();
        let mut seen = std::collections::HashMap::new();
        for team in &teams {
            for name in [Some(&team.school_name), team.abbreviation.as_ref()]
                .into_iter()
                .flatten()
            {
                if let Some(other) = seen.insert(name_key(name), name.clone())
                    && other != team.school_name
                    && other != *team.abbreviation.as_ref().unwrap()
                {
                    // LSU and Iowa State's ISU fold together; each still matches as written.
                    let pair = [other.as_str(), name.as_str()];
                    assert!(
                        pair == ["ISU", "LSU"] || pair == ["LSU", "ISU"],
                        "{name} folds onto {other}"
                    );
                }
            }
        }
    }

    #[test]
    fn candidates_keep_the_name_as_read_first() {
        let names: Vec<_> = read_name_candidates("Uela 16 UCLA")
            .into_iter()
            .map(|c| c.name)
            .collect();
        assert_eq!(names, ["Uela 16 UCLA", "16 UCLA", "UCLA"]);
        assert!(read_name_candidates("  ").is_empty());
    }
}
