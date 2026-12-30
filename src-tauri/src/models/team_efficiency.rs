//! The team efficiency profile: eight measures of a season, worked out from
//! both box scores of each of the coach's team's games, each scored 0–100
//! against fixed benchmarks so that higher is always better.
//!
//! Nothing here is stored. A game counts toward a measure only when every
//! value that measure needs was recorded in that game, so a half-filled box
//! score never drags a measure down.

use serde::Serialize;

use super::advanced_efficiency::AdvancedMeasure;
use super::dynasty::Team;
use super::stats::TeamGameStats;

/// What a measure's value is, for how it is shown.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum EfficiencyUnit {
    /// Yards per pass attempt or per carry, shown to one decimal.
    Yards,
    /// A percentage from 0 to 100.
    Percent,
    /// A count per game, signed (turnover margin).
    PerGame,
    /// A passer rating, shown to one decimal.
    Rating,
    /// A count per play (broken tackles per carry), shown to two decimals.
    Rate,
}

/// One axis of the profile.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EfficiencyMeasure {
    /// Stable key, for the frontend and tests.
    pub key: &'static str,
    pub label: &'static str,
    /// How the value is worked out, in plain English.
    pub description: &'static str,
    pub unit: EfficiencyUnit,
    /// The season's value; `None` when no game had what it needs.
    pub value: Option<f64>,
    /// The value on the 0–100 scale; `None` with the value.
    pub score: Option<f64>,
    /// The value that scores 0.
    pub worst: f64,
    /// The value that scores 100.
    pub best: f64,
    /// Games that counted toward this measure.
    pub games: i64,
}

/// A season's profile for the coach's team.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamEfficiency {
    pub season_id: i64,
    pub year: i64,
    /// The coach's team that season; `None` when the coach had no job.
    pub team: Option<Team>,
    /// Games with the coach's team's box score recorded.
    pub games: i64,
    pub measures: Vec<EfficiencyMeasure>,
    /// Each counted game with a box score, in week order, for the game charts.
    pub by_game: Vec<GameEfficiency>,
    /// Yards per play of a typical FBS team: where the game chart's quadrants split.
    pub typical_yards_per_play: f64,
    /// Advanced measures for the team and its opponents, from the same games.
    pub advanced: Vec<AdvancedMeasure>,
}

/// One game's efficiency: yards per play both ways, and the eight measures
/// scored from that game alone.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameEfficiency {
    pub game_id: i64,
    pub week: i64,
    pub week_label: String,
    pub opponent: Team,
    /// From the coach's side; `None` until the game is played.
    pub team_score: Option<i64>,
    pub opponent_score: Option<i64>,
    /// The coach's team's yards per play; `None` when not recorded.
    pub yards_per_play: Option<f64>,
    /// The opponent's yards per play; `None` without the opponent's box score.
    pub yards_per_play_allowed: Option<f64>,
    pub measures: Vec<EfficiencyMeasure>,
}

/// Yards per play of a typical FBS team, between the radar's passing and
/// rushing midpoints. The game chart splits its quadrants here.
pub const TYPICAL_YARDS_PER_PLAY: f64 = 5.8;

/// One game: the coach's team's box score and the opponent's, if recorded.
pub struct GameBoxScores {
    pub team: TeamGameStats,
    pub opponent: Option<TeamGameStats>,
}

/// The benchmarks. Each value scores linearly from `worst` (0) to `best` (100)
/// and is clamped to that range. The midpoints sit near a typical FBS season.
/// Changing these changes every saved season's chart, so change them rarely.
struct Benchmark {
    key: &'static str,
    label: &'static str,
    description: &'static str,
    unit: EfficiencyUnit,
    worst: f64,
    best: f64,
}

