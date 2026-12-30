//! Advanced efficiency: how well the coach's team turned plays and possession
//! into points, held on to the ball, and won the hidden yards, worked out the
//! same way for its opponents (the defense's side). Unlike the efficiency
//! profile these aren't scored against benchmarks: each is shown beside the
//! opponents' value, so the edge between the two tells the story.
//!
//! Nothing here is stored. As in the profile, a game counts toward a measure
//! for one side only when every value that measure needs was recorded for that
//! side in that game. Points come from the final score, so only played games
//! with a final score count toward a measure that uses points.

use serde::Serialize;

use super::stats::TeamGameStats;
use super::team_efficiency::{GameBoxScores, red_zone_trips, turnovers};

/// The part of the game a measure is about.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AdvancedGroup {
    /// Turning plays and yards into points.
    Scoring,
    /// Giveaways.
    BallSecurity,
    /// What a side did with the ball while it had it.
    Possession,
    /// Returns, punts, and penalties.
    FieldPosition,
}

/// How a measure's value is shown.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AdvancedUnit {
    /// Two decimals (points per play).
    Hundredths,
    /// One decimal (yards per point, yards per game).
    Tenths,
    /// A percentage from 0 to 100.
    Percent,
}

/// One measure, for the coach's team and for its opponents.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdvancedMeasure {
    pub key: &'static str,
    pub group: AdvancedGroup,
    pub label: &'static str,
    /// How the value is worked out, in plain English.
    pub description: &'static str,
    pub unit: AdvancedUnit,
    /// Whether a higher value is better for the side that has it; `None` when
    /// it is a style rather than a strength (tempo). The opponents' value reads
    /// the other way: the less they manage, the better for the coach's team.
    pub higher_is_better: Option<bool>,
    /// The coach's team's value; `None` when no game had what it needs.
    pub value: Option<f64>,
    pub games: i64,
    /// The opponents' value, from their box scores.
    pub allowed: Option<f64>,
    pub allowed_games: i64,
}

/// One game for the advanced measures: both box scores and the final score.
pub struct ScoredGame<'a> {
    pub box_scores: &'a GameBoxScores,
    /// From the coach's side; `None` until the game has a final score.
    pub points: Option<i64>,
    pub opponent_points: Option<i64>,
}

/// One side of one game: its box score and the points it scored.
struct Side<'a> {
    stats: &'a TeamGameStats,
    points: Option<i64>,
}

impl Side<'_> {
    /// Total plays as the game shows them, or carries plus pass attempts.
    fn plays(&self) -> Option<i64> {
        let s = self.stats;
        s.total_plays
            .or_else(|| Some(s.rush_attempts? + s.pass_attempts?))
    }

    /// Total offense as the game shows it, or rushing plus passing yards.
    fn yards(&self) -> Option<i64> {
        let s = self.stats;
        s.total_offense
            .or_else(|| Some(s.rush_yards? + s.passing_yards?))
    }
}

/// A running sum of a top and bottom over the games that had both.
#[derive(Default)]
struct Sum {
    top: f64,
    bottom: f64,
    games: i64,
}

impl Sum {
    fn add(&mut self, pair: Option<(f64, f64)>) {
        if let Some((top, bottom)) = pair {
            self.top += top;
            self.bottom += bottom;
            self.games += 1;
        }
    }

    fn value(&self) -> Option<f64> {
        (self.bottom > 0.0).then_some(self.top / self.bottom)
    }
}

/// A measure's definition: what it reads from one side of one game, as a
/// (top, bottom) pair, and how the summed pair is scaled.
struct Definition {
    key: &'static str,
    group: AdvancedGroup,
    label: &'static str,
    description: &'static str,
    unit: AdvancedUnit,
    higher_is_better: Option<bool>,
    scale: f64,
    read: fn(&Side) -> Option<(f64, f64)>,
}

fn pair(top: Option<i64>, bottom: Option<i64>) -> Option<(f64, f64)> {
    Some((top? as f64, bottom? as f64))
}

