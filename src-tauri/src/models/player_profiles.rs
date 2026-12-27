//! Player profiles: quarterback, running back, and receiver radars for the
//! coach's team's players in a season, each measure scored 0–100 against
//! fixed benchmarks so that higher is always better.
//!
//! Nothing here is stored. Each measure comes from the player's season totals
//! when those have every value it needs; otherwise from the player's game lines
//! that have them, so a half-filled line never drags a measure down.

use serde::Serialize;

use super::dynasty::Team;
use super::team_efficiency::{EfficiencyMeasure, EfficiencyUnit};

/// One axis of a player's radar: a team-radar measure, plus where it came from.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerMeasure {
    #[serde(flatten)]
    pub measure: EfficiencyMeasure,
    /// The value came from the season totals, not from summed game lines.
    pub from_season_totals: bool,
}

/// One player's radar in one category (passing, rushing, or receiving).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerProfile {
    pub player_id: i64,
    pub first_name: Option<String>,
    pub last_name: String,
    /// The player's roster position that season, or their usual position.
    pub position: Option<String>,
    /// Pass attempts, carries, or receptions: how much the measures rest on.
    pub volume: i64,
    pub measures: Vec<PlayerMeasure>,
}

/// A season's player profiles for the coach's team, each list by volume, most first.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerProfiles {
    pub season_id: i64,
    pub year: i64,
    /// The coach's team that season; `None` when the coach had no job.
    pub team: Option<Team>,
    pub quarterbacks: Vec<PlayerProfile>,
    pub running_backs: Vec<PlayerProfile>,
    pub receivers: Vec<PlayerProfile>,
}

/// A passing line, from one game or the season totals.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct PassingStats {
    /// Games played; only season totals carry it (a game line is one game).
    pub games: Option<i64>,
    pub completions: Option<i64>,
    pub attempts: Option<i64>,
    pub yards: Option<i64>,
    pub tds: Option<i64>,
    pub interceptions: Option<i64>,
}

/// A rushing line. Season totals have no fumbles column.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct RushingStats {
    pub games: Option<i64>,
    pub carries: Option<i64>,
    pub yards: Option<i64>,
    pub yards_after_contact: Option<i64>,
    pub broken_tackles: Option<i64>,
    pub runs_20_plus: Option<i64>,
    pub fumbles: Option<i64>,
}

/// A receiving line.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct ReceivingStats {
    pub games: Option<i64>,
    pub receptions: Option<i64>,
    pub yards: Option<i64>,
    pub tds: Option<i64>,
    pub run_after_catch: Option<i64>,
    pub drops: Option<i64>,
}

/// A player's lines in one category: season totals if recorded, and game lines.
pub struct PlayerLines<L> {
    pub season: Option<L>,
    pub games: Vec<L>,
}

/// A benchmark, scored linearly from `worst` (0) to `best` (100) and clamped,
/// with how to get its numerator and denominator from one line. The value is
/// the sum of numerators over the sum of denominators, times `scale`.
/// Changing these changes every saved season's chart, so change them rarely.
struct Benchmark<L> {
    key: &'static str,
    label: &'static str,
    description: &'static str,
    unit: EfficiencyUnit,
    worst: f64,
    best: f64,
    scale: f64,
    parts: fn(&L) -> Option<(f64, f64)>,
}

fn ratio(top: Option<i64>, bottom: Option<i64>) -> Option<(f64, f64)> {
    Some((top? as f64, bottom? as f64))
}

/// The NCAA passer efficiency rating's numerator, per attempt:
/// (8.4 × yards + 330 × TDs + 100 × completions − 200 × interceptions) / attempts.
fn passer_rating_parts(l: &PassingStats) -> Option<(f64, f64)> {
    let top = 8.4 * l.yards? as f64 + 330.0 * l.tds? as f64 + 100.0 * l.completions? as f64
        - 200.0 * l.interceptions? as f64;
    Some((top, l.attempts? as f64))
}

/// A game line is one game; season totals carry the games played.
fn games_played(games: Option<i64>, is_season: bool) -> Option<i64> {
    if is_season { games } else { Some(1) }
}