const BENCHMARKS: [Benchmark; 8] = [
    Benchmark {
        key: "passing",
        label: "Passing efficiency",
        description: "Passing yards per attempt.",
        unit: EfficiencyUnit::Yards,
        worst: 5.0,
        best: 10.0,
    },
    Benchmark {
        key: "rushing",
        label: "Rushing efficiency",
        description: "Rushing yards per carry.",
        unit: EfficiencyUnit::Yards,
        worst: 2.5,
        best: 6.5,
    },
    Benchmark {
        key: "thirdDown",
        label: "Third-down efficiency",
        description: "Third downs converted, as a percentage of third-down attempts.",
        unit: EfficiencyUnit::Percent,
        worst: 25.0,
        best: 55.0,
    },
    Benchmark {
        key: "redZone",
        label: "Red-zone efficiency",
        description: "Red-zone trips that ended in a touchdown.",
        unit: EfficiencyUnit::Percent,
        worst: 40.0,
        best: 80.0,
    },
    Benchmark {
        key: "passDefense",
        label: "Passing defense",
        description: "Opponents' passing yards per attempt.",
        unit: EfficiencyUnit::Yards,
        worst: 10.0,
        best: 5.0,
    },
    Benchmark {
        key: "rushDefense",
        label: "Rushing defense",
        description: "Opponents' rushing yards per carry.",
        unit: EfficiencyUnit::Yards,
        worst: 6.5,
        best: 2.5,
    },
    Benchmark {
        key: "thirdDownDefense",
        label: "Third-down defense",
        description: "Opponents' third downs stopped, as a percentage of their attempts.",
        unit: EfficiencyUnit::Percent,
        worst: 45.0,
        best: 75.0,
    },
    Benchmark {
        key: "turnovers",
        label: "Turnover control",
        description: "Opponents' turnovers minus your own, per game.",
        unit: EfficiencyUnit::PerGame,
        worst: -1.5,
        best: 1.5,
    },
];

/// A running ratio: the sum of a numerator and denominator over the games that had both.
#[derive(Default)]
struct Ratio {
    top: i64,
    bottom: i64,
    games: i64,
}

impl Ratio {
    fn add(&mut self, top: Option<i64>, bottom: Option<i64>) {
        if let (Some(top), Some(bottom)) = (top, bottom) {
            self.top += top;
            self.bottom += bottom;
            self.games += 1;
        }
    }

    fn value(&self, scale: f64) -> Option<f64> {
        (self.bottom > 0).then_some(self.top as f64 / self.bottom as f64 * scale)
    }
}

/// A box score's turnovers: the total if recorded, or fumbles lost plus interceptions thrown.
pub(super) fn turnovers(stats: &TeamGameStats) -> Option<i64> {
    stats.turnovers.or_else(|| {
        stats
            .fumbles_lost
            .zip(stats.interceptions_thrown)
            .map(|(f, i)| f + i)
    })
}

/// Red-zone trips, worked back from the box score's "TD-FG-%", where the
/// percentage is scores (touchdowns plus field goals) per trip. The game shows
/// 0-0-0% both with no trips and with trips that all failed; that is counted
/// as no trips, since the trips can't be told. `None` when no whole number of
/// trips gives the percentage shown (a misread value).
pub fn red_zone_trips(tds: i64, fgs: i64, pct: i64) -> Option<i64> {
    let scores = tds + fgs;
    if scores == 0 {
        return (pct == 0).then_some(0);
    }
    if pct <= 0 {
        return None;
    }
    // At most one trip per percentage point above the scores: 100 trips is far past any game.
    (scores..=100).find(|&trips| {
        let exact = scores as f64 * 100.0 / trips as f64;
        exact.round() as i64 == pct || exact.floor() as i64 == pct
    })
}

/// A box score's yards per play: total offense over total plays, as the game
/// shows it, or rushing plus passing over carries plus attempts when the totals
/// weren't recorded. `None` when neither pair is whole or there were no plays.
pub fn yards_per_play(stats: &TeamGameStats) -> Option<f64> {
    let parts = || {
        let yards = stats.rush_yards? + stats.passing_yards?;
        let plays = stats.rush_attempts? + stats.pass_attempts?;
        Some((yards, plays))
    };
    let (yards, plays) = stats.total_offense.zip(stats.total_plays).or_else(parts)?;
    (plays > 0).then_some(yards as f64 / plays as f64)
}

