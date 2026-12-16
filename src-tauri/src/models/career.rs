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

/// What deleting a season removes, shown before the user confirms.
/// Only the dynasty's latest season can be deleted, and never its first.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonDeletion {
    pub season: super::Season,
    /// Games on the schedule, played or not, with their box scores and player lines.
    pub games: i64,
    /// Players on that season's rosters.
    pub roster_players: i64,
    /// Of those, players who appear in no other season and are removed from the dynasty.
    pub players_removed: i64,
    /// Recorded Top 25 polls.
    pub polls: i64,
    /// Players on All-American lists.
    pub all_americans: i64,
    /// Playoff seeds or results are recorded.
    pub playoff: bool,
    /// Team or player season totals are recorded.
    pub season_totals: bool,
    /// Other teams' rosters kept for scouting (Scouting page).
    pub scouted_rosters: i64,
    /// How the coach's jobs change, in words ("The move to Oregon is undone; the coach is back at Maryland.").
    pub job_changes: Vec<String>,
}

/// "head coach", for messages.
pub fn role_label(role: CoachRole) -> &'static str {
    match role {
        CoachRole::HeadCoach => "head coach",
        CoachRole::OffensiveCoordinator => "offensive coordinator",
        CoachRole::DefensiveCoordinator => "defensive coordinator",
    }
}