const DEFINITIONS: [Definition; 11] = [
    Definition {
        key: "pointsPerPlay",
        group: AdvancedGroup::Scoring,
        label: "Points per play",
        description: "Points scored over offensive plays.",
        unit: AdvancedUnit::Hundredths,
        higher_is_better: Some(true),
        scale: 1.0,
        read: |s| pair(s.points, s.plays()),
    },
    Definition {
        key: "yardsPerPoint",
        group: AdvancedGroup::Scoring,
        label: "Yards per point",
        description: "Total yards over points scored. Fewer yards needed for each point is better.",
        unit: AdvancedUnit::Tenths,
        higher_is_better: Some(false),
        scale: 1.0,
        read: |s| pair(s.yards(), s.points),
    },
    Definition {
        key: "firstDownRate",
        group: AdvancedGroup::Scoring,
        label: "First-down rate",
        description: "First downs, as a percentage of offensive plays.",
        unit: AdvancedUnit::Percent,
        higher_is_better: Some(true),
        scale: 100.0,
        read: |s| pair(s.stats.first_downs, s.plays()),
    },
    Definition {
        key: "redZoneScoring",
        group: AdvancedGroup::Scoring,
        label: "Red-zone scoring",
        description: "Red-zone trips that ended in a touchdown or a field goal.",
        unit: AdvancedUnit::Percent,
        higher_is_better: Some(true),
        scale: 100.0,
        read: |s| {
            let (tds, fgs, pct) = (
                s.stats.red_zone_tds?,
                s.stats.red_zone_fgs?,
                s.stats.red_zone_pct?,
            );
            pair(Some(tds + fgs), red_zone_trips(tds, fgs, pct))
        },
    },
    Definition {
        key: "fourthDown",
        group: AdvancedGroup::Scoring,
        label: "Fourth-down conversions",
        description: "Fourth downs converted, as a percentage of fourth-down attempts.",
        unit: AdvancedUnit::Percent,
        higher_is_better: Some(true),
        scale: 100.0,
        read: |s| {
            pair(
                s.stats.fourth_down_conversions,
                s.stats.fourth_down_attempts,
            )
        },
    },
    Definition {
        key: "giveawayRate",
        group: AdvancedGroup::BallSecurity,
        label: "Giveaways per 100 plays",
        description: "Fumbles lost and interceptions thrown for every 100 offensive plays.",
        unit: AdvancedUnit::Tenths,
        higher_is_better: Some(false),
        scale: 100.0,
        read: |s| pair(turnovers(s.stats), s.plays()),
    },
    Definition {
        key: "pointsPerPossessionMinute",
        group: AdvancedGroup::Possession,
        label: "Points per minute of possession",
        description: "Points scored over minutes with the ball.",
        unit: AdvancedUnit::Hundredths,
        higher_is_better: Some(true),
        scale: 60.0,
        read: |s| pair(s.points, s.stats.time_of_possession_seconds),
    },
    Definition {
        key: "yardsPerPossessionMinute",
        group: AdvancedGroup::Possession,
        label: "Yards per minute of possession",
        description: "Total yards over minutes with the ball.",
        unit: AdvancedUnit::Tenths,
        higher_is_better: Some(true),
        scale: 60.0,
        read: |s| pair(s.yards(), s.stats.time_of_possession_seconds),
    },
    Definition {
        key: "tempo",
        group: AdvancedGroup::Possession,
        label: "Plays per minute of possession",
        description: "Offensive plays over minutes with the ball: the tempo, a style more than a strength.",
        unit: AdvancedUnit::Hundredths,
        higher_is_better: None,
        scale: 60.0,
        read: |s| pair(s.plays(), s.stats.time_of_possession_seconds),
    },
    Definition {
        key: "returnYards",
        group: AdvancedGroup::FieldPosition,
        label: "Return yards per game",
        description: "Punt and kickoff return yards per game.",
        unit: AdvancedUnit::Tenths,
        higher_is_better: Some(true),
        scale: 1.0,
        read: |s| {
            Some((
                s.stats.punt_return_yards? as f64 + s.stats.kick_return_yards? as f64,
                1.0,
            ))
        },
    },
    Definition {
        key: "penaltyYards",
        group: AdvancedGroup::FieldPosition,
        label: "Penalty yards per game",
        description: "Yards lost to penalties per game.",
        unit: AdvancedUnit::Tenths,
        higher_is_better: Some(false),
        scale: 1.0,
        read: |s| Some((s.stats.penalty_yards? as f64, 1.0)),
    },
];

