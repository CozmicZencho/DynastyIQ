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

/// How fast a player develops, as the roster's DEV icon shows it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[serde(rename_all = "lowercase")]
#[sqlx(rename_all = "lowercase")]
pub enum DevTrait {
    Normal,
    Impact,
    Star,
    Elite,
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

impl ClassYear {
    pub const ALL: [ClassYear; 4] = [Self::Fr, Self::So, Self::Jr, Self::Sr];

    /// 0 for freshmen through 3 for seniors.
    pub fn index(self) -> i64 {
        match self {
            Self::Fr => 0,
            Self::So => 1,
            Self::Jr => 2,
            Self::Sr => 3,
        }
    }

    pub fn abbreviation(self) -> &'static str {
        match self {
            Self::Fr => "FR",
            Self::So => "SO",
            Self::Jr => "JR",
            Self::Sr => "SR",
        }
    }

    /// The class as the game shows it: "FR", or "FR (RS)" once the player has redshirted.
    pub fn label(self, redshirted: bool) -> String {
        if redshirted {
            format!("{} (RS)", self.abbreviation())
        } else {
            self.abbreviation().to_owned()
        }
    }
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

/// A Top 25 poll. Each dynasty chooses which ones it keeps.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, sqlx::Type)]
#[serde(rename_all = "snake_case")]
#[sqlx(rename_all = "snake_case")]
pub enum Poll {
    Ap,
    Coaches,
    Cfp,
}

impl Poll {
    pub fn label(self) -> &'static str {
        match self {
            Self::Ap => "AP poll",
            Self::Coaches => "Coaches poll",
            Self::Cfp => "CFP rankings",
        }
    }
}

/// When a team's season rank was taken.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[serde(rename_all = "snake_case")]
#[sqlx(rename_all = "snake_case")]
pub enum RankMoment {
    Preseason,
    Final,
}

#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize, sqlx::Type,
)]
#[serde(rename_all = "snake_case")]
#[sqlx(rename_all = "snake_case")]
pub enum PlayoffRound {
    FirstRound,
    Quarterfinal,
    Semifinal,
    Championship,
}

impl PlayoffRound {
    pub const ALL: [PlayoffRound; 4] = [
        Self::FirstRound,
        Self::Quarterfinal,
        Self::Semifinal,
        Self::Championship,
    ];

    /// How many games the round has.
    pub fn games(self) -> i64 {
        match self {
            Self::FirstRound | Self::Quarterfinal => 4,
            Self::Semifinal => 2,
            Self::Championship => 1,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::FirstRound => "first round",
            Self::Quarterfinal => "quarterfinal",
            Self::Semifinal => "semifinal",
            Self::Championship => "national championship",
        }
    }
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
        assert_eq!(serde_json::to_value(Poll::Ap).unwrap(), "ap");
        assert_eq!(
            serde_json::to_value(PlayoffRound::FirstRound).unwrap(),
            "first_round"
        );
    }

    #[test]
    fn class_labels_show_redshirts() {
        assert_eq!(ClassYear::Fr.label(false), "FR");
        assert_eq!(ClassYear::Fr.label(true), "FR (RS)");
        assert_eq!(ClassYear::Sr.label(true), "SR (RS)");
    }
}
