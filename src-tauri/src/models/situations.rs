//! Situational splits: how the coach's team does in each kind of game (home
//! and away, close games, against ranked teams), quarter by quarter, on third
//! and fourth down, and its offensive identity (how much it runs and passes).
//!
//! Nothing here is stored. Everything is worked out from the coached games
//! played to a final score, their period scores, and their box scores. A value
//! that needs numbers no game recorded is `None`, never a guess.

use serde::Serialize;

use super::career::Record;
use super::dynasty::Team;
use super::schedule::{Location, Outcome, ScheduleGame};
use super::stats::TeamGameStats;
use super::team_efficiency::turnovers;

/// A final margin of this many points or fewer is a close game, as the game's
/// own recruiting pitches count it (0 to 7).
pub const CLOSE_MARGIN: i64 = 7;
/// A final margin of this many points or more is a blowout (15 or more); in
/// between (8 to 14) is a clear result.
pub const BLOWOUT_MARGIN: i64 = 15;
/// A season that ran on at least this share of its plays is run-first.
pub const RUN_FIRST_SHARE: f64 = 0.55;
/// A season that ran on at most this share of its plays is pass-first.
pub const PASS_FIRST_SHARE: f64 = 0.45;

/// One coached game played to a final score, from the coach's side.
#[derive(Debug, Clone)]
pub struct SituationGame {
    pub game: ScheduleGame,
    pub overtime_periods: i64,
    /// Points per period, quarters first, then each overtime; `None` where not recorded.
    pub team_periods: Vec<Option<i64>>,
    pub opponent_periods: Vec<Option<i64>>,
    pub team: Option<TeamGameStats>,
    pub opponent: Option<TeamGameStats>,
}

/// The kinds of game a season is split into.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SplitKind {
    All,
    Home,
    Away,
    Neutral,
    Conference,
    NonConference,
    /// The opponent was ranked in the Top 25 at kickoff.
    VsRanked,
    /// The opponent was ranked 1 to 10 at kickoff.
    VsTop10,
    VsUnranked,
    /// Decided by `CLOSE_MARGIN` points or fewer.
    Close,
    /// Decided by more than `CLOSE_MARGIN` and less than `BLOWOUT_MARGIN` points.
    Clear,
    /// Decided by `BLOWOUT_MARGIN` points or more.
    Blowout,
    Overtime,
    Postseason,
}

const SPLIT_ORDER: [SplitKind; 14] = [
    SplitKind::All,
    SplitKind::Home,
    SplitKind::Away,
    SplitKind::Neutral,
    SplitKind::Conference,
    SplitKind::NonConference,
    SplitKind::VsRanked,
    SplitKind::VsTop10,
    SplitKind::VsUnranked,
    SplitKind::Close,
    SplitKind::Clear,
    SplitKind::Blowout,
    SplitKind::Overtime,
    SplitKind::Postseason,
];

impl SplitKind {
    fn includes(self, g: &SituationGame) -> bool {
        let game = &g.game;
        let margin = match (game.team_score, game.opponent_score) {
            (Some(a), Some(b)) => (a - b).abs(),
            _ => return false,
        };
        match self {
            SplitKind::All => true,
            SplitKind::Home => game.location == Location::Home,
            SplitKind::Away => game.location == Location::Away,
            SplitKind::Neutral => game.location == Location::Neutral,
            SplitKind::Conference => game.conference_game,
            SplitKind::NonConference => !game.conference_game,
            SplitKind::VsRanked => game.opponent_rank.is_some(),
            SplitKind::VsTop10 => game.opponent_rank.is_some_and(|r| r <= 10),
            SplitKind::VsUnranked => game.opponent_rank.is_none(),
            SplitKind::Close => margin <= CLOSE_MARGIN,
            SplitKind::Clear => margin > CLOSE_MARGIN && margin < BLOWOUT_MARGIN,
            SplitKind::Blowout => margin >= BLOWOUT_MARGIN,
            SplitKind::Overtime => g.overtime_periods > 0,
            SplitKind::Postseason => game.phase != super::enums::GamePhase::RegularSeason,
        }
    }

