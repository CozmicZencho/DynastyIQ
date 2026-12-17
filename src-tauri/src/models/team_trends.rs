//! Team trends: the coach's team's scoring, yards, and turnover margin season
//! by season, per game so that seasons with different numbers of games compare.
//!
//! Nothing here is stored. Each value comes from the season totals when they
//! have every number it needs (they are the game's own count of the whole
//! season), otherwise from the coached games that recorded it. A value nothing
//! recorded is `None`, never a guess.

use serde::Serialize;

use super::dynasty::Team;
use super::season_stats::TeamSeasonStats;
use super::stats::TeamGameStats;
use super::team_efficiency::turnovers;

/// Where a season's value came from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum TrendSource {
    /// The saved season totals.
    SeasonTotals,
    /// The coached games that recorded it.
    Games,
}

/// One per-game value of a season.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrendValue {
    /// Per game; `None` when nothing recorded it.
    pub value: Option<f64>,
    /// Games it is worked out over.
    pub games: i64,
    /// `None` with the value.
    pub source: Option<TrendSource>,
}

impl TrendValue {
    const NONE: TrendValue = TrendValue {
        value: None,
        games: 0,
        source: None,
    };

    fn per_game(total: i64, games: i64, source: TrendSource) -> TrendValue {
        if games <= 0 {
            return TrendValue::NONE;
        }
        TrendValue {
            value: Some(total as f64 / games as f64),
            games,
            source: Some(source),
        }
    }
}

/// One season of the coach's team.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonTrend {
    pub season_id: i64,
    pub year: i64,
    /// The coach's team that season; `None` when the coach had no job.
    pub team: Option<Team>,
    /// Coached games played to a final score.
    pub wins: i64,
    pub losses: i64,
    pub points: TrendValue,
    pub points_allowed: TrendValue,
    pub yards: TrendValue,
    pub yards_allowed: TrendValue,
    pub pass_yards: TrendValue,
    pub rush_yards: TrendValue,
    /// Takeaways minus giveaways, per game.
    pub turnover_margin: TrendValue,
}

/// Every season of a dynasty, oldest first.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamTrends {
    pub seasons: Vec<SeasonTrend>,
}

/// One coached game: the final score from the coach's side (if played) and
/// both box scores (if recorded).
#[derive(Debug, Clone, Default)]
pub struct TrendGame {
    pub team_score: Option<i64>,
    pub opponent_score: Option<i64>,
    pub team: Option<TeamGameStats>,
    pub opponent: Option<TeamGameStats>,
}

/// A running total over the games that recorded it.
#[derive(Default)]
struct Sum {
    total: i64,
    games: i64,
}

impl Sum {
    fn add(&mut self, value: Option<i64>) {
        if let Some(value) = value {
            self.total += value;
            self.games += 1;
        }
    }

    fn value(&self) -> TrendValue {
        TrendValue::per_game(self.total, self.games, TrendSource::Games)
    }
}

/// A box score's total yards: total offense, or rushing plus passing.
pub(crate) fn total_yards(stats: &TeamGameStats) -> Option<i64> {
    stats
        .total_offense
        .or_else(|| Some(stats.rush_yards? + stats.passing_yards?))
}

/// The season totals' value when every number it needs was saved, else the games'.
fn prefer(totals: &TeamSeasonStats, total: Option<i64>, games: TrendValue) -> TrendValue {
    match (total, totals.games) {
        (Some(total), Some(n)) if n > 0 => {
            TrendValue::per_game(total, n, TrendSource::SeasonTotals)
        }
        _ => games,
    }
}

/// A season's trend values, from its saved totals and its coached games.
fn season_values(totals: &TeamSeasonStats, games: &[TrendGame]) -> (i64, i64, [TrendValue; 7]) {
    let (mut wins, mut losses) = (0, 0);
    let mut points = Sum::default();
    let mut points_allowed = Sum::default();
    let mut yards = Sum::default();
    let mut yards_allowed = Sum::default();
    let mut pass_yards = Sum::default();
    let mut rush_yards = Sum::default();
    let mut margin = Sum::default();
    for game in games {
        if let (Some(ours), Some(theirs)) = (game.team_score, game.opponent_score) {
            if ours > theirs {
                wins += 1;
            } else {
                losses += 1;
            }
            points.add(Some(ours));
            points_allowed.add(Some(theirs));
        }
        let us = game.team.as_ref();
        let them = game.opponent.as_ref();
        yards.add(us.and_then(total_yards));
        yards_allowed.add(them.and_then(total_yards));
        pass_yards.add(us.and_then(|s| s.passing_yards));
        rush_yards.add(us.and_then(|s| s.rush_yards));
        margin.add(
            us.and_then(turnovers)
                .zip(them.and_then(turnovers))
                .map(|(ours, theirs)| theirs - ours),
        );
    }
    let t = totals;
    let takeaways = t.interceptions.zip(t.fumbles_recovered).map(|(a, b)| a + b);
    let giveaways = t
        .interceptions_thrown
        .zip(t.fumbles_lost)
        .map(|(a, b)| a + b);
    let values = [
        prefer(t, t.points, points.value()),
        prefer(t, t.points_allowed, points_allowed.value()),
        prefer(t, t.total_yards, yards.value()),
        prefer(t, t.yards_allowed, yards_allowed.value()),
        prefer(t, t.pass_yards, pass_yards.value()),
        prefer(t, t.rush_yards, rush_yards.value()),
        prefer(
            t,
            takeaways.zip(giveaways).map(|(a, b)| a - b),
            margin.value(),
        ),
    ];
    (wins, losses, values)
}

