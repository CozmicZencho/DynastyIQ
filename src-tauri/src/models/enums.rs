//! Fixed choices, stored as text in the database.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[serde(rename_all = "snake_case")]
#[sqlx(rename_all = "snake_case")]
pub enum CoachRole {
    HeadCoach,
    OffensiveCoordinator,
    DefensiveCoordinator,
}

/// Why a coaching stint ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[serde(rename_all = "snake_case")]
#[sqlx(rename_all = "snake_case")]
pub enum StintEndReason {
    HiredAway,
    Promoted,
    Fired,
    Resigned,
    Retired,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[serde(rename_all = "snake_case")]
#[sqlx(rename_all = "snake_case")]
pub enum GamePhase {
    RegularSeason,
    ConferenceChampionship,
    Bowl,
    Playoff,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[serde(rename_all = "snake_case")]
#[sqlx(rename_all = "snake_case")]
pub enum GameStatus {
    Scheduled,
    Final,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[serde(rename_all = "UPPERCASE")]
#[sqlx(rename_all = "UPPERCASE")]
pub enum ClassYear {
    Fr,
    So,
    Jr,
    Sr,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[serde(rename_all = "snake_case")]
#[sqlx(rename_all = "snake_case")]
pub enum ScreenType {
    BoxScore,
    Passing,
    Rushing,
    Receiving,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn choices_use_the_same_names_in_json_and_the_database() {
        assert_eq!(
            serde_json::to_value(CoachRole::OffensiveCoordinator).unwrap(),
            "offensive_coordinator"
        );
        assert_eq!(serde_json::to_value(ClassYear::Fr).unwrap(), "FR");
        assert_eq!(
            serde_json::to_value(GamePhase::ConferenceChampionship).unwrap(),
            "conference_championship"
        );
    }
}