    /// Splits that read the ranks say nothing when no rank was entered: an empty
    /// rank then means "not entered", not "unranked".
    fn needs_ranks(self) -> bool {
        matches!(
            self,
            SplitKind::VsRanked | SplitKind::VsTop10 | SplitKind::VsUnranked
        )
    }
}

/// Made out of tried, summed over the games that recorded both.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Conversions {
    pub made: i64,
    pub attempts: i64,
    /// Games that recorded both numbers.
    pub games: i64,
}

impl Conversions {
    fn add(&mut self, made: Option<i64>, attempts: Option<i64>) {
        if let (Some(made), Some(attempts)) = (made, attempts) {
            self.made += made;
            self.attempts += attempts;
            self.games += 1;
        }
    }

    /// The rate, 0 to 100; `None` with no attempts.
    pub fn rate(&self) -> Option<f64> {
        (self.attempts > 0).then_some(self.made as f64 / self.attempts as f64 * 100.0)
    }
}

/// One split of a season.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitLine {
    pub kind: SplitKind,
    pub record: Record,
    /// Per game; `None` with no games.
    pub points: Option<f64>,
    pub points_allowed: Option<f64>,
    /// Over the games whose box score has the yards and plays.
    pub yards_per_play: Option<f64>,
    pub yards_per_play_allowed: Option<f64>,
    /// Third-down conversion rate, 0 to 100.
    pub third_down: Option<f64>,
    /// Takeaways minus giveaways per game, over the games with both box scores' turnovers.
    pub turnover_margin: Option<f64>,
    /// Games with the coach's team's box score.
    pub box_scores: i64,
}

/// Points scored and allowed in one period, per game that recorded it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PeriodLine {
    /// "Q1" to "Q4", or "OT" for every overtime period together.
    pub label: String,
    pub points: Option<f64>,
    pub points_allowed: Option<f64>,
    /// Games that recorded this period for both teams.
    pub games: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Moment {
    Halftime,
    AfterThird,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Standing {
    Leading,
    Tied,
    Trailing,
}

/// The record when leading, tied, or trailing at a point in the game.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StandingLine {
    pub moment: Moment,
    pub standing: Standing,
    pub record: Record,
}

/// Third down, fourth down, and two-point tries, for and against.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Downs {
    pub third_down: Conversions,
    pub fourth_down: Conversions,
    pub two_point: Conversions,
    pub third_down_allowed: Conversions,
    pub fourth_down_allowed: Conversions,
    pub two_point_allowed: Conversions,
}

/// A season's situational splits.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonSituations {
    pub season_id: i64,
    pub year: i64,
    /// The coach's team that season; `None` when the coach had no job.
    pub team: Option<Team>,
    /// Coached games played to a final score.
    pub games: i64,
    /// Some counted game has a rank entered for either team. Without one, the
    /// ranked splits are left out.
    pub ranks_recorded: bool,
    /// In a fixed order; splits without a game are left out.
    pub splits: Vec<SplitLine>,
    /// Q1 to Q4, then OT when a game went to overtime.
    pub periods: Vec<PeriodLine>,
    /// Halftime then after the third quarter, each leading, tied, trailing.
    pub standings: Vec<StandingLine>,
    pub downs: Downs,
    pub close_margin: i64,
    pub blowout_margin: i64,
}

/// A box score's yards and plays: total offense over total plays, or rushing
/// plus passing over carries plus attempts. Mirrors `yards_per_play`.
fn yards_and_plays(stats: &TeamGameStats) -> Option<(i64, i64)> {
    let parts = || {
        let yards = stats.rush_yards? + stats.passing_yards?;
        let plays = stats.rush_attempts? + stats.pass_attempts?;
        Some((yards, plays))
    };
    stats
        .total_offense
        .zip(stats.total_plays)
        .or_else(parts)
        .filter(|(_, plays)| *plays > 0)
}

