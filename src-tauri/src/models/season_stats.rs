//! Your team's season totals (and its players', in `season_players`), as the game's season statistics tables show them.

use serde::{Deserialize, Serialize};

use super::dynasty::Team;
use super::player::{ReturningPlayer, RosterEntry};
use super::season_players::SeasonPlayerLines;
use super::validate::{in_range, not_negative, optional_in_range};
use crate::error::AppResult;

/// Your team's totals for one season. Every value is optional. Values the game
/// calculates (per-game averages, turnover margin) are not kept.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase", default)]
pub struct TeamSeasonStats {
    pub games: Option<i64>,
    // Offense
    pub points: Option<i64>,
    pub total_yards: Option<i64>,
    pub pass_yards: Option<i64>,
    pub pass_tds: Option<i64>,
    pub rush_yards: Option<i64>,
    pub rush_tds: Option<i64>,
    pub first_downs: Option<i64>,
    // Defense
    pub points_allowed: Option<i64>,
    pub yards_allowed: Option<i64>,
    pub pass_yards_allowed: Option<i64>,
    pub rush_yards_allowed: Option<i64>,
    pub sacks: Option<i64>,
    // Turnovers
    pub interceptions_thrown: Option<i64>,
    pub fumbles_lost: Option<i64>,
    pub interceptions: Option<i64>,
    pub fumbles_recovered: Option<i64>,
}

/// The stored columns, in the order of `TeamSeasonStats::values`.
pub const TEAM_SEASON_COLUMNS: [&str; 17] = [
    "games",
    "points",
    "total_yards",
    "pass_yards",
    "pass_tds",
    "rush_yards",
    "rush_tds",
    "first_downs",
    "points_allowed",
    "yards_allowed",
    "pass_yards_allowed",
    "rush_yards_allowed",
    "sacks",
    "interceptions_thrown",
    "fumbles_lost",
    "interceptions",
    "fumbles_recovered",
];

/// Yardage can be negative (a season of sacks), within reason.
const MAX_YARDS: i64 = 20_000;

impl TeamSeasonStats {
    /// The values in the order of `TEAM_SEASON_COLUMNS`.
    pub fn values(&self) -> [Option<i64>; 17] {
        [
            self.games,
            self.points,
            self.total_yards,
            self.pass_yards,
            self.pass_tds,
            self.rush_yards,
            self.rush_tds,
            self.first_downs,
            self.points_allowed,
            self.yards_allowed,
            self.pass_yards_allowed,
            self.rush_yards_allowed,
            self.sacks,
            self.interceptions_thrown,
            self.fumbles_lost,
            self.interceptions,
            self.fumbles_recovered,
        ]
    }

    pub fn is_empty(&self) -> bool {
        self.values().iter().all(Option::is_none)
    }

    pub fn validate(&self) -> AppResult<()> {
        optional_in_range("games", "games played", self.games, 0, 20)?;
        for (field, label, value) in [
            ("points", "points", self.points),
            ("passTds", "passing touchdowns", self.pass_tds),
            ("rushTds", "rushing touchdowns", self.rush_tds),
            ("firstDowns", "first downs", self.first_downs),
            ("pointsAllowed", "points allowed", self.points_allowed),
            ("sacks", "sacks", self.sacks),
            (
                "interceptionsThrown",
                "interceptions thrown",
                self.interceptions_thrown,
            ),
            ("fumblesLost", "fumbles lost", self.fumbles_lost),
            ("interceptions", "interceptions", self.interceptions),
            (
                "fumblesRecovered",
                "fumbles recovered",
                self.fumbles_recovered,
            ),
        ] {
            not_negative(field, label, value)?;
        }
        for (field, label, value) in [
            ("totalYards", "total yards", self.total_yards),
            ("passYards", "passing yards", self.pass_yards),
            ("rushYards", "rushing yards", self.rush_yards),
            ("yardsAllowed", "yards allowed", self.yards_allowed),
            (
                "passYardsAllowed",
                "passing yards allowed",
                self.pass_yards_allowed,
            ),
            (
                "rushYardsAllowed",
                "rushing yards allowed",
                self.rush_yards_allowed,
            ),
        ] {
            if let Some(yards) = value {
                in_range(field, label, yards, -MAX_YARDS, MAX_YARDS)?;
            }
        }
        Ok(())
    }
}

/// A season's totals for the coach's team.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonTotals {
    pub season_id: i64,
    /// The coach's team that season; None when the coach had no job.
    pub team: Option<Team>,
    /// All empty until saved.
    pub stats: TeamSeasonStats,
    /// Players' season totals, by category; empty until saved.
    pub players: SeasonPlayerLines,
    /// What the team's recorded game lines add up to for each player, to compare
    /// with `players`. `games` is the number of game lines. Defense is always empty.
    pub game_totals: SeasonPlayerLines,
    /// What the team's recorded games add up to (`games` counts games with a
    /// final score); a value no game recorded is empty, and sacks always are.
    pub team_game_totals: TeamSeasonStats,
    /// That season's roster, to choose players from.
    pub roster: Vec<RosterEntry>,
    /// Last season's players not on this roster yet.
    pub returning: Vec<ReturningPlayer>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::error::AppError;

    #[test]
    fn values_follow_the_column_order() {
        let stats = TeamSeasonStats {
            games: Some(11),
            fumbles_recovered: Some(6),
            ..Default::default()
        };
        assert_eq!(stats.values()[0], Some(11));
        assert_eq!(stats.values()[16], Some(6));
        assert_eq!(TEAM_SEASON_COLUMNS[16], "fumbles_recovered");
        assert!(!stats.is_empty());
        assert!(TeamSeasonStats::default().is_empty());
    }

    #[test]
    fn bad_values_name_their_field() {
        let field = |stats: TeamSeasonStats| match stats.validate().unwrap_err() {
            AppError::Validation { field, .. } => field,
            other => panic!("{other:?}"),
        };
        assert_eq!(
            field(TeamSeasonStats {
                games: Some(30),
                ..Default::default()
            }),
            "games"
        );
        assert_eq!(
            field(TeamSeasonStats {
                sacks: Some(-1),
                ..Default::default()
            }),
            "sacks"
        );
        // Negative rushing yards are possible.
        TeamSeasonStats {
            rush_yards: Some(-40),
            ..Default::default()
        }
        .validate()
        .unwrap();
    }
}
