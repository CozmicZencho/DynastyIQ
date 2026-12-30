//! A season's schedule from the coach's team's point of view.

use serde::{Deserialize, Serialize};

use super::calendar::{WeekKind, check_phase, week_kind, week_label};
use super::dynasty::{Season, Team};
use super::enums::{CoachRole, GamePhase, GameStatus};
use super::game::Game;
use super::validate::{optional_in_range, optional_text};
use crate::error::{AppError, AppResult};

/// Where the coach's team played.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Location {
    Home,
    Away,
    Neutral,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Outcome {
    Win,
    Loss,
}

/// One week of the schedule grid. A week without an opponent has no game (a bye).
/// Scores are optional: a game without them has not been played yet.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleRowInput {
    pub week: i64,
    pub opponent_id: Option<i64>,
    pub location: Location,
    /// Only needed in the bowl weeks, to tell bowls from playoff games.
    pub phase: Option<GamePhase>,
    pub name: Option<String>,
    pub team_rank: Option<i64>,
    pub opponent_rank: Option<i64>,
    pub team_score: Option<i64>,
    pub opponent_score: Option<i64>,
    #[serde(default)]
    pub simulated: bool,
}

impl ScheduleRowInput {
    /// The phase the game is stored with: fixed by the week, except in the bowl weeks.
    pub fn resolved_phase(&self) -> GamePhase {
        match week_kind(self.week) {
            Some(WeekKind::ConferenceChampionship) => GamePhase::ConferenceChampionship,
            Some(WeekKind::Bowl) => self.phase.unwrap_or(GamePhase::Bowl),
            _ => GamePhase::RegularSeason,
        }
    }

    /// Checks one row. Fields are named `week{n}.{field}` so the grid can show the message on its row.
    pub fn validated(self) -> AppResult<Self> {
        let week = self.week;
        let field = |name: &str| format!("week{week}.{name}");
        let label = week_label(week);
        if week_kind(week).is_none() {
            return Err(AppError::validation(
                field("week"),
                format!("{label} is not part of the season."),
            ));
        }
        if self.opponent_id.is_none() {
            return Ok(Self {
                name: None,
                team_rank: None,
                opponent_rank: None,
                team_score: None,
                opponent_score: None,
                simulated: false,
                ..self
            });
        }
        check_phase(week, self.resolved_phase())
            .map_err(|e| AppError::validation(field("phase"), e.to_string()))?;
        let in_week =
            |e: AppError, name: &str| AppError::validation(field(name), format!("{label}: {e}"));
        optional_in_range("teamRank", "your rank", self.team_rank, 1, 25)
            .map_err(|e| in_week(e, "teamRank"))?;
        optional_in_range(
            "opponentRank",
            "the opponent's rank",
            self.opponent_rank,
            1,
            25,
        )
        .map_err(|e| in_week(e, "opponentRank"))?;
        let name = optional_text("name", "a game name", self.name.as_deref(), 100)
            .map_err(|e| in_week(e, "name"))?;
        match (self.team_score, self.opponent_score) {
            (None, None) => {}
            (Some(_), None) => {
                return Err(AppError::validation(
                    field("opponentScore"),
                    format!("{label}: enter both scores, or neither."),
                ));
            }
            (None, Some(_)) => {
                return Err(AppError::validation(
                    field("teamScore"),
                    format!("{label}: enter both scores, or neither."),
                ));
            }
            (Some(ours), Some(theirs)) => {
                if ours < 0 || theirs < 0 {
                    return Err(AppError::validation(
                        field("teamScore"),
                        format!("{label}: scores cannot be negative."),
                    ));
                }
                if ours == theirs {
                    return Err(AppError::validation(
                        field("opponentScore"),
                        format!("{label}: college football games cannot end in a tie."),
                    ));
                }
            }
        }
        Ok(Self { name, ..self })
    }
}

/// A season's schedule for the coach's team.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Schedule {
    pub season: Season,
    /// The coach's team that season. A coach who takes a new job keeps their team until the season ends.
    pub team: Option<Team>,
    pub role: Option<CoachRole>,
    pub weeks: Vec<ScheduleWeek>,
    /// The coach's record in the games they coached.
    pub wins: i64,
    pub losses: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleWeek {
    pub week: i64,
    pub label: String,
    pub kind: WeekKind,
    pub game: Option<ScheduleGame>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScheduleGame {
    pub id: i64,
    pub opponent: Team,
    pub location: Location,
    pub phase: GamePhase,
    pub name: Option<String>,
    pub team_rank: Option<i64>,
    pub opponent_rank: Option<i64>,
    pub team_score: Option<i64>,
    pub opponent_score: Option<i64>,
    /// Empty until the game has been played.
    pub outcome: Option<Outcome>,
    pub simulated: bool,
    /// Both teams were in the same conference that season.
    pub conference_game: bool,
    /// Box score or player statistics have been recorded.
    pub has_stats: bool,
    /// Quarter-by-quarter scores have been recorded; they must add up to the final score.
    pub has_period_scores: bool,
    /// The coach led the team in this game. False for games after the coach was fired,
    /// which are shown but left out of the coach's record.
    pub coached: bool,
}

impl ScheduleGame {
    /// Turns a stored game around so it reads from the coach's team's side.
    pub fn from_game(
        game: &Game,
        team: &Team,
        opponent: Team,
        has_stats: bool,
        has_period_scores: bool,
        coached: bool,
    ) -> Self {
        let home = game.home_team_id == team.id;
        let (team_rank, opponent_rank, team_score, opponent_score) = if home {
            (
                game.home_rank,
                game.away_rank,
                game.home_score,
                game.away_score,
            )
        } else {
            (
                game.away_rank,
                game.home_rank,
                game.away_score,
                game.home_score,
            )
        };
        let location = match (game.neutral_site, home) {
            (true, _) => Location::Neutral,
            (false, true) => Location::Home,
            (false, false) => Location::Away,
        };
        let outcome = match (game.status, team_score, opponent_score) {
            (GameStatus::Final, Some(ours), Some(theirs)) if ours > theirs => Some(Outcome::Win),
            (GameStatus::Final, Some(_), Some(_)) => Some(Outcome::Loss),
            _ => None,
        };
        let conference_game = !opponent.fcs
            && super::dynasty::same_conference(
                team.conference.as_deref(),
                opponent.conference.as_deref(),
            );
        Self {
            id: game.id,
            location,
            phase: game.phase,
            name: game.name.clone(),
            team_rank,
            opponent_rank,
            team_score,
            opponent_score,
            outcome,
            simulated: game.simulated,
            conference_game,
            has_stats,
            has_period_scores,
            coached,
            opponent,
        }
    }
}