fn ratio(total: i64, count: i64) -> Option<f64> {
    (count > 0).then_some(total as f64 / count as f64)
}

fn split_line(kind: SplitKind, games: &[&SituationGame]) -> SplitLine {
    let mut record = Record::default();
    let (mut points, mut allowed) = (0, 0);
    let (mut yards, mut plays, mut yards_allowed, mut plays_allowed) = (0, 0, 0, 0);
    let mut third = Conversions::default();
    let (mut margin, mut margin_games) = (0, 0);
    let mut box_scores = 0;
    for g in games {
        record.add(g.game.outcome == Some(Outcome::Win));
        points += g.game.team_score.unwrap_or(0);
        allowed += g.game.opponent_score.unwrap_or(0);
        let us = g.team.as_ref();
        let them = g.opponent.as_ref();
        if us.is_some() {
            box_scores += 1;
        }
        if let Some((y, p)) = us.and_then(yards_and_plays) {
            yards += y;
            plays += p;
        }
        if let Some((y, p)) = them.and_then(yards_and_plays) {
            yards_allowed += y;
            plays_allowed += p;
        }
        if let Some(us) = us {
            third.add(us.third_down_conversions, us.third_down_attempts);
        }
        if let (Some(ours), Some(theirs)) = (us.and_then(turnovers), them.and_then(turnovers)) {
            margin += theirs - ours;
            margin_games += 1;
        }
    }
    let n = games.len() as i64;
    SplitLine {
        kind,
        record,
        points: ratio(points, n),
        points_allowed: ratio(allowed, n),
        yards_per_play: ratio(yards, plays),
        yards_per_play_allowed: ratio(yards_allowed, plays_allowed),
        third_down: third.rate(),
        turnover_margin: ratio(margin, margin_games),
        box_scores,
    }
}

/// Both teams' points through the first `periods` periods, when all were recorded.
fn score_through(g: &SituationGame, periods: usize) -> Option<(i64, i64)> {
    let sum = |list: &[Option<i64>]| -> Option<i64> {
        (0..periods).map(|i| list.get(i).copied().flatten()).sum()
    };
    Some((sum(&g.team_periods)?, sum(&g.opponent_periods)?))
}

fn period_lines(games: &[SituationGame]) -> Vec<PeriodLine> {
    let mut lines: Vec<PeriodLine> = (0..4)
        .map(|i| {
            let (mut ours, mut theirs, mut n) = (0, 0, 0);
            for g in games {
                let us = g.team_periods.get(i).copied().flatten();
                let them = g.opponent_periods.get(i).copied().flatten();
                if let (Some(us), Some(them)) = (us, them) {
                    ours += us;
                    theirs += them;
                    n += 1;
                }
            }
            PeriodLine {
                label: format!("Q{}", i + 1),
                points: ratio(ours, n),
                points_allowed: ratio(theirs, n),
                games: n,
            }
        })
        .collect();
    // Overtime: every overtime period together, over the games that went to
    // overtime and recorded all of them for both teams.
    let (mut ours, mut theirs, mut n) = (0, 0, 0);
    let mut any_overtime = false;
    for g in games.iter().filter(|g| g.overtime_periods > 0) {
        any_overtime = true;
        let periods = 4 + g.overtime_periods as usize;
        let extra = |list: &[Option<i64>]| -> Option<i64> {
            (4..periods).map(|i| list.get(i).copied().flatten()).sum()
        };
        if let (Some(us), Some(them)) = (extra(&g.team_periods), extra(&g.opponent_periods)) {
            ours += us;
            theirs += them;
            n += 1;
        }
    }
    if any_overtime {
        lines.push(PeriodLine {
            label: "OT".into(),
            points: ratio(ours, n),
            points_allowed: ratio(theirs, n),
            games: n,
        });
    }
    lines
}

