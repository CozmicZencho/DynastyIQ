//! A coach's career: jobs over time, how they changed, and the record in each.
//!
//! The game hires a coach only at the end of a season, and the new job starts
//! in Week 0 of the next season. A coach can be fired during a season, which
//! ends the job that week.

use serde::{Deserialize, Serialize};

use super::dynasty::{Coach, CoachingStint, Team};
use super::enums::{CoachRole, StintEndReason};

/// A new job (or a promotion), recorded in the season the coach was hired.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewJobInput {
    /// The season that ends the old job. The new job starts in Week 0 of the next season.
    pub hired_in_season_id: i64,
    pub team_id: i64,
    pub role: CoachRole,
}

/// Why a job ends without a new one: fired (possibly mid-season), resigned, or retired.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LeaveReason {
    Fired,
    Resigned,
    Retired,
}

impl From<LeaveReason> for StintEndReason {
    fn from(reason: LeaveReason) -> Self {
        match reason {
            LeaveReason::Fired => Self::Fired,
            LeaveReason::Resigned => Self::Resigned,
            LeaveReason::Retired => Self::Retired,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LeaveJobInput {
    pub season_id: i64,
    /// The last week the coach led the team.
    pub week: i64,
    pub reason: LeaveReason,
}

/// Wins and losses in games the coach coached.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Record {
    pub wins: i64,
    pub losses: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CareerJob {
    pub stint: CoachingStint,
    pub team: Team,
    pub record: Record,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Career {
    pub coach: Coach,
    /// Oldest first.
    pub jobs: Vec<CareerJob>,
    pub record: Record,
    /// What `undo_last_change` would undo, in words; empty when there is nothing to undo.
    pub last_change: Option<String>,
}

/// One season in the dynasty overview: its schedule and the team's recorded ranks.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OverviewSeason {
    pub schedule: super::Schedule,
    /// The coach's team's preseason and final ranks, where recorded.
    pub ranks: Vec<super::TeamSeasonRank>,
}

/// A stretch of seasons at one job, or without a job (`job: None`).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OverviewJob {
    pub job: Option<CareerJob>,
    /// Oldest first.
    pub seasons: Vec<OverviewSeason>,
}

/// The whole dynasty: the coach's career, each job, its seasons, and their games.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DynastyOverview {
    pub coach: Coach,
    pub record: Record,
    /// Oldest first.
    pub jobs: Vec<OverviewJob>,
}

/// "head coach", for messages.
pub fn role_label(role: CoachRole) -> &'static str {
    match role {
        CoachRole::HeadCoach => "head coach",
        CoachRole::OffensiveCoordinator => "offensive coordinator",
        CoachRole::DefensiveCoordinator => "defensive coordinator",
    }
}