const QUARTERBACK: [Benchmark<PassingStats>; 5] = [
    Benchmark {
        key: "completion",
        label: "Completion %",
        description: "Completions, as a percentage of pass attempts.",
        unit: EfficiencyUnit::Percent,
        worst: 50.0,
        best: 72.0,
        scale: 100.0,
        parts: |l| ratio(l.completions, l.attempts),
    },
    Benchmark {
        key: "yardsPerAttempt",
        label: "Yards per attempt",
        description: "Passing yards per pass attempt.",
        unit: EfficiencyUnit::Yards,
        worst: 5.0,
        best: 10.0,
        scale: 1.0,
        parts: |l| ratio(l.yards, l.attempts),
    },
    Benchmark {
        key: "tdRate",
        label: "TD rate",
        description: "Touchdown passes, as a percentage of pass attempts.",
        unit: EfficiencyUnit::Percent,
        worst: 2.0,
        best: 9.0,
        scale: 100.0,
        parts: |l| ratio(l.tds, l.attempts),
    },
    Benchmark {
        key: "intRate",
        label: "Interception rate",
        description: "Interceptions thrown, as a percentage of pass attempts. Fewer is better.",
        unit: EfficiencyUnit::Percent,
        worst: 4.0,
        best: 0.5,
        scale: 100.0,
        parts: |l| ratio(l.interceptions, l.attempts),
    },
    Benchmark {
        key: "passerRating",
        label: "Passer rating",
        description: "The NCAA passer efficiency rating, worked out from completions, yards, touchdowns, and interceptions per attempt.",
        unit: EfficiencyUnit::Rating,
        worst: 100.0,
        best: 190.0,
        scale: 1.0,
        parts: passer_rating_parts,
    },
];

const RUNNING_BACK: [Benchmark<RushingStats>; 5] = [
    Benchmark {
        key: "yardsPerCarry",
        label: "Yards per carry",
        description: "Rushing yards per carry.",
        unit: EfficiencyUnit::Yards,
        worst: 3.0,
        best: 7.0,
        scale: 1.0,
        parts: |l| ratio(l.yards, l.carries),
    },
    Benchmark {
        key: "yardsAfterContact",
        label: "Yards after contact",
        description: "Yards after contact per carry.",
        unit: EfficiencyUnit::Yards,
        worst: 1.5,
        best: 4.5,
        scale: 1.0,
        parts: |l| ratio(l.yards_after_contact, l.carries),
    },
    Benchmark {
        key: "brokenTackles",
        label: "Broken tackles",
        description: "Broken tackles per carry.",
        unit: EfficiencyUnit::Rate,
        worst: 0.05,
        best: 0.35,
        scale: 1.0,
        parts: |l| ratio(l.broken_tackles, l.carries),
    },
    Benchmark {
        key: "explosiveRuns",
        label: "Explosive runs",
        description: "Runs of 20 yards or more, as a percentage of carries.",
        unit: EfficiencyUnit::Percent,
        worst: 1.0,
        best: 8.0,
        scale: 100.0,
        parts: |l| ratio(l.runs_20_plus, l.carries),
    },
    Benchmark {
        key: "ballSecurity",
        label: "Ball security",
        description: "Fumbles, as a percentage of carries, from game lines (season totals don't list fumbles). Fewer is better.",
        unit: EfficiencyUnit::Percent,
        worst: 2.5,
        best: 0.0,
        scale: 100.0,
        parts: |l| ratio(l.fumbles, l.carries),
    },
];

/// Receiving production per game needs to know whether a line is season totals,
/// so receiver parts take that too; see `receiver_parts`.
const RECEIVER: [Benchmark<(ReceivingStats, bool)>; 5] = [
    Benchmark {
        key: "yardsPerReception",
        label: "Yards per reception",
        description: "Receiving yards per catch.",
        unit: EfficiencyUnit::Yards,
        worst: 8.0,
        best: 18.0,
        scale: 1.0,
        parts: |(l, _)| ratio(l.yards, l.receptions),
    },
    Benchmark {
        key: "racAverage",
        label: "RAC average",
        description: "Yards after the catch per catch.",
        unit: EfficiencyUnit::Yards,
        worst: 2.0,
        best: 8.0,
        scale: 1.0,
        parts: |(l, _)| ratio(l.run_after_catch, l.receptions),
    },
    Benchmark {
        key: "tdRate",
        label: "TD rate",
        description: "Touchdown catches, as a percentage of catches.",
        unit: EfficiencyUnit::Percent,
        worst: 2.0,
        best: 15.0,
        scale: 100.0,
        parts: |(l, _)| ratio(l.tds, l.receptions),
    },
    Benchmark {
        key: "dropRate",
        label: "Drop rate",
        description: "Drops, as a percentage of catches plus drops (targets aren't recorded). Fewer is better.",
        unit: EfficiencyUnit::Percent,
        worst: 12.0,
        best: 0.0,
        scale: 100.0,
        parts: |(l, _)| ratio(l.drops, Some(l.receptions? + l.drops?)),
    },
    Benchmark {
        key: "production",
        label: "Receiving production",
        description: "Receiving yards per game played.",
        unit: EfficiencyUnit::Yards,
        worst: 10.0,
        best: 110.0,
        scale: 1.0,
        parts: |(l, is_season)| ratio(l.yards, games_played(l.games, *is_season)),
    },
];

