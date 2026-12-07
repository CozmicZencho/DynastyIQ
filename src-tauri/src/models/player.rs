//! Players and their season-by-season roster entries.

use serde::{Deserialize, Serialize};

use super::enums::ClassYear;
use super::validate::*;
use crate::error::AppResult;

#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Player {
    pub id: i64,
    pub dynasty_id: i64,
    pub first_name: Option<String>,
    pub last_name: String,
    pub position: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerInput {
    /// Optional: game screens often show only an initial ("R.Phenix").
    pub first_name: Option<String>,
    pub last_name: String,
    pub position: Option<String>,
}

impl PlayerInput {
    pub fn validated(self) -> AppResult<Self> {
        Ok(Self {
            first_name: optional_text("firstName", "a first name", self.first_name.as_deref(), 50)?,
            last_name: required_text("lastName", "a last name", &self.last_name, 50)?,
            position: optional_text("position", "a position", self.position.as_deref(), 10)?
                .map(|p| p.to_uppercase()),
        })
    }
}

/// A player on a team's roster in one season.
#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct RosterEntry {
    pub id: i64,
    pub player_id: i64,
    pub team_season_id: i64,
    pub jersey_number: Option<i64>,
    pub class_year: Option<ClassYear>,
    pub redshirt: bool,
    pub position: Option<String>,
    pub overall: Option<i64>,
    pub first_name: Option<String>,
    pub last_name: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RosterEntryInput {
    pub jersey_number: Option<i64>,
    pub class_year: Option<ClassYear>,
    #[serde(default)]
    pub redshirt: bool,
    pub position: Option<String>,
    pub overall: Option<i64>,
}

impl RosterEntryInput {
    pub fn validated(self) -> AppResult<Self> {
        optional_in_range(
            "jerseyNumber",
            "the jersey number",
            self.jersey_number,
            0,
            99,
        )?;
        optional_in_range("overall", "the overall rating", self.overall, 1, 99)?;
        Ok(Self {
            position: optional_text("position", "a position", self.position.as_deref(), 10)?
                .map(|p| p.to_uppercase()),
            ..self
        })
    }
}