/// The advanced measures over a season's games, in the order the table lists them.
pub fn advanced_measures(games: &[ScoredGame]) -> Vec<AdvancedMeasure> {
    DEFINITIONS
        .iter()
        .map(|d| {
            let mut ours = Sum::default();
            let mut theirs = Sum::default();
            for game in games {
                // Points count only once the game has a final score for both teams.
                let (points, opponent_points) = match (game.points, game.opponent_points) {
                    (Some(a), Some(b)) => (Some(a), Some(b)),
                    _ => (None, None),
                };
                ours.add((d.read)(&Side {
                    stats: &game.box_scores.team,
                    points,
                }));
                if let Some(them) = &game.box_scores.opponent {
                    theirs.add((d.read)(&Side {
                        stats: them,
                        points: opponent_points,
                    }));
                }
            }
            AdvancedMeasure {
                key: d.key,
                group: d.group,
                label: d.label,
                description: d.description,
                unit: d.unit,
                higher_is_better: d.higher_is_better,
                value: ours.value().map(|v| v * d.scale),
                games: ours.games,
                allowed: theirs.value().map(|v| v * d.scale),
                allowed_games: theirs.games,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn side(f: impl FnOnce(&mut TeamGameStats)) -> TeamGameStats {
        let mut stats = TeamGameStats::default();
        f(&mut stats);
        stats
    }

    fn find<'a>(measures: &'a [AdvancedMeasure], key: &str) -> &'a AdvancedMeasure {
        measures.iter().find(|m| m.key == key).unwrap()
    }

    fn close(a: Option<f64>, b: f64) -> bool {
        a.is_some_and(|a| (a - b).abs() < 1e-9)
    }

    #[test]
    fn measures_sum_over_games_for_both_sides() {
        let first = GameBoxScores {
            team: side(|s| {
                s.total_offense = Some(450);
                s.total_plays = Some(70);
                s.first_downs = Some(28);
                s.red_zone_tds = Some(3);
                s.red_zone_fgs = Some(1);
                s.red_zone_pct = Some(80);
                s.fourth_down_conversions = Some(1);
                s.fourth_down_attempts = Some(2);
                s.turnovers = Some(1);
                s.time_of_possession_seconds = Some(1800);
                s.punt_return_yards = Some(20);
                s.kick_return_yards = Some(40);
                s.penalty_yards = Some(45);
            }),
            opponent: Some(side(|s| {
                s.rush_yards = Some(100);
                s.passing_yards = Some(200);
                s.rush_attempts = Some(30);
                s.pass_attempts = Some(30);
                s.fumbles_lost = Some(1);
                s.interceptions_thrown = Some(2);
                s.time_of_possession_seconds = Some(1800);
            })),
        };
        // A second game with plays but no final score yet, and no opponent box score.
        let second = GameBoxScores {
            team: side(|s| {
                s.total_offense = Some(300);
                s.total_plays = Some(50);
                s.first_downs = Some(12);
                s.penalty_yards = Some(15);
            }),
            opponent: None,
        };
        let games = [
            ScoredGame {
                box_scores: &first,
                points: Some(35),
                opponent_points: Some(20),
            },
            ScoredGame {
                box_scores: &second,
                points: None,
                opponent_points: None,
            },
        ];
        let m = advanced_measures(&games);
        assert_eq!(m.len(), DEFINITIONS.len());

        let ppp = find(&m, "pointsPerPlay");
        assert!(close(ppp.value, 0.5));
        assert_eq!(ppp.games, 1);
        assert!(close(ppp.allowed, 20.0 / 60.0));
        assert!(close(find(&m, "yardsPerPoint").value, 450.0 / 35.0));
        assert!(close(find(&m, "yardsPerPoint").allowed, 15.0));
        // First downs count in both games: 40 of 120 plays.
        let first_downs = find(&m, "firstDownRate");
        assert!(close(first_downs.value, 100.0 / 3.0));
        assert_eq!(
            (
                first_downs.games,
                first_downs.allowed,
                first_downs.allowed_games
            ),
            (2, None, 0)
        );
        // 4 scores in 5 trips.
        assert!(close(find(&m, "redZoneScoring").value, 80.0));
        assert!(close(find(&m, "fourthDown").value, 50.0));
        assert!(close(find(&m, "giveawayRate").value, 100.0 / 70.0));
        assert!(close(find(&m, "giveawayRate").allowed, 5.0));
        assert!(close(
            find(&m, "pointsPerPossessionMinute").value,
            35.0 / 30.0
        ));
        assert!(close(find(&m, "tempo").allowed, 2.0));
        assert_eq!(find(&m, "tempo").higher_is_better, None);
        assert!(close(find(&m, "returnYards").value, 60.0));
        assert!(close(find(&m, "penaltyYards").value, 30.0));
        assert_eq!(find(&m, "penaltyYards").games, 2);
    }

    #[test]
    fn nothing_recorded_gives_no_values() {
        let m = advanced_measures(&[]);
        assert!(
            m.iter()
                .all(|m| m.value.is_none() && m.allowed.is_none() && m.games == 0)
        );
    }
}
