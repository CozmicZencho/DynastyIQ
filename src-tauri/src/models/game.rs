//! Scheduled and played games.

use serde::{Deserialize, Serialize};

use super::dynasty::validate_week;
use super::enums::{GamePhase, GameStatus};
use super::validate::*;
use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    pub id: i64,
    pub season_id: i64,
    pub week: i64,
    pub phase: GamePhase,
    pub name: Option<String>,
    pub home_team_id: i64,
    pub away_team_id: i64,
    pub neutral_site: bool,
    pub home_rank: Option<i64>,
    pub away_rank: Option<i64>,
    pub status: GameStatus,
    pub home_score: Option<i64>,
    pub away_score: Option<i64>,
    pub overtime_periods: i64,
    /// The CPU simulated the game instead of the user playing it.
    pub simulated: bool,
}

/// The schedule details of a game: who, when, and where.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameInput {
    pub week: i64,
    pub phase: GamePhase,
    pub name: Option<String>,
    pub home_team_id: i64,
    pub away_team_id: i64,
    #[serde(default)]
    pub neutral_site: bool,
    pub home_rank: Option<i64>,
    pub away_rank: Option<i64>,
}

impl GameInput {
    pub fn validated(self) -> AppResult<Self> {
        validate_week("week", self.week)?;
        super::calendar::check_phase(self.week, self.phase)?;
        if self.home_team_id == self.away_team_id {
            return Err(AppError::validation(
                "awayTeamId",
                "A team cannot play itself.",
            ));
        }
        optional_in_range("homeRank", "the home team's rank", self.home_rank, 1, 25)?;
        optional_in_range("awayRank", "the away team's rank", self.away_rank, 1, 25)?;
        Ok(Self {
            name: optional_text("name", "a game name", self.name.as_deref(), 100)?,
            ..self
        })
    }
}

/// Points scored by one team in one period: 1-4 are quarters, 5 is the first overtime.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PeriodScore {
    pub team_id: i64,
    pub period: i64,
    pub points: i64,
}

/// The final result of a game. Period scores are optional, but when given
/// they must add up to each team's final score.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameResult {
    pub home_score: i64,
    pub away_score: i64,
    #[serde(default)]
    pub overtime_periods: i64,
    #[serde(default)]
    pub period_scores: Vec<PeriodScore>,
}

impl GameResult {
    pub fn validate_for(&self, game: &Game) -> AppResult<()> {
        not_negative("homeScore", "the home score", Some(self.home_score))?;
        not_negative("awayScore", "the away score", Some(self.away_score))?;
        in_range(
            "overtimePeriods",
            "overtime periods",
            self.overtime_periods,
            0,
            20,
        )?;
        if self.home_score == self.away_score {
            return Err(AppError::validation(
                "awayScore",
                "College football games cannot end in a tie.",
            ));
        }
        let last_period = 4 + self.overtime_periods;

        for score in &self.period_scores {
            if score.team_id != game.home_team_id && score.team_id != game.away_team_id {
                return Err(AppError::validation(
                    "periodScores",
                    "A period score is for a team not in this game.",
                ));
            }
            in_range("periodScores", "the period", score.period, 1, last_period)?;
            not_negative("periodScores", "points", Some(score.points))?;
        }
        let mut seen = std::collections::HashSet::new();
        if !self
            .period_scores
            .iter()
            .all(|s| seen.insert((s.team_id, s.period)))
        {
            return Err(AppError::validation(
                "periodScores",
                "A period is listed twice for the same team.",
            ));
        }

        for (team_id, final_score, label) in [
            (game.home_team_id, self.home_score, "home"),
            (game.away_team_id, self.away_score, "away"),
        ] {
            let periods: Vec<&PeriodScore> = self
                .period_scores
                .iter()
                .filter(|s| s.team_id == team_id)
                .collect();
            if periods.is_empty() {
                continue;
            }
            let total: i64 = periods.iter().map(|s| s.points).sum();
            if total != final_score {
                return Err(AppError::validation(
                    "periodScores",
                    format!(
                        "The {label} team's period scores add up to {total}, not the final score {final_score}."
                    ),
                ));
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn game() -> Game {
        Game {
            id: 1,
            season_id: 1,
            week: 3,
            phase: GamePhase::RegularSeason,
            name: None,
            home_team_id: 10,
            away_team_id: 20,
            neutral_site: false,
            home_rank: Some(1),
            away_rank: Some(5),
            status: GameStatus::Scheduled,
            home_score: None,
            away_score: None,
            overtime_periods: 0,
            simulated: false,
        }
    }

    fn quarters(team_id: i64, points: [i64; 4]) -> Vec<PeriodScore> {
        points
            .iter()
            .enumerate()
            .map(|(i, &p)| PeriodScore {
                team_id,
                period: i as i64 + 1,
                points: p,
            })
            .collect()
    }

    #[test]
    fn period_scores_must_add_up() {
        let mut scores = quarters(10, [7, 7, 14, 28]);
        scores.extend(quarters(20, [7, 3, 10, 0]));
        let result = GameResult {
            home_score: 56,
            away_score: 20,
            overtime_periods: 0,
            period_scores: scores,
        };
        assert!(result.validate_for(&game()).is_ok());

        let wrong = GameResult {
            home_score: 55,
            ..result
        };
        assert_eq!(
            wrong.validate_for(&game()).unwrap_err().to_string(),
            "The home team's period scores add up to 56, not the final score 55."
        );
    }

    #[test]
    fn overtime_periods_allow_extra_periods() {
        let mut scores = quarters(10, [7, 0, 7, 0]);
        scores.push(PeriodScore {
            team_id: 10,
            period: 5,
            points: 6,
        });
        let result = GameResult {
            home_score: 20,
            away_score: 14,
            overtime_periods: 0,
            period_scores: scores.clone(),
        };
        assert!(
            result.validate_for(&game()).is_err(),
            "period 5 needs an overtime"
        );
        let result = GameResult {
            overtime_periods: 1,
            ..result
        };
        assert!(result.validate_for(&game()).is_ok());
    }

    #[test]
    fn schedule_input_rules() {
        let input = GameInput {
            week: 0,
            phase: GamePhase::RegularSeason,
            name: Some("  ".into()),
            home_team_id: 1,
            away_team_id: 1,
            neutral_site: false,
            home_rank: None,
            away_rank: None,
        };
        assert_eq!(
            input.clone().validated().unwrap_err().to_string(),
            "A team cannot play itself."
        );
        let ok = GameInput {
            away_team_id: 2,
            ..input
        }
        .validated()
        .unwrap();
        assert_eq!(ok.name, None);
    }
}