/// A season's trend, from its saved totals and its coached games.
pub fn season_trend(
    season_id: i64,
    year: i64,
    team: Option<Team>,
    totals: &TeamSeasonStats,
    games: &[TrendGame],
) -> SeasonTrend {
    let (wins, losses, values) = season_values(totals, games);
    let [
        points,
        points_allowed,
        yards,
        yards_allowed,
        pass_yards,
        rush_yards,
        turnover_margin,
    ] = values;
    SeasonTrend {
        season_id,
        year,
        team,
        wins,
        losses,
        points,
        points_allowed,
        yards,
        yards_allowed,
        pass_yards,
        rush_yards,
        turnover_margin,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn side(f: impl FnOnce(&mut TeamGameStats)) -> TeamGameStats {
        let mut stats = TeamGameStats::default();
        f(&mut stats);
        stats
    }

    fn game(ours: i64, theirs: i64) -> TrendGame {
        TrendGame {
            team_score: Some(ours),
            opponent_score: Some(theirs),
            ..Default::default()
        }
    }

    #[test]
    fn games_give_per_game_values_over_the_games_that_recorded_them() {
        let games = [
            TrendGame {
                team: Some(side(|s| {
                    s.total_offense = Some(450);
                    s.passing_yards = Some(300);
                    s.rush_yards = Some(150);
                    s.turnovers = Some(1);
                })),
                opponent: Some(side(|s| {
                    s.rush_yards = Some(100);
                    s.passing_yards = Some(200);
                    s.fumbles_lost = Some(1);
                    s.interceptions_thrown = Some(2);
                })),
                ..game(35, 21)
            },
            TrendGame {
                team: Some(side(|s| s.passing_yards = Some(100))),
                ..game(10, 17)
            },
            // Not played yet: counts for nothing.
            TrendGame::default(),
        ];
        let trend = season_trend(1, 2026, None, &TeamSeasonStats::default(), &games);
        assert_eq!((trend.wins, trend.losses), (1, 1));
        assert_eq!(trend.points.value, Some(22.5));
        assert_eq!(trend.points.games, 2);
        assert_eq!(trend.points.source, Some(TrendSource::Games));
        assert_eq!(trend.points_allowed.value, Some(19.0));
        // The second game has no total offense and no rushing: not counted.
        assert_eq!((trend.yards.value, trend.yards.games), (Some(450.0), 1));
        assert_eq!(trend.yards_allowed.value, Some(300.0));
        assert_eq!(
            (trend.pass_yards.value, trend.pass_yards.games),
            (Some(200.0), 2)
        );
        assert_eq!(trend.rush_yards.value, Some(150.0));
        // 3 takeaways, 1 giveaway, in one game.
        assert_eq!(trend.turnover_margin.value, Some(2.0));
        assert_eq!(trend.turnover_margin.games, 1);
    }

    #[test]
    fn season_totals_win_when_they_have_every_number() {
        let totals = TeamSeasonStats {
            games: Some(12),
            points: Some(420),
            total_yards: Some(5400),
            interceptions: Some(10),
            fumbles_recovered: Some(8),
            interceptions_thrown: Some(6),
            fumbles_lost: Some(6),
            // No points allowed: that comes from the games.
            ..Default::default()
        };
        let trend = season_trend(1, 2026, None, &totals, &[game(28, 14)]);
        assert_eq!(trend.points.value, Some(35.0));
        assert_eq!(trend.points.games, 12);
        assert_eq!(trend.points.source, Some(TrendSource::SeasonTotals));
        assert_eq!(trend.yards.value, Some(450.0));
        assert_eq!(trend.turnover_margin.value, Some(0.5));
        assert_eq!(trend.points_allowed.value, Some(14.0));
        assert_eq!(trend.points_allowed.source, Some(TrendSource::Games));
        // The record always comes from the games.
        assert_eq!((trend.wins, trend.losses), (1, 0));
    }

    #[test]
    fn totals_without_games_played_and_nothing_recorded_give_no_values() {
        let totals = TeamSeasonStats {
            points: Some(420),
            ..Default::default()
        };
        let trend = season_trend(1, 2026, None, &totals, &[]);
        assert_eq!(trend.points, TrendValue::NONE);
        assert_eq!(trend.turnover_margin, TrendValue::NONE);
        assert_eq!((trend.wins, trend.losses), (0, 0));
    }
}