fn score(benchmark_worst: f64, benchmark_best: f64, value: f64) -> f64 {
    let scaled = (value - benchmark_worst) / (benchmark_best - benchmark_worst) * 100.0;
    scaled.clamp(0.0, 100.0)
}

/// One measure: from the season totals if they have what it needs, otherwise
/// summed over the game lines that do. `games` is the season's games played,
/// or the game lines counted.
fn measure<L>(benchmark: &Benchmark<L>, season: Option<&L>, games: &[L]) -> PlayerMeasure {
    let from_season = season
        .and_then(benchmark.parts)
        .filter(|&(_, bottom)| bottom > 0.0);
    let (value, count, from_season_totals) = match from_season {
        Some((top, bottom)) => (Some(top / bottom * benchmark.scale), 0, true),
        None => {
            let (mut top, mut bottom, mut count) = (0.0, 0.0, 0);
            for (t, b) in games.iter().filter_map(benchmark.parts) {
                top += t;
                bottom += b;
                count += 1;
            }
            let value = (bottom > 0.0).then_some(top / bottom * benchmark.scale);
            (value, count, false)
        }
    };
    PlayerMeasure {
        measure: EfficiencyMeasure {
            key: benchmark.key,
            label: benchmark.label,
            description: benchmark.description,
            unit: benchmark.unit,
            value,
            score: value.map(|v| score(benchmark.worst, benchmark.best, v)),
            worst: benchmark.worst,
            best: benchmark.best,
            games: count,
        },
        from_season_totals,
    }
}

/// Pass attempts, carries, or catches: the season totals' count, or the game lines' sum.
fn volume<L>(lines: &PlayerLines<L>, count: fn(&L) -> Option<i64>) -> i64 {
    lines
        .season
        .as_ref()
        .and_then(count)
        .unwrap_or_else(|| lines.games.iter().filter_map(count).sum())
}

/// A quarterback's five measures, in the order the chart goes around.
pub fn quarterback_measures(lines: &PlayerLines<PassingStats>) -> (i64, Vec<PlayerMeasure>) {
    let measures = QUARTERBACK
        .iter()
        .map(|b| measure(b, lines.season.as_ref(), &lines.games))
        .collect();
    (volume(lines, |l| l.attempts), measures)
}

/// A running back's five measures.
pub fn running_back_measures(lines: &PlayerLines<RushingStats>) -> (i64, Vec<PlayerMeasure>) {
    let measures = RUNNING_BACK
        .iter()
        .map(|b| measure(b, lines.season.as_ref(), &lines.games))
        .collect();
    (volume(lines, |l| l.carries), measures)
}