fn standing_lines(games: &[SituationGame]) -> Vec<StandingLine> {
    let mut lines = Vec::new();
    for (moment, periods) in [(Moment::Halftime, 2), (Moment::AfterThird, 3)] {
        for standing in [Standing::Leading, Standing::Tied, Standing::Trailing] {
            let mut record = Record::default();
            for g in games {
                let Some((us, them)) = score_through(g, periods) else {
                    continue;
                };
                let now = match us.cmp(&them) {
                    std::cmp::Ordering::Greater => Standing::Leading,
                    std::cmp::Ordering::Equal => Standing::Tied,
                    std::cmp::Ordering::Less => Standing::Trailing,
                };
                if now == standing {
                    record.add(g.game.outcome == Some(Outcome::Win));
                }
            }
            lines.push(StandingLine {
                moment,
                standing,
                record,
            });
        }
    }
    lines
}

fn downs(games: &[SituationGame]) -> Downs {
    let mut downs = Downs::default();
    for g in games {
        if let Some(us) = &g.team {
            downs
                .third_down
                .add(us.third_down_conversions, us.third_down_attempts);
            downs
                .fourth_down
                .add(us.fourth_down_conversions, us.fourth_down_attempts);
            downs
                .two_point
                .add(us.two_point_conversions, us.two_point_attempts);
        }
        if let Some(them) = &g.opponent {
            downs
                .third_down_allowed
                .add(them.third_down_conversions, them.third_down_attempts);
            downs
                .fourth_down_allowed
                .add(them.fourth_down_conversions, them.fourth_down_attempts);
            downs
                .two_point_allowed
                .add(them.two_point_conversions, them.two_point_attempts);
        }
    }
    downs
}

/// A season's splits. Games without both final scores, or not coached, should
/// not be passed; any that are are skipped.
pub fn season_situations(
    season_id: i64,
    year: i64,
    team: Option<Team>,
    games: Vec<SituationGame>,
) -> SeasonSituations {
    let games: Vec<SituationGame> = games
        .into_iter()
        .filter(|g| g.game.coached && g.game.outcome.is_some())
        .collect();
    let ranks_recorded = games
        .iter()
        .any(|g| g.game.team_rank.is_some() || g.game.opponent_rank.is_some());
    let splits = SPLIT_ORDER
        .iter()
        .filter(|kind| ranks_recorded || !kind.needs_ranks())
        .filter_map(|&kind| {
            let chosen: Vec<&SituationGame> = games.iter().filter(|g| kind.includes(g)).collect();
            (!chosen.is_empty()).then(|| split_line(kind, &chosen))
        })
        .collect();
    SeasonSituations {
        season_id,
        year,
        team,
        games: games.len() as i64,
        ranks_recorded,
        splits,
        periods: period_lines(&games),
        standings: standing_lines(&games),
        downs: downs(&games),
        close_margin: CLOSE_MARGIN,
        blowout_margin: BLOWOUT_MARGIN,
    }
}

/// How a season's offense leaned.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum OffenseStyle {
    RunFirst,
    Balanced,
    PassFirst,
}

/// One season's offensive identity, from the coached games' box scores that
/// recorded carries, pass attempts, and both yardages.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonIdentity {
    pub season_id: i64,
    pub year: i64,
    pub team: Option<Team>,
    /// Games counted.
    pub games: i64,
    pub rush_plays: i64,
    pub pass_plays: i64,
    pub rush_yards: i64,
    pub pass_yards: i64,
    /// Over the counted games that recorded both touchdown counts.
    pub rush_tds: i64,
    pub pass_tds: i64,
    /// Share of plays that were runs, 0 to 100; `None` with no plays.
    pub run_share: Option<f64>,
    /// Share of yards gained running, 0 to 100; `None` unless yards were gained.
    pub run_yard_share: Option<f64>,
    pub yards_per_carry: Option<f64>,
    pub yards_per_attempt: Option<f64>,
    /// Plays per game: the offense's pace.
    pub plays_per_game: Option<f64>,
    /// Time of possession per game, in seconds, over the games that recorded it.
    pub possession_seconds: Option<f64>,
    pub style: Option<OffenseStyle>,
}

