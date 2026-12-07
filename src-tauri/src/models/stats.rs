//! Team box scores and player statistic lines.
//!
//! Every statistic is optional: `None` means it was not recorded.

use serde::{Deserialize, Serialize};

use super::validate::*;
use crate::error::AppResult;

/// One team's box score in one game.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase", default)]
pub struct TeamGameStats {
    pub game_id: i64,
    pub team_id: i64,
    pub first_downs: Option<i64>,
    pub total_offense: Option<i64>,
    pub total_plays: Option<i64>,
    pub rush_attempts: Option<i64>,
    pub rush_yards: Option<i64>,
    pub rush_tds: Option<i64>,
    pub completions: Option<i64>,
    pub pass_attempts: Option<i64>,
    pub pass_tds: Option<i64>,
    pub passing_yards: Option<i64>,
    pub third_down_conversions: Option<i64>,
    pub third_down_attempts: Option<i64>,
    pub fourth_down_conversions: Option<i64>,
    pub fourth_down_attempts: Option<i64>,
    pub two_point_conversions: Option<i64>,
    pub two_point_attempts: Option<i64>,
    pub red_zone_tds: Option<i64>,
    pub red_zone_fgs: Option<i64>,
    pub red_zone_pct: Option<i64>,
    pub turnovers: Option<i64>,
    pub fumbles_lost: Option<i64>,
    pub interceptions_thrown: Option<i64>,
    pub punt_return_yards: Option<i64>,
    pub kick_return_yards: Option<i64>,
    pub total_yards: Option<i64>,
    pub punts: Option<i64>,
    pub punt_average: Option<f64>,
    pub penalties: Option<i64>,
    pub penalty_yards: Option<i64>,
    pub time_of_possession_seconds: Option<i64>,
}