fn measure(benchmark: &Benchmark, value: Option<f64>, games: i64) -> EfficiencyMeasure {
    let score = value.map(|v| {
        let scaled = (v - benchmark.worst) / (benchmark.best - benchmark.worst) * 100.0;
        scaled.clamp(0.0, 100.0)
    });
    EfficiencyMeasure {
        key: benchmark.key,
        label: benchmark.label,
        description: benchmark.description,
        unit: benchmark.unit,
        value,
        score,
        worst: benchmark.worst,
        best: benchmark.best,
        games,
    }
}

/// The eight measures, in the order the chart goes around.
pub fn efficiency_measures(games: &[GameBoxScores]) -> Vec<EfficiencyMeasure> {
    let mut passing = Ratio::default();
    let mut rushing = Ratio::default();
    let mut third_down = Ratio::default();
    let mut red_zone = Ratio::default();
    let mut pass_defense = Ratio::default();
    let mut rush_defense = Ratio::default();
    let mut third_down_defense = Ratio::default();
    let mut margin = Ratio::default();
    for game in games {
        let us = &game.team;
        passing.add(us.passing_yards, us.pass_attempts);
        rushing.add(us.rush_yards, us.rush_attempts);
        third_down.add(us.third_down_conversions, us.third_down_attempts);
        if let (Some(tds), Some(fgs), Some(pct)) =
            (us.red_zone_tds, us.red_zone_fgs, us.red_zone_pct)
        {
            red_zone.add(Some(tds), red_zone_trips(tds, fgs, pct));
        }
        let Some(them) = &game.opponent else {
            continue;
        };
        pass_defense.add(them.passing_yards, them.pass_attempts);
        rush_defense.add(them.rush_yards, them.rush_attempts);
        third_down_defense.add(
            them.third_down_conversions
                .zip(them.third_down_attempts)
                .map(|(made, tried)| tried - made),
            them.third_down_attempts,
        );
        // One game at a time: the margin is a sum over games, divided by games.
        if let (Some(theirs), Some(ours)) = (turnovers(them), turnovers(us)) {
            margin.add(Some(theirs - ours), Some(1));
        }
    }
    let values = [
        (passing.value(1.0), passing.games),
        (rushing.value(1.0), rushing.games),
        (third_down.value(100.0), third_down.games),
        (red_zone.value(100.0), red_zone.games),
        (pass_defense.value(1.0), pass_defense.games),
        (rush_defense.value(1.0), rush_defense.games),
        (third_down_defense.value(100.0), third_down_defense.games),
        (margin.value(1.0), margin.games),
    ];
    BENCHMARKS
        .iter()
        .zip(values)
        .map(|(benchmark, (value, games))| measure(benchmark, value, games))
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

    fn find<'a>(measures: &'a [EfficiencyMeasure], key: &str) -> &'a EfficiencyMeasure {
        measures.iter().find(|m| m.key == key).unwrap()
    }

    #[test]
    fn yards_per_play_prefers_the_totals_and_falls_back_to_the_parts() {
        let totals = side(|s| {
            s.total_offense = Some(450);
            s.total_plays = Some(75);
            s.rush_yards = Some(1);
            s.rush_attempts = Some(1);
            s.passing_yards = Some(1);
            s.pass_attempts = Some(1);
        });
        assert_eq!(yards_per_play(&totals), Some(6.0));
        let parts = side(|s| {
            s.total_offense = Some(450);
            s.rush_yards = Some(100);
            s.rush_attempts = Some(25);
            s.passing_yards = Some(200);
            s.pass_attempts = Some(25);
        });
        assert_eq!(yards_per_play(&parts), Some(6.0));
        let none = side(|s| {
            s.total_offense = Some(0);
            s.total_plays = Some(0);
        });
        assert_eq!(yards_per_play(&none), None);
        assert_eq!(yards_per_play(&TeamGameStats::default()), None);
    }

    #[test]
    fn red_zone_trips_are_worked_back_from_the_percentage() {
        assert_eq!(red_zone_trips(5, 0, 71), Some(7));
        assert_eq!(red_zone_trips(3, 1, 100), Some(4));
        assert_eq!(red_zone_trips(1, 0, 33), Some(3));
        assert_eq!(red_zone_trips(2, 0, 67), Some(3));
        assert_eq!(red_zone_trips(2, 0, 66), Some(3));
        assert_eq!(red_zone_trips(0, 0, 0), Some(0));
        // Doesn't add up: no trips give 0% with a score, or 41% with one score.
        assert_eq!(red_zone_trips(1, 0, 0), None);
        assert_eq!(red_zone_trips(0, 0, 50), None);
        assert_eq!(red_zone_trips(1, 0, 41), None);
    }

    #[test]
    fn measures_sum_over_games_and_score_against_the_benchmarks() {
        let games = [
            GameBoxScores {
                team: side(|s| {
                    s.passing_yards = Some(300);
                    s.pass_attempts = Some(40);
                    s.rush_yards = Some(150);
                    s.rush_attempts = Some(30);
                    s.third_down_conversions = Some(6);
                    s.third_down_attempts = Some(12);
                    s.red_zone_tds = Some(3);
                    s.red_zone_fgs = Some(1);
                    s.red_zone_pct = Some(100);
                    s.turnovers = Some(1);
                }),
                opponent: Some(side(|s| {
                    s.passing_yards = Some(200);
                    s.pass_attempts = Some(40);
                    s.rush_yards = Some(90);
                    s.rush_attempts = Some(30);
                    s.third_down_conversions = Some(4);
                    s.third_down_attempts = Some(16);
                    s.fumbles_lost = Some(1);
                    s.interceptions_thrown = Some(2);
                })),
            },
            GameBoxScores {
                team: side(|s| {
                    s.passing_yards = Some(100);
                    s.pass_attempts = Some(10);
                    s.red_zone_tds = Some(1);
                    s.red_zone_fgs = Some(0);
                    s.red_zone_pct = Some(50);
                    s.turnovers = Some(2);
                }),
                opponent: Some(side(|s| s.turnovers = Some(0))),
            },
        ];
        let m = efficiency_measures(&games);
        let passing = find(&m, "passing");
        assert_eq!((passing.value, passing.games), (Some(8.0), 2));
        assert!((passing.score.unwrap() - 60.0).abs() < 1e-9);
        assert_eq!(find(&m, "rushing").value, Some(5.0));
        assert_eq!(find(&m, "rushing").games, 1);
        assert_eq!(find(&m, "thirdDown").value, Some(50.0));
        // 4 touchdowns in 6 trips.
        let red_zone = find(&m, "redZone").value.unwrap();
        assert!((red_zone - 400.0 / 6.0).abs() < 1e-9);
        // Defense: lower allowed is better, so 5.0 allowed scores 100.
        assert_eq!(find(&m, "passDefense").value, Some(5.0));
        assert_eq!(find(&m, "passDefense").score, Some(100.0));
        assert_eq!(find(&m, "rushDefense").value, Some(3.0));
        assert_eq!(find(&m, "thirdDownDefense").value, Some(75.0));
        // (+2) and (−2): an even margin, which scores 50.
        let turnovers = find(&m, "turnovers");
        assert_eq!(
            (turnovers.value, turnovers.games, turnovers.score),
            (Some(0.0), 2, Some(50.0))
        );
    }

    #[test]
    fn nothing_recorded_gives_no_values_and_scores_are_clamped() {
        let empty = efficiency_measures(&[]);
        assert_eq!(empty.len(), 8);
        assert!(
            empty
                .iter()
                .all(|m| m.value.is_none() && m.score.is_none() && m.games == 0)
        );

        let great = efficiency_measures(&[GameBoxScores {
            team: side(|s| {
                s.rush_yards = Some(200);
                s.rush_attempts = Some(20);
            }),
            opponent: None,
        }]);
        assert_eq!(find(&great, "rushing").score, Some(100.0));
        assert_eq!(find(&great, "rushDefense").value, None);
    }
}
