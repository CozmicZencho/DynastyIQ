//! Polls: which ones a dynasty keeps, team season ranks, and recorded Top 25s.

use serde::{Deserialize, Serialize};

use super::enums::{Poll, RankMoment};
use super::validate::*;
use crate::error::{AppError, AppResult};

/// A poll the dynasty keeps.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct TrackedPoll {
    pub poll: Poll,
    /// Whether the whole final Top 25 is recorded, not only the user's team.
    #[serde(default)]
    pub final_top_25: bool,
}

/// A team's preseason or final rank. `rank: None` means the team was unranked.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct TeamSeasonRank {
    pub team_season_id: i64,
    pub poll: Poll,
    pub moment: RankMoment,
    pub rank: Option<i64>,
}

/// A recorded Top 25: a weekly poll, or the final poll when `week` is `None`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PollRelease {
    pub id: i64,
    pub season_id: i64,
    pub poll: Poll,
    pub week: Option<i64>,
    #[sqlx(skip)]
    pub entries: Vec<PollEntry>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PollEntry {
    pub rank: i64,
    pub team_id: i64,
    /// Poll points, when the game's poll table showed them.
    #[serde(default)]
    pub points: Option<i64>,
    /// First-place votes, shown after the name ("Maryland (65)").
    #[serde(default)]
    pub first_place_votes: Option<i64>,
}

/// Everything the Rankings page shows for one season.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonRankings {
    pub season: super::Season,
    /// The coach's team that season; `None` if the coach had no job.
    pub team: Option<super::Team>,
    pub polls: Vec<TrackedPoll>,
    /// The coach's team's recorded preseason and final ranks.
    pub team_ranks: Vec<TeamSeasonRank>,
    pub releases: Vec<PollRelease>,
}

/// Checks a Top 25: ranks 1-25, each rank and team at most once. Spots can be empty.
pub fn validate_entries(entries: &[PollEntry]) -> AppResult<()> {
    let mut ranks = std::collections::HashSet::new();
    let mut teams = std::collections::HashSet::new();
    for entry in entries {
        in_range("rank", "a rank", entry.rank, 1, 25)?;
        not_negative("points", "the points", entry.points)?;
        not_negative(
            "firstPlaceVotes",
            "first-place votes",
            entry.first_place_votes,
        )?;
        if !ranks.insert(entry.rank) {
            return Err(AppError::validation(
                "rank",
                format!("Rank {} is filled in twice.", entry.rank),
            ));
        }
        if !teams.insert(entry.team_id) {
            return Err(AppError::validation(
                "teamId",
                format!("A team appears twice (at rank {}).", entry.rank),
            ));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_top_25_may_have_empty_spots_but_no_repeats() {
        let e = |rank, team_id| PollEntry {
            rank,
            team_id,
            ..Default::default()
        };
        assert!(validate_entries(&[e(1, 10), e(7, 11), e(25, 12)]).is_ok());
        assert_eq!(
            validate_entries(&[e(1, 10), e(1, 11)])
                .unwrap_err()
                .to_string(),
            "Rank 1 is filled in twice."
        );
        assert_eq!(
            validate_entries(&[e(1, 10), e(2, 10)])
                .unwrap_err()
                .to_string(),
            "A team appears twice (at rank 2)."
        );
        assert!(validate_entries(&[e(26, 10)]).is_err());
    }
}