impl TeamGameStats {
    pub fn validate(&self) -> AppResult<()> {
        for (field, label, value) in [
            ("firstDowns", "first downs", self.first_downs),
            ("totalPlays", "total plays", self.total_plays),
            ("rushAttempts", "rush attempts", self.rush_attempts),
            ("rushTds", "rushing touchdowns", self.rush_tds),
            ("completions", "completions", self.completions),
            ("passAttempts", "pass attempts", self.pass_attempts),
            ("passTds", "passing touchdowns", self.pass_tds),
            (
                "thirdDownConversions",
                "third-down conversions",
                self.third_down_conversions,
            ),
            (
                "thirdDownAttempts",
                "third-down attempts",
                self.third_down_attempts,
            ),
            (
                "fourthDownConversions",
                "fourth-down conversions",
                self.fourth_down_conversions,
            ),
            (
                "fourthDownAttempts",
                "fourth-down attempts",
                self.fourth_down_attempts,
            ),
            (
                "twoPointConversions",
                "two-point conversions",
                self.two_point_conversions,
            ),
            (
                "twoPointAttempts",
                "two-point attempts",
                self.two_point_attempts,
            ),
            ("redZoneTds", "red zone touchdowns", self.red_zone_tds),
            ("redZoneFgs", "red zone field goals", self.red_zone_fgs),
            ("turnovers", "turnovers", self.turnovers),
            ("fumblesLost", "fumbles lost", self.fumbles_lost),
            (
                "interceptionsThrown",
                "interceptions",
                self.interceptions_thrown,
            ),
            ("punts", "punts", self.punts),
            ("penalties", "penalties", self.penalties),
            ("penaltyYards", "penalty yards", self.penalty_yards),
        ] {
            not_negative(field, label, value)?;
        }
        optional_in_range(
            "redZonePct",
            "the red zone percentage",
            self.red_zone_pct,
            0,
            100,
        )?;
        optional_in_range(
            "timeOfPossessionSeconds",
            "time of possession",
            self.time_of_possession_seconds,
            0,
            3600,
        )?;
        if self.punt_average.is_some_and(|a| a < 0.0 || !a.is_finite()) {
            return Err(crate::error::AppError::validation(
                "puntAverage",
                "The punt average cannot be negative.",
            ));
        }
        not_more_than(
            "completions",
            "completions",
            self.completions,
            "pass attempts",
            self.pass_attempts,
        )?;
        not_more_than(
            "thirdDownConversions",
            "third-down conversions",
            self.third_down_conversions,
            "attempts",
            self.third_down_attempts,
        )?;
        not_more_than(
            "fourthDownConversions",
            "fourth-down conversions",
            self.fourth_down_conversions,
            "attempts",
            self.fourth_down_attempts,
        )?;
        not_more_than(
            "twoPointConversions",
            "two-point conversions",
            self.two_point_conversions,
            "attempts",
            self.two_point_attempts,
        )?;
        Ok(())
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase", default)]
pub struct PassingLine {
    pub game_id: i64,
    pub player_id: i64,
    pub team_id: i64,
    pub rating: Option<f64>,
    pub yards: Option<i64>,
    pub tds: Option<i64>,
    pub interceptions: Option<i64>,
    pub long: Option<i64>,
    pub sacks: Option<i64>,
    pub completions: Option<i64>,
    pub attempts: Option<i64>,
}

impl PassingLine {
    pub fn validate(&self) -> AppResult<()> {
        not_negative("tds", "touchdowns", self.tds)?;
        not_negative("interceptions", "interceptions", self.interceptions)?;
        not_negative("sacks", "sacks", self.sacks)?;
        not_negative("completions", "completions", self.completions)?;
        not_negative("attempts", "attempts", self.attempts)?;
        not_more_than(
            "completions",
            "completions",
            self.completions,
            "attempts",
            self.attempts,
        )
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase", default)]
pub struct RushingLine {
    pub game_id: i64,
    pub player_id: i64,
    pub team_id: i64,
    pub carries: Option<i64>,
    pub yards: Option<i64>,
    pub tds: Option<i64>,
    pub fumbles: Option<i64>,
    pub broken_tackles: Option<i64>,
    pub yards_after_contact: Option<i64>,
    pub long: Option<i64>,
    pub runs_20_plus: Option<i64>,
}

impl RushingLine {
    pub fn validate(&self) -> AppResult<()> {
        not_negative("carries", "carries", self.carries)?;
        not_negative("tds", "touchdowns", self.tds)?;
        not_negative("fumbles", "fumbles", self.fumbles)?;
        not_negative("brokenTackles", "broken tackles", self.broken_tackles)?;
        not_negative("runs20Plus", "20+ yard runs", self.runs_20_plus)?;
        not_more_than(
            "runs20Plus",
            "20+ yard runs",
            self.runs_20_plus,
            "carries",
            self.carries,
        )
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase", default)]
pub struct ReceivingLine {
    pub game_id: i64,
    pub player_id: i64,
    pub team_id: i64,
    pub receptions: Option<i64>,
    pub yards: Option<i64>,
    pub tds: Option<i64>,
    pub run_after_catch: Option<i64>,
    pub long: Option<i64>,
    pub drops: Option<i64>,
}

impl ReceivingLine {
    pub fn validate(&self) -> AppResult<()> {
        not_negative("receptions", "receptions", self.receptions)?;
        not_negative("tds", "touchdowns", self.tds)?;
        not_negative("drops", "drops", self.drops)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn team_stats_rules() {
        let ok = TeamGameStats {
            completions: Some(24),
            pass_attempts: Some(27),
            red_zone_pct: Some(71),
            ..Default::default()
        };
        assert!(ok.validate().is_ok());
        let bad = TeamGameStats {
            completions: Some(28),
            ..ok.clone()
        };
        assert_eq!(
            bad.validate().unwrap_err().to_string(),
            "Completions (28) cannot be more than pass attempts (27)."
        );
        let bad = TeamGameStats {
            time_of_possession_seconds: Some(4000),
            ..ok
        };
        assert!(bad.validate().is_err());
    }

    #[test]
    fn negative_yards_are_allowed_but_negative_counts_are_not() {
        assert!(
            RushingLine {
                yards: Some(-4),
                carries: Some(2),
                ..Default::default()
            }
            .validate()
            .is_ok()
        );
        assert!(
            RushingLine {
                carries: Some(-1),
                ..Default::default()
            }
            .validate()
            .is_err()
        );
    }
}
