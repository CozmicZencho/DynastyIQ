//! The game page: one game seen from the coach's team's side, with its scores and box scores.

use serde::{Deserialize, Serialize};

use super::validate::*;
use super::{GameStatus, PeriodScore, ScheduleGame, Season, Team, TeamGameStats};
use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GamePage {
    pub season: Season,
    pub week: i64,
    pub week_label: String,
    /// The coach's team in this game.
    pub team: Team,
    pub game: ScheduleGame,
    pub status: GameStatus,
    pub overtime_periods: i64,
    /// Points by period, 1-4 for quarters and 5 on for overtimes. Empty when not recorded.
    pub team_periods: Vec<PeriodScore>,
    pub opponent_periods: Vec<PeriodScore>,
    pub team_stats: Option<TeamGameStats>,
    pub opponent_stats: Option<TeamGameStats>,
}

/// The final score from the coach's team's side, with optional points by period.
/// Leaving both scores empty marks the game as not played yet.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameScoreInput {
    pub team_score: Option<i64>,
    pub opponent_score: Option<i64>,
    #[serde(default)]
    pub overtime_periods: i64,
    /// Points in each period, in order; `None` for a period not recorded.
    #[serde(default)]
    pub team_periods: Vec<Option<i64>>,
    #[serde(default)]
    pub opponent_periods: Vec<Option<i64>>,
}

impl GameScoreInput {
    /// The scores, or `None` when the game is not played yet.
    pub fn scores(&self) -> AppResult<Option<(i64, i64)>> {
        match (self.team_score, self.opponent_score) {
            (Some(t), Some(o)) => Ok(Some((t, o))),
            (None, None) => {
                let any_period = self
                    .team_periods
                    .iter()
                    .chain(&self.opponent_periods)
                    .any(Option::is_some);
                if any_period {
                    return Err(AppError::validation(
                        "teamScore",
                        "Enter the final score to go with the quarter scores.",
                    ));
                }
                Ok(None)
            }
            _ => Err(AppError::validation(
                "opponentScore",
                "Enter both scores, or neither.",
            )),
        }
    }

    /// Each team's recorded periods as (period, points). A team's periods are
    /// all or nothing, so they can be checked against its final score.
    pub fn periods(&self) -> AppResult<[Vec<(i64, i64)>; 2]> {
        let last = 4 + self.overtime_periods;
        let side = |field: &str, label: &str, list: &[Option<i64>]| -> AppResult<Vec<(i64, i64)>> {
            if list.len() as i64 > last {
                return Err(AppError::validation(
                    field,
                    format!("There are only {last} periods in this game."),
                ));
            }
            let filled: Vec<(i64, i64)> = list
                .iter()
                .enumerate()
                .filter_map(|(i, p)| p.map(|points| (i as i64 + 1, points)))
                .collect();
            if !filled.is_empty() && (filled.len() as i64) < last {
                return Err(AppError::validation(
                    field,
                    format!("Fill in every period for {label}, or leave them all empty."),
                ));
            }
            for &(_, points) in &filled {
                not_negative(field, "points", Some(points))?;
            }
            Ok(filled)
        };
        Ok([
            side("teamPeriods", "your team", &self.team_periods)?,
            side("opponentPeriods", "the opponent", &self.opponent_periods)?,
        ])
    }
}

impl TeamGameStats {
    /// True when no statistic is recorded.
    pub fn is_empty(&self) -> bool {
        *self
            == TeamGameStats {
                game_id: self.game_id,
                team_id: self.team_id,
                ..Default::default()
            }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(team: Option<i64>, opponent: Option<i64>) -> GameScoreInput {
        GameScoreInput {
            team_score: team,
            opponent_score: opponent,
            ..Default::default()
        }
    }

    #[test]
    fn scores_are_both_or_neither() {
        assert_eq!(input(Some(31), Some(28)).scores().unwrap(), Some((31, 28)));
        assert_eq!(input(None, None).scores().unwrap(), None);
        assert_eq!(
            input(Some(31), None).scores().unwrap_err().to_string(),
            "Enter both scores, or neither."
        );
    }

    #[test]
    fn periods_are_all_or_nothing_per_team() {
        let mut i = input(Some(31), Some(28));
        i.team_periods = vec![Some(7), Some(10), Some(7), Some(7)];
        let [team, opponent] = i.periods().unwrap();
        assert_eq!(team, [(1, 7), (2, 10), (3, 7), (4, 7)]);
        assert!(opponent.is_empty());

        i.opponent_periods = vec![Some(7), None, Some(14), Some(7)];
        assert_eq!(
            i.periods().unwrap_err().to_string(),
            "Fill in every period for the opponent, or leave them all empty."
        );
        i.opponent_periods = vec![Some(7); 5];
        assert_eq!(
            i.periods().unwrap_err().to_string(),
            "There are only 4 periods in this game."
        );
        i.overtime_periods = 1;
        i.team_periods.push(Some(0));
        assert!(i.periods().is_ok());
    }

    #[test]
    fn empty_box_scores_are_noticed() {
        let mut s = TeamGameStats {
            game_id: 1,
            team_id: 2,
            ..Default::default()
        };
        assert!(s.is_empty());
        s.first_downs = Some(20);
        assert!(!s.is_empty());
    }
}
