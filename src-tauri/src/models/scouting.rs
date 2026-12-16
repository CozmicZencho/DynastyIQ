//! Other teams' rosters, read from the game's Rosters screen for scouting.
//!
//! They are kept apart from the coach's roster: a scouted player is a name on
//! a team's list for one season, not a player of the dynasty, so it never
//! mixes with the coach's players, their statistics or their careers. The
//! team's overall, offense and defense ratings are kept on its `team_season`.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use super::Team;
use super::enums::ClassYear;
use super::validate::{optional_in_range, optional_text, required_text};
use crate::error::{AppError, AppResult};

/// One player on another team's roster.
#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ScoutedPlayer {
    /// As the screen shows it, like "G.Godleveske".
    pub name: String,
    pub class_year: Option<ClassYear>,
    /// Has used their redshirt ("SO (RS)").
    pub redshirted: bool,
    /// Sitting out this season to save a year (the RS column's mark).
    pub redshirting: bool,
    pub position: Option<String>,
    pub overall: Option<i64>,
}

impl ScoutedPlayer {
    pub fn validated(self) -> AppResult<Self> {
        let name = required_text("name", "the player's name", &self.name, 60)?;
        optional_in_range("overall", "the overall rating", self.overall, 1, 99)?;
        if self.redshirting && self.redshirted {
            return Err(AppError::validation(
                "redshirting",
                "A player who has already redshirted cannot redshirt again.",
            ));
        }
        Ok(Self {
            name,
            position: optional_text("position", "a position", self.position.as_deref(), 10)?
                .map(|p| p.to_uppercase()),
            ..self
        })
    }
}

/// A team's overall, offense and defense ratings (1-99), as the game shows them.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamRatings {
    pub overall: Option<i64>,
    pub offense: Option<i64>,
    pub defense: Option<i64>,
}

impl TeamRatings {
    pub fn validate(&self) -> AppResult<()> {
        optional_in_range(
            "ratings.overall",
            "the team's overall rating",
            self.overall,
            1,
            99,
        )?;
        optional_in_range("ratings.offense", "the offense rating", self.offense, 1, 99)?;
        optional_in_range("ratings.defense", "the defense rating", self.defense, 1, 99)
    }

    pub fn is_empty(&self) -> bool {
        self.overall.is_none() && self.offense.is_none() && self.defense.is_none()
    }
}

/// Another team's roster for a season, to save whole.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoutedRosterInput {
    pub ratings: TeamRatings,
    pub players: Vec<ScoutedPlayer>,
}

impl ScoutedRosterInput {
    /// Checks every player; error fields name the row, like `players.3.overall`.
    pub fn validated(self) -> AppResult<Self> {
        self.ratings.validate()?;
        let mut seen = HashSet::new();
        let mut players = Vec::with_capacity(self.players.len());
        for (row, player) in self.players.into_iter().enumerate() {
            let in_row = |error: AppError| match error {
                AppError::Validation { field, message } => {
                    AppError::validation(format!("players.{row}.{field}"), message)
                }
                other => other,
            };
            let player = player.validated().map_err(in_row)?;
            if !seen.insert(player.name.to_lowercase()) {
                return Err(AppError::validation(
                    format!("players.{row}.name"),
                    format!("{} is on the list twice.", player.name),
                ));
            }
            players.push(player);
        }
        Ok(Self {
            ratings: self.ratings,
            players,
        })
    }
}

/// Another team's roster for a season, as saved.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoutedRoster {
    pub season_id: i64,
    pub team: Team,
    pub ratings: TeamRatings,
    /// Best overall first, then by name.
    pub players: Vec<ScoutedPlayer>,
}

/// A team with a roster saved for a season, for the list on the Scouting page.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoutedRosterSummary {
    pub team: Team,
    pub ratings: TeamRatings,
    pub players: i64,
}

/// Best overall first (players without one last), then by name.
pub fn sort_players(players: &mut [ScoutedPlayer]) {
    players.sort_by(|a, b| {
        b.overall
            .unwrap_or(0)
            .cmp(&a.overall.unwrap_or(0))
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn player(name: &str, overall: i64) -> ScoutedPlayer {
        ScoutedPlayer {
            name: name.into(),
            overall: Some(overall),
            ..Default::default()
        }
    }

    #[test]
    fn players_are_checked_by_row() {
        let input = ScoutedRosterInput {
            ratings: TeamRatings::default(),
            players: vec![player("G.Godleveske", 99), player("S.Turbin", 100)],
        };
        let Err(AppError::Validation { field, .. }) = input.validated() else {
            panic!("expected a validation error");
        };
        assert_eq!(field, "players.1.overall");
    }

    #[test]
    fn a_name_on_the_list_twice_is_refused() {
        let input = ScoutedRosterInput {
            ratings: TeamRatings::default(),
            players: vec![player("A.Lopez", 97), player("a.lopez ", 96)],
        };
        let Err(AppError::Validation { field, message }) = input.validated() else {
            panic!("expected a validation error");
        };
        assert_eq!(field, "players.1.name");
        assert_eq!(message, "a.lopez is on the list twice.");
    }

    #[test]
    fn ratings_and_redshirts_are_checked() {
        let ratings = TeamRatings {
            offense: Some(0),
            ..Default::default()
        };
        assert!(ratings.validate().is_err());
        let both = ScoutedPlayer {
            redshirted: true,
            redshirting: true,
            ..player("B.Hahn", 75)
        };
        assert!(both.validated().is_err());
        let fine = ScoutedPlayer {
            position: Some(" ledg ".into()),
            ..player(" D.Turner ", 86)
        }
        .validated()
        .unwrap();
        assert_eq!(
            (fine.name.as_str(), fine.position.as_deref()),
            ("D.Turner", Some("LEDG"))
        );
    }

    #[test]
    fn best_overall_first() {
        let mut players = vec![
            player("B", 80),
            ScoutedPlayer {
                name: "Z".into(),
                ..Default::default()
            },
            player("a", 80),
            player("C", 90),
        ];
        sort_players(&mut players);
        let names: Vec<&str> = players.iter().map(|p| p.name.as_str()).collect();
        assert_eq!(names, ["C", "a", "B", "Z"]);
    }
}
