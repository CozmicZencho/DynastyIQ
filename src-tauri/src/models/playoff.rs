//! The 12-team College Football Playoff bracket.
//!
//! Seeds 1-4 have a first-round bye. The first round is played between seeds
//! 5-12, the winners meet seeds 1-4 in the quarterfinals, and so on:
//!
//! ```text
//! First round        Quarterfinal       Semifinal         Championship
//! 1:  8 v 9    ->    1: 1 v FR1   \
//! 2:  5 v 12   ->    2: 4 v FR2   /->   1: QF1 v QF2  \
//! 3:  6 v 11   ->    3: 3 v FR3   \                   |->  1: SF1 v SF2
//! 4:  7 v 10   ->    4: 2 v FR4   /->   2: QF3 v QF4  /
//! ```

use serde::{Deserialize, Serialize};

use super::enums::PlayoffRound;
use super::validate::*;
use crate::error::AppResult;

pub const PLAYOFF_TEAMS: i64 = 12;

/// Where a team in a bracket game comes from.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Feeder {
    Seed(i64),
    WinnerOf(PlayoffRound, i64),
}

/// The two sides of a bracket game.
pub fn feeders(round: PlayoffRound, slot: i64) -> Option<[Feeder; 2]> {
    use Feeder::*;
    use PlayoffRound::*;
    if !(1..=round.games()).contains(&slot) {
        return None;
    }
    Some(match round {
        // Higher seed first: 8 v 9, 5 v 12, 6 v 11, 7 v 10.
        FirstRound => {
            let higher = [8, 5, 6, 7][slot as usize - 1];
            [Seed(higher), Seed(17 - higher)]
        }
        // Seeds 1, 4, 3, 2 face the first-round winners.
        Quarterfinal => [
            Seed([1, 4, 3, 2][slot as usize - 1]),
            WinnerOf(FirstRound, slot),
        ],
        Semifinal => [
            WinnerOf(Quarterfinal, slot * 2 - 1),
            WinnerOf(Quarterfinal, slot * 2),
        ],
        Championship => [WinnerOf(Semifinal, 1), WinnerOf(Semifinal, 2)],
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PlayoffSeed {
    pub seed: i64,
    pub team_id: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct PlayoffResult {
    pub season_id: i64,
    pub round: PlayoffRound,
    pub slot: i64,
    pub winner_team_id: i64,
    pub winner_score: Option<i64>,
    pub loser_score: Option<i64>,
    pub bowl_name: Option<String>,
    pub game_id: Option<i64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayoffResultInput {
    pub winner_team_id: i64,
    pub winner_score: Option<i64>,
    pub loser_score: Option<i64>,
    /// The bowl that hosted the game, e.g. "Rose Bowl" for a quarterfinal.
    pub bowl_name: Option<String>,
    /// The user's own game, if they played in it.
    pub game_id: Option<i64>,
}

impl PlayoffResultInput {
    pub fn validated(self) -> AppResult<Self> {
        match (self.winner_score, self.loser_score) {
            (None, None) => {}
            (Some(w), Some(l)) => {
                not_negative("winnerScore", "the winner's score", Some(w))?;
                not_negative("loserScore", "the loser's score", Some(l))?;
                if w <= l {
                    return Err(crate::error::AppError::validation(
                        "winnerScore",
                        "The winner's score must be higher than the loser's.",
                    ));
                }
            }
            _ => {
                return Err(crate::error::AppError::validation(
                    "loserScore",
                    "Enter both scores, or neither.",
                ));
            }
        }
        Ok(Self {
            bowl_name: optional_text("bowlName", "a bowl name", self.bowl_name.as_deref(), 100)?,
            ..self
        })
    }
}

/// A whole bracket read from the game's CFP Bracket screen and reviewed by the user.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BracketImport {
    pub seeds: Vec<PlayoffSeed>,
    /// Results in any order; each game's teams must be known from the seeds and earlier results.
    #[serde(default)]
    pub results: Vec<BracketImportResult>,
    /// Each team's CFP rank, to fill the ranks of the coach's own playoff games.
    #[serde(default)]
    pub ranks: Vec<TeamRank>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BracketImportResult {
    pub round: PlayoffRound,
    pub slot: i64,
    pub winner_team_id: i64,
    pub winner_score: Option<i64>,
    pub loser_score: Option<i64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamRank {
    pub team_id: i64,
    pub rank: i64,
}

/// One team in a bracket game, once it is known.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BracketTeam {
    pub team_id: i64,
    pub seed: i64,
}

/// One game in the bracket: its teams (when known) and result (when played).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BracketGame {
    pub round: PlayoffRound,
    pub slot: i64,
    pub teams: [Option<BracketTeam>; 2],
    pub result: Option<PlayoffResult>,
}

/// A season's bracket: the seeds entered so far and all 11 games.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bracket {
    pub seeds: Vec<PlayoffSeed>,
    pub games: Vec<BracketGame>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use Feeder::*;
    use PlayoffRound::*;

    #[test]
    fn the_bracket_pairs_seeds_correctly() {
        let first: Vec<_> = (1..=4).map(|s| feeders(FirstRound, s).unwrap()).collect();
        assert_eq!(
            first,
            [
                [Seed(8), Seed(9)],
                [Seed(5), Seed(12)],
                [Seed(6), Seed(11)],
                [Seed(7), Seed(10)]
            ]
        );
        assert_eq!(
            feeders(Quarterfinal, 1),
            Some([Seed(1), WinnerOf(FirstRound, 1)])
        );
        assert_eq!(
            feeders(Quarterfinal, 4),
            Some([Seed(2), WinnerOf(FirstRound, 4)])
        );
        assert_eq!(
            feeders(Semifinal, 2),
            Some([WinnerOf(Quarterfinal, 3), WinnerOf(Quarterfinal, 4)])
        );
        assert_eq!(feeders(Championship, 2), None);
        assert_eq!(feeders(FirstRound, 0), None);
    }

    #[test]
    fn every_seed_appears_once() {
        let mut seeds: Vec<i64> = PlayoffRound::ALL
            .iter()
            .flat_map(|&r| (1..=r.games()).flat_map(move |s| feeders(r, s).unwrap()))
            .filter_map(|f| match f {
                Seed(s) => Some(s),
                WinnerOf(..) => None,
            })
            .collect();
        seeds.sort();
        assert_eq!(seeds, (1..=PLAYOFF_TEAMS).collect::<Vec<_>>());
    }

    #[test]
    fn scores_must_name_a_winner() {
        let input = |w, l| PlayoffResultInput {
            winner_team_id: 1,
            winner_score: w,
            loser_score: l,
            ..Default::default()
        };
        assert!(input(Some(31), Some(28)).validated().is_ok());
        assert!(input(None, None).validated().is_ok());
        assert!(input(Some(28), Some(28)).validated().is_err());
        assert!(input(Some(28), None).validated().is_err());
    }
}