/// Every season of a dynasty, oldest first.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OffensiveIdentity {
    pub seasons: Vec<SeasonIdentity>,
    /// The run shares where a season turns run-first or pass-first, 0 to 100.
    pub run_first_share: f64,
    pub pass_first_share: f64,
}

/// A season's offensive identity from its coached games' box scores (the coach's team's side).
pub fn season_identity(
    season_id: i64,
    year: i64,
    team: Option<Team>,
    box_scores: &[TeamGameStats],
) -> SeasonIdentity {
    let mut s = SeasonIdentity {
        season_id,
        year,
        team,
        games: 0,
        rush_plays: 0,
        pass_plays: 0,
        rush_yards: 0,
        pass_yards: 0,
        rush_tds: 0,
        pass_tds: 0,
        run_share: None,
        run_yard_share: None,
        yards_per_carry: None,
        yards_per_attempt: None,
        plays_per_game: None,
        possession_seconds: None,
        style: None,
    };
    let (mut possession, mut possession_games) = (0, 0);
    for b in box_scores {
        let (Some(carries), Some(attempts), Some(rush), Some(pass)) = (
            b.rush_attempts,
            b.pass_attempts,
            b.rush_yards,
            b.passing_yards,
        ) else {
            continue;
        };
        s.games += 1;
        s.rush_plays += carries;
        s.pass_plays += attempts;
        s.rush_yards += rush;
        s.pass_yards += pass;
        if let (Some(r), Some(p)) = (b.rush_tds, b.pass_tds) {
            s.rush_tds += r;
            s.pass_tds += p;
        }
        if let Some(seconds) = b.time_of_possession_seconds {
            possession += seconds;
            possession_games += 1;
        }
    }
    let plays = s.rush_plays + s.pass_plays;
    let share = ratio(s.rush_plays, plays);
    s.run_share = share.map(|v| v * 100.0);
    let yards = s.rush_yards.max(0) + s.pass_yards.max(0);
    s.run_yard_share = ratio(s.rush_yards.max(0), yards).map(|v| v * 100.0);
    s.yards_per_carry = ratio(s.rush_yards, s.rush_plays);
    s.yards_per_attempt = ratio(s.pass_yards, s.pass_plays);
    s.plays_per_game = ratio(plays, s.games);
    s.possession_seconds = ratio(possession, possession_games);
    s.style = share.map(|share| {
        if share >= RUN_FIRST_SHARE {
            OffenseStyle::RunFirst
        } else if share <= PASS_FIRST_SHARE {
            OffenseStyle::PassFirst
        } else {
            OffenseStyle::Balanced
        }
    });
    s
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::enums::GamePhase;

    fn team(id: i64) -> Team {
        Team {
            id,
            dynasty_id: 1,
            school_name: format!("Team {id}"),
            nickname: None,
            abbreviation: None,
            conference: None,
            fcs: false,
            replaced_school: None,
        }
    }

    fn game(ours: i64, theirs: i64, f: impl FnOnce(&mut SituationGame)) -> SituationGame {
        let mut g = SituationGame {
            game: ScheduleGame {
                id: 1,
                opponent: team(2),
                location: Location::Home,
                phase: GamePhase::RegularSeason,
                name: None,
                team_rank: None,
                opponent_rank: None,
                team_score: Some(ours),
                opponent_score: Some(theirs),
                outcome: Some(if ours > theirs {
                    Outcome::Win
                } else {
                    Outcome::Loss
                }),
                simulated: false,
                conference_game: false,
                has_stats: false,
                has_period_scores: false,
                coached: true,
            },
            overtime_periods: 0,
            team_periods: Vec::new(),
            opponent_periods: Vec::new(),
            team: None,
            opponent: None,
        };
        f(&mut g);
        g
    }

    fn split(s: &SeasonSituations, kind: SplitKind) -> &SplitLine {
        s.splits.iter().find(|l| l.kind == kind).unwrap()
    }

    fn periods(list: [i64; 4]) -> Vec<Option<i64>> {
        list.iter().copied().map(Some).collect()
    }

    #[test]
    fn splits_count_each_kind_of_game() {
        let games = vec![
            game(24, 21, |g| g.game.conference_game = true),
            game(10, 38, |g| g.game.location = Location::Away),
            game(45, 7, |g| g.game.location = Location::Neutral),
            // Not coached: left out everywhere.
            game(50, 0, |g| g.game.coached = false),
        ];
        let s = season_situations(1, 2026, Some(team(1)), games);
        assert_eq!(s.games, 3);
        let all = split(&s, SplitKind::All);
        assert_eq!(all.record, Record { wins: 2, losses: 1 });
        assert_eq!(all.points, Some(79.0 / 3.0));
        assert_eq!(split(&s, SplitKind::Home).record.wins, 1);
        assert_eq!(split(&s, SplitKind::Away).record.losses, 1);
        assert_eq!(
            split(&s, SplitKind::Close).record,
            Record { wins: 1, losses: 0 }
        );
        assert_eq!(
            split(&s, SplitKind::Blowout).record,
            Record { wins: 1, losses: 1 }
        );
        assert_eq!(split(&s, SplitKind::Conference).record.wins, 1);
        assert_eq!(
            split(&s, SplitKind::NonConference).record,
            Record { wins: 1, losses: 1 }
        );
        // No ranks entered: the ranked splits say nothing, and empty splits are left out.
        assert!(!s.ranks_recorded);
        assert!(s.splits.iter().all(|l| !l.kind.needs_ranks()));
        assert!(s.splits.iter().all(|l| l.kind != SplitKind::Overtime));
    }

    #[test]
    fn margins_fall_into_close_clear_and_blowout_bands() {
        let games = vec![
            game(7, 0, |_| {}),
            game(8, 0, |_| {}),
            game(14, 0, |_| {}),
            game(0, 15, |_| {}),
        ];
        let s = season_situations(1, 2026, None, games);
        let record = |kind| split(&s, kind).record;
        assert_eq!(record(SplitKind::Close), Record { wins: 1, losses: 0 });
        assert_eq!(record(SplitKind::Clear), Record { wins: 2, losses: 0 });
        assert_eq!(record(SplitKind::Blowout), Record { wins: 0, losses: 1 });
    }

    #[test]
    fn ranked_splits_show_once_a_rank_is_entered() {
        let games = vec![
            game(31, 28, |g| g.game.opponent_rank = Some(8)),
            game(20, 23, |g| g.game.opponent_rank = Some(19)),
            game(35, 3, |_| {}),
        ];
        let s = season_situations(1, 2026, None, games);
        assert!(s.ranks_recorded);
        assert_eq!(
            split(&s, SplitKind::VsRanked).record,
            Record { wins: 1, losses: 1 }
        );
        assert_eq!(
            split(&s, SplitKind::VsTop10).record,
            Record { wins: 1, losses: 0 }
        );
        assert_eq!(
            split(&s, SplitKind::VsUnranked).record,
            Record { wins: 1, losses: 0 }
        );
    }

    #[test]
    fn box_score_values_count_only_games_that_recorded_them() {
        let games = vec![
            game(28, 14, |g| {
                g.team = Some(TeamGameStats {
                    total_offense: Some(420),
                    total_plays: Some(70),
                    third_down_conversions: Some(6),
                    third_down_attempts: Some(12),
                    turnovers: Some(1),
                    ..Default::default()
                });
                g.opponent = Some(TeamGameStats {
                    total_offense: Some(250),
                    total_plays: Some(50),
                    turnovers: Some(3),
                    ..Default::default()
                });
            }),
            game(17, 20, |_| {}),
        ];
        let s = season_situations(1, 2026, None, games);
        let all = split(&s, SplitKind::All);
        assert_eq!(all.yards_per_play, Some(6.0));
        assert_eq!(all.yards_per_play_allowed, Some(5.0));
        assert_eq!(all.third_down, Some(50.0));
        assert_eq!(all.turnover_margin, Some(2.0));
        assert_eq!(all.box_scores, 1);
        assert_eq!(s.downs.third_down.games, 1);
        assert_eq!(s.downs.fourth_down.rate(), None);
    }

    #[test]
    fn quarters_and_standings_use_recorded_periods() {
        let games = vec![
            // Trailing at half, won: 0-7, 7-7 | 14-0, 7-3 → 28-17.
            game(28, 17, |g| {
                g.team_periods = periods([0, 7, 14, 7]);
                g.opponent_periods = periods([7, 7, 0, 3]);
            }),
            // Tied at half, trailing after three, lost in overtime: 7-7 | 0-10, 10-0 → 17-17, OT 7-14.
            game(24, 31, |g| {
                g.overtime_periods = 1;
                g.team_periods = vec![Some(7), Some(0), Some(0), Some(10), Some(7)];
                g.opponent_periods = vec![Some(0), Some(7), Some(10), Some(0), Some(14)];
            }),
            // Only the first quarter recorded.
            game(10, 0, |g| {
                g.team_periods = vec![Some(3), None, None, None];
                g.opponent_periods = vec![Some(0), None, None, None];
            }),
        ];
        let s = season_situations(1, 2026, None, games);
        let q1 = &s.periods[0];
        assert_eq!((q1.label.as_str(), q1.games), ("Q1", 3));
        assert_eq!(q1.points, Some(10.0 / 3.0));
        assert_eq!(s.periods[3].games, 2);
        let ot = s.periods.last().unwrap();
        assert_eq!(
            (ot.label.as_str(), ot.points, ot.points_allowed),
            ("OT", Some(7.0), Some(14.0))
        );
        let find = |moment, standing| {
            s.standings
                .iter()
                .find(|l| l.moment == moment && l.standing == standing)
                .unwrap()
                .record
        };
        assert_eq!(
            find(Moment::Halftime, Standing::Trailing),
            Record { wins: 1, losses: 0 }
        );
        assert_eq!(
            find(Moment::Halftime, Standing::Tied),
            Record { wins: 0, losses: 1 }
        );
        assert_eq!(
            find(Moment::AfterThird, Standing::Leading),
            Record { wins: 1, losses: 0 }
        );
        assert_eq!(
            find(Moment::AfterThird, Standing::Trailing),
            Record { wins: 0, losses: 1 }
        );
        assert_eq!(split(&s, SplitKind::Overtime).record.losses, 1);
    }

    #[test]
    fn identity_leans_on_the_share_of_runs() {
        let b = |carries, attempts, rush, pass| TeamGameStats {
            rush_attempts: Some(carries),
            pass_attempts: Some(attempts),
            rush_yards: Some(rush),
            passing_yards: Some(pass),
            time_of_possession_seconds: Some(1800),
            ..Default::default()
        };
        let run = season_identity(1, 2026, None, &[b(45, 25, 250, 180), b(40, 20, 175, 150)]);
        assert_eq!(run.games, 2);
        assert_eq!(run.style, Some(OffenseStyle::RunFirst));
        assert_eq!(run.plays_per_game, Some(65.0));
        assert_eq!(run.yards_per_carry, Some(5.0));
        assert_eq!(run.possession_seconds, Some(1800.0));
        let pass = season_identity(1, 2026, None, &[b(25, 45, 100, 380)]);
        assert_eq!(pass.style, Some(OffenseStyle::PassFirst));
        let even = season_identity(1, 2026, None, &[b(35, 35, 150, 250)]);
        assert_eq!(even.style, Some(OffenseStyle::Balanced));
        assert_eq!(even.run_yard_share, Some(37.5));
        let missing = season_identity(1, 2026, None, &[TeamGameStats::default()]);
        assert_eq!((missing.games, missing.style), (0, None));
    }
}