/// A receiver's five measures.
pub fn receiver_measures(lines: &PlayerLines<ReceivingStats>) -> (i64, Vec<PlayerMeasure>) {
    let season = lines.season.map(|l| (l, true));
    let games: Vec<_> = lines.games.iter().map(|&l| (l, false)).collect();
    let measures = RECEIVER
        .iter()
        .map(|b| measure(b, season.as_ref(), &games))
        .collect();
    (volume(lines, |l| l.receptions), measures)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn find<'a>(measures: &'a [PlayerMeasure], key: &str) -> &'a EfficiencyMeasure {
        &measures
            .iter()
            .find(|m| m.measure.key == key)
            .unwrap()
            .measure
    }

    fn close(a: Option<f64>, b: f64) -> bool {
        a.is_some_and(|a| (a - b).abs() < 1e-9)
    }

    #[test]
    fn quarterback_measures_sum_game_lines_and_rate_the_passer() {
        let game = |c, a, y, t, i| PassingStats {
            completions: Some(c),
            attempts: Some(a),
            yards: Some(y),
            tds: Some(t),
            interceptions: Some(i),
            ..Default::default()
        };
        let lines = PlayerLines {
            season: None,
            games: vec![
                game(20, 30, 300, 3, 0),
                game(10, 20, 100, 0, 2),
                // Attempts not read: left out of everything per attempt.
                PassingStats {
                    yards: Some(500),
                    ..Default::default()
                },
            ],
        };
        let (volume, m) = quarterback_measures(&lines);
        assert_eq!(volume, 50);
        assert!(close(find(&m, "completion").value, 60.0));
        assert!(close(find(&m, "yardsPerAttempt").value, 8.0));
        assert_eq!(find(&m, "yardsPerAttempt").games, 2);
        assert!(close(find(&m, "tdRate").value, 6.0));
        assert!(close(find(&m, "intRate").value, 4.0));
        // Fewer interceptions is better: 4% scores 0.
        assert_eq!(find(&m, "intRate").score, Some(0.0));
        // (8.4 × 400 + 330 × 3 + 100 × 30 − 200 × 2) / 50 = 139.0
        assert!(close(find(&m, "passerRating").value, 139.0));
        assert!(close(find(&m, "passerRating").score, 39.0 / 90.0 * 100.0));
    }

    #[test]
    fn season_totals_win_where_they_have_the_values() {
        let lines = PlayerLines {
            season: Some(RushingStats {
                games: Some(12),
                carries: Some(200),
                yards: Some(1200),
                yards_after_contact: Some(600),
                broken_tackles: Some(40),
                runs_20_plus: Some(10),
                fumbles: None,
            }),
            games: vec![RushingStats {
                carries: Some(20),
                yards: Some(60),
                fumbles: Some(1),
                ..Default::default()
            }],
        };
        let (volume, m) = running_back_measures(&lines);
        assert_eq!(volume, 200);
        assert!(close(find(&m, "yardsPerCarry").value, 6.0));
        assert!(close(find(&m, "brokenTackles").value, 0.2));
        assert!(close(find(&m, "explosiveRuns").value, 5.0));
        let security = m.iter().find(|p| p.measure.key == "ballSecurity").unwrap();
        // Season totals have no fumbles, so the game line is used.
        assert!(!security.from_season_totals);
        assert!(close(security.measure.value, 5.0));
        assert_eq!(security.measure.score, Some(0.0));
        assert!(m[0].from_season_totals);
    }

    #[test]
    fn receivers_count_drops_against_catchable_balls_and_yards_per_game() {
        let game = |r, y, d| ReceivingStats {
            receptions: Some(r),
            yards: Some(y),
            tds: Some(1),
            run_after_catch: Some(r * 5),
            drops: Some(d),
            ..Default::default()
        };
        let lines = PlayerLines {
            season: None,
            games: vec![game(5, 80, 1), game(4, 40, 0)],
        };
        let (volume, m) = receiver_measures(&lines);
        assert_eq!(volume, 9);
        assert!(close(find(&m, "yardsPerReception").value, 120.0 / 9.0));
        assert!(close(find(&m, "racAverage").value, 5.0));
        assert!(close(find(&m, "dropRate").value, 10.0));
        assert!(close(find(&m, "production").value, 60.0));
        assert!(close(find(&m, "production").score, 50.0));

        let season = PlayerLines {
            season: Some(ReceivingStats {
                games: Some(10),
                receptions: Some(50),
                yards: Some(900),
                ..Default::default()
            }),
            games: vec![],
        };
        let (_, m) = receiver_measures(&season);
        assert!(close(find(&m, "production").value, 90.0));
        // The season line has no drops and no game lines do either.
        assert_eq!(find(&m, "dropRate").value, None);
    }

    #[test]
    fn nothing_recorded_gives_no_values() {
        let (volume, m) = quarterback_measures(&PlayerLines {
            season: None,
            games: vec![],
        });
        assert_eq!(volume, 0);
        assert_eq!(m.len(), 5);
        assert!(
            m.iter()
                .all(|p| p.measure.value.is_none() && p.measure.score.is_none())
        );
    }
}
