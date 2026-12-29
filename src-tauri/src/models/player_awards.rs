//! Individual awards: the Heisman Trophy and the other national player awards
//! the coach's players won, season by season.
//!
//! Only the coach's team's players are kept, like All-Americans: other teams'
//! winners wait for v2.0. An award has one winner a season, so a season holds
//! each award at most once.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use super::Team;
use crate::error::{AppError, AppResult};

/// One award the game can hand out.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AwardInfo {
    /// Stored in `player_award.award`; never rename one that has shipped.
    pub key: &'static str,
    pub name: &'static str,
    /// Who it goes to, for the page ("Best quarterback").
    pub honors: &'static str,
}

const fn award(key: &'static str, name: &'static str, honors: &'static str) -> AwardInfo {
    AwardInfo { key, name, honors }
}

/// The awards, Heisman first, then player of the year awards, then by
/// position as the depth chart runs. Mirrors `AWARDS` in
/// `src/lib/playerAwards.ts`. Started from the real national awards; trim or
/// add to match the game's Award Winners screen.
pub const AWARDS: [AwardInfo; 20] = [
    award("heisman", "Heisman Trophy", "Most outstanding player"),
    award("maxwell", "Maxwell Award", "Player of the year"),
    award("walter_camp", "Walter Camp Award", "Player of the year"),
    award("hornung", "Paul Hornung Award", "Most versatile player"),
    award("davey_obrien", "Davey O'Brien Award", "Best quarterback"),
    award(
        "unitas",
        "Johnny Unitas Golden Arm Award",
        "Best senior quarterback",
    ),
    award("doak_walker", "Doak Walker Award", "Best running back"),
    award("biletnikoff", "Biletnikoff Award", "Best receiver"),
    award("mackey", "John Mackey Award", "Best tight end"),
    award("outland", "Outland Trophy", "Best interior lineman"),
    award("rimington", "Rimington Trophy", "Best center"),
    award(
        "bednarik",
        "Chuck Bednarik Award",
        "Defensive player of the year",
    ),
    award(
        "nagurski",
        "Bronko Nagurski Trophy",
        "Best defensive player",
    ),
    award("lombardi", "Lombardi Award", "Best lineman or linebacker"),
    award("hendricks", "Ted Hendricks Award", "Best defensive end"),
    award("butkus", "Dick Butkus Award", "Best linebacker"),
    award("thorpe", "Jim Thorpe Award", "Best defensive back"),
    award("groza", "Lou Groza Award", "Best kicker"),
    award("ray_guy", "Ray Guy Award", "Best punter"),
    award("return", "Jet Award", "Best return specialist"),
];

/// The award with this key.
pub fn find(key: &str) -> Option<&'static AwardInfo> {
    AWARDS.iter().find(|a| a.key == key)
}

/// Where an award falls in `AWARDS`; unknown keys go last.
pub fn order(key: &str) -> usize {
    AWARDS
        .iter()
        .position(|a| a.key == key)
        .unwrap_or(AWARDS.len())
}

/// An award to save: which award, and which of the coach's players won it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerAwardInput {
    pub award: String,
    pub player_id: i64,
}

/// A saved award, with the winner's name as the roster has it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PlayerAward {
    pub award: String,
    pub player_id: i64,
    pub first_name: Option<String>,
    pub last_name: String,
    /// The player's position that season, else their usual one.
    pub position: Option<String>,
}

/// A season's awards won by the coach's players.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonPlayerAwards {
    pub season_id: i64,
    /// The coach's team that season; `None` when the coach had no job.
    pub team: Option<Team>,
    /// In the order of `AWARDS`.
    pub awards: Vec<PlayerAward>,
}

/// Checks a season's awards before they replace the saved ones: each award is
/// one the app knows, and given once. Error fields name the row, like
/// `awards.2.award`.
pub fn validate(awards: &[PlayerAwardInput]) -> AppResult<()> {
    let mut seen = HashSet::new();
    for (row, input) in awards.iter().enumerate() {
        let field = format!("awards.{row}.award");
        let Some(info) = find(input.award.trim()) else {
            return Err(AppError::validation(
                field,
                "Choose an award from the list.",
            ));
        };
        if !seen.insert(info.key) {
            return Err(AppError::validation(
                field,
                format!(
                    "The {} has one winner a season, and it is already given.",
                    info.name
                ),
            ));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(award: &str, player_id: i64) -> PlayerAwardInput {
        PlayerAwardInput {
            award: award.into(),
            player_id,
        }
    }

    fn field(err: AppError) -> String {
        match err {
            AppError::Validation { field, .. } => field,
            other => panic!("not a validation error: {other}"),
        }
    }

    #[test]
    fn award_keys_are_unique_and_short() {
        let keys: HashSet<_> = AWARDS.iter().map(|a| a.key).collect();
        assert_eq!(keys.len(), AWARDS.len());
        assert!(AWARDS.iter().all(|a| (1..=40).contains(&a.key.len())));
        assert_eq!(AWARDS[0].name, "Heisman Trophy");
    }

    #[test]
    fn awards_must_be_known_and_given_once() {
        // One player can win several awards.
        assert!(validate(&[input("heisman", 1), input("davey_obrien", 1)]).is_ok());
        let err = validate(&[input("best_mascot", 1)]).unwrap_err();
        assert_eq!(err.to_string(), "Choose an award from the list.");
        let err = validate(&[input("heisman", 1), input("heisman", 2)]).unwrap_err();
        assert_eq!(
            err.to_string(),
            "The Heisman Trophy has one winner a season, and it is already given."
        );
        assert_eq!(field(err), "awards.1.award");
    }

    #[test]
    fn unknown_awards_sort_last() {
        assert_eq!(order("heisman"), 0);
        assert_eq!(order("gone"), AWARDS.len());
    }
}
