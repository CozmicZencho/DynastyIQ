//! The records book: the best single games, seasons, and careers of the coach's
//! program, worked out from what is recorded. Pure, so the rules are tested
//! without a database; `database/records_book.rs` gathers the data.
//!
//! Only games the coach coached and that have a final score count. Season
//! values come from the saved season totals when they have the value,
//! otherwise from the season's games, but only when every counted game has it
//! (a partial sum would understate the season). Players' season values come
//! from their saved season totals, otherwise from their recorded game lines,
//! and say so in a note. Nothing is guessed: a value that isn't recorded
//! leaves the game, season, or player out of that record.

use std::collections::BTreeMap;

use serde::Serialize;

use super::dynasty::Team;
use super::schedule::{Location, Outcome, ScheduleGame};
use super::season_stats::TeamSeasonStats;
use super::stats::{PassingLine, ReceivingLine, RushingLine, TeamGameStats};

/// How many holders each record lists.
pub const RECORD_LIST_LENGTH: usize = 5;

/// One game the coach coached, with what was recorded for it.
#[derive(Debug, Clone)]
pub struct RecordGameData {
    pub game: ScheduleGame,
    pub week: i64,
    pub week_label: String,
    /// The coach's team's box score.
    pub team: Option<TeamGameStats>,
    /// The opponent's box score.
    pub opponent: Option<TeamGameStats>,
    /// The coach's team's player lines.
    pub passing: Vec<PassingLine>,
    pub rushing: Vec<RushingLine>,
    pub receiving: Vec<ReceivingLine>,
}

/// A player's saved season totals, by `PlayerStat`.
#[derive(Debug, Clone, Default)]
pub struct PlayerSeasonTotals {
    pub player_id: i64,
    pub values: BTreeMap<PlayerStat, f64>,
}

/// One season the coach coached the program.
#[derive(Debug, Clone)]
pub struct RecordSeasonData {
    pub year: i64,
    pub school: Team,
    /// Oldest first.
    pub games: Vec<RecordGameData>,
    pub totals: Option<TeamSeasonStats>,
    pub player_totals: Vec<PlayerSeasonTotals>,
}

/// A player as the records book names them.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordPlayer {
    pub id: i64,
    pub first_name: Option<String>,
    pub last_name: String,
    pub position: Option<String>,
}

/// The game a single-game record was set in, from the coach's team's side.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordGame {
    pub id: i64,
    pub week_label: String,
    pub opponent: Team,
    pub location: Location,
    pub team_score: Option<i64>,
    pub opponent_score: Option<i64>,
    pub opponent_rank: Option<i64>,
    pub outcome: Option<Outcome>,
}

/// How the frontend shows a value.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum RecordFormat {
    /// A whole number: 412.
    Count,
    /// One decimal place: 38.5.
    Decimal,
    /// A Top 25 rank: No. 3.
    Rank,
    /// A plus sign when above zero: +14.
    Signed,
}

/// One holder of a record.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordEntry {
    /// 1 for the record itself. Tied values share a rank.
    pub rank: i64,
    pub value: f64,
    /// The season, or the first season of a career or streak.
    pub year: i64,
    /// The last season of a career or streak, when it differs from `year`.
    pub last_year: Option<i64>,
    pub school: Team,
    pub player: Option<RecordPlayer>,
    pub game: Option<RecordGame>,
    /// Where the value came from, when it isn't plain ("From 11 games' box scores").
    pub note: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordCategory {
    pub key: &'static str,
    pub label: &'static str,
    pub format: RecordFormat,
    pub lower_is_better: bool,
    /// Best first, at most `RECORD_LIST_LENGTH` (more when tied for the last place).
    pub entries: Vec<RecordEntry>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordSection {
    pub key: &'static str,
    pub title: &'static str,
    pub records: Vec<RecordCategory>,
}

/// The records book for one program, or for the coach's whole career.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordsBook {
    /// The program shown; `None` for the coach's whole career.
    pub school: Option<Team>,
    /// Every school the coach has coached, in the order they were coached.
    pub schools: Vec<Team>,
    /// Seasons and final games counted.
    pub seasons: i64,
    pub games: i64,
    pub sections: Vec<RecordSection>,
}

/// A player statistic kept in the records book.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum PlayerStat {
    PassingYards,
    PassingTds,
    RushingYards,
    RushingTds,
    ReceivingYards,
    Receptions,
    ReceivingTds,
    Tackles,
    TacklesForLoss,
    Sacks,
    Interceptions,
}

struct PlayerStatInfo {
    stat: PlayerStat,
    key: &'static str,
    label: &'static str,
    /// Only season totals have it (defense isn't recorded per game).
    season_only: bool,
    format: RecordFormat,
}

const PLAYER_STATS: [PlayerStatInfo; 11] = [
    stat(
        PlayerStat::PassingYards,
        "passingYards",
        "Passing yards",
        false,
    ),
    stat(
        PlayerStat::PassingTds,
        "passingTds",
        "Passing touchdowns",
        false,
    ),
    stat(
        PlayerStat::RushingYards,
        "rushingYards",
        "Rushing yards",
        false,
    ),
    stat(
        PlayerStat::RushingTds,
        "rushingTds",
        "Rushing touchdowns",
        false,
    ),
    stat(
        PlayerStat::ReceivingYards,
        "receivingYards",
        "Receiving yards",
        false,
    ),
    stat(PlayerStat::Receptions, "receptions", "Receptions", false),
    stat(
        PlayerStat::ReceivingTds,
        "receivingTds",
        "Receiving touchdowns",
        false,
    ),
    stat(PlayerStat::Tackles, "tackles", "Tackles", true),
    stat(
        PlayerStat::TacklesForLoss,
        "tacklesForLoss",
        "Tackles for loss",
        true,
    ),
    PlayerStatInfo {
        stat: PlayerStat::Sacks,
        key: "sacks",
        label: "Sacks",
        season_only: true,
        format: RecordFormat::Decimal,
    },
    stat(
        PlayerStat::Interceptions,
        "interceptions",
        "Interceptions",
        true,
    ),
];

/// The player statistics recorded per game: (statistic, key, label, format).
/// The keys match the records book's "playerGame" categories.
pub fn game_player_stats()
-> impl Iterator<Item = (PlayerStat, &'static str, &'static str, RecordFormat)> {
    PLAYER_STATS
        .iter()
        .filter(|info| !info.season_only)
        .map(|info| (info.stat, info.key, info.label, info.format))
}

const fn stat(
    stat: PlayerStat,
    key: &'static str,
    label: &'static str,
    season_only: bool,
) -> PlayerStatInfo {
    PlayerStatInfo {
        stat,
        key,
        label,
        season_only,
        format: RecordFormat::Count,
    }
}

impl RecordGameData {
    fn record_game(&self) -> RecordGame {
        RecordGame {
            id: self.game.id,
            week_label: self.week_label.clone(),
            opponent: self.game.opponent.clone(),
            location: self.game.location,
            team_score: self.game.team_score,
            opponent_score: self.game.opponent_score,
            opponent_rank: self.game.opponent_rank,
            outcome: self.game.outcome,
        }
    }

    /// A player's value in this game; `None` when they have no line with it.
    pub fn player_value(&self, player_id: i64, stat: PlayerStat) -> Option<i64> {
        fn sum<L>(
            lines: &[L],
            id: impl Fn(&L) -> i64,
            value: impl Fn(&L) -> Option<i64>,
            player: i64,
        ) -> Option<i64> {
            lines
                .iter()
                .filter(|l| id(l) == player)
                .filter_map(value)
                .reduce(|a, b| a + b)
        }
        match stat {
            PlayerStat::PassingYards => sum(&self.passing, |l| l.player_id, |l| l.yards, player_id),
            PlayerStat::PassingTds => sum(&self.passing, |l| l.player_id, |l| l.tds, player_id),
            PlayerStat::RushingYards => sum(&self.rushing, |l| l.player_id, |l| l.yards, player_id),
            PlayerStat::RushingTds => sum(&self.rushing, |l| l.player_id, |l| l.tds, player_id),
            PlayerStat::ReceivingYards => {
                sum(&self.receiving, |l| l.player_id, |l| l.yards, player_id)
            }
            PlayerStat::Receptions => sum(
                &self.receiving,
                |l| l.player_id,
                |l| l.receptions,
                player_id,
            ),
            PlayerStat::ReceivingTds => sum(&self.receiving, |l| l.player_id, |l| l.tds, player_id),
            _ => None,
        }
    }

    /// The players with a passing, rushing, or receiving line in this game.
    pub fn player_ids(&self) -> Vec<i64> {
        let mut ids: Vec<i64> = self
            .passing
            .iter()
            .map(|l| l.player_id)
            .chain(self.rushing.iter().map(|l| l.player_id))
            .chain(self.receiving.iter().map(|l| l.player_id))
            .collect();
        ids.sort_unstable();
        ids.dedup();
        ids
    }
}

/// Yards gained: total offense, or rushing plus passing yards when it wasn't recorded.
fn yards(stats: &TeamGameStats) -> Option<i64> {
    stats
        .total_offense
        .or_else(|| Some(stats.rush_yards? + stats.passing_yards?))
}

/// A candidate before ranking. `order` breaks ties: the earlier holder first.
struct Candidate {
    value: f64,
    order: (i64, i64, i64),
    entry: RecordEntry,
}

fn category(
    key: &'static str,
    label: &'static str,
    format: RecordFormat,
    lower_is_better: bool,
    mut candidates: Vec<Candidate>,
) -> RecordCategory {
    candidates.sort_by(|a, b| {
        let by_value = if lower_is_better {
            a.value.total_cmp(&b.value)
        } else {
            b.value.total_cmp(&a.value)
        };
        by_value.then(a.order.cmp(&b.order))
    });
    let mut entries: Vec<RecordEntry> = Vec::new();
    for (i, mut c) in candidates.into_iter().enumerate() {
        let tied_with_last = entries.last().is_some_and(|e| e.value == c.value);
        if i >= RECORD_LIST_LENGTH && !tied_with_last {
            break;
        }
        c.entry.rank = if tied_with_last {
            entries.last().map_or(1, |e| e.rank)
        } else {
            i as i64 + 1
        };
        c.entry.value = c.value;
        entries.push(c.entry);
    }
    RecordCategory {
        key,
        label,
        format,
        lower_is_better,
        entries,
    }
}

fn entry(year: i64, school: &Team) -> RecordEntry {
    RecordEntry {
        rank: 0,
        value: 0.0,
        year,
        last_year: None,
        school: school.clone(),
        player: None,
        game: None,
        note: None,
    }
}

fn games_note(count: usize) -> String {
    if count == 1 {
        "From 1 game's box score".into()
    } else {
        format!("From {count} games' box scores")
    }
}

/// Builds the records book from the seasons in scope (oldest first).
pub fn records_book(
    school: Option<Team>,
    schools: Vec<Team>,
    seasons: &[RecordSeasonData],
    players: &BTreeMap<i64, RecordPlayer>,
) -> RecordsBook {
    let games = seasons.iter().map(|s| s.games.len() as i64).sum();
    RecordsBook {
        school,
        schools,
        seasons: seasons.len() as i64,
        games,
        sections: vec![
            RecordSection {
                key: "teamGame",
                title: "Team: single game",
                records: team_game_records(seasons),
            },
            RecordSection {
                key: "teamSeason",
                title: "Team: season",
                records: team_season_records(seasons),
            },
            RecordSection {
                key: "coach",
                title: "Coach",
                records: coach_records(seasons),
            },
            RecordSection {
                key: "playerGame",
                title: "Players: single game",
                records: player_game_records(seasons, players),
            },
            RecordSection {
                key: "playerSeason",
                title: "Players: season",
                records: player_season_records(seasons, players),
            },
            RecordSection {
                key: "playerCareer",
                title: "Players: career",
                records: player_career_records(seasons, players),
            },
        ],
    }
}

// --- Team: single game ---------------------------------------------------------

type GameValue = fn(&RecordGameData) -> Option<i64>;

fn team_game_records(seasons: &[RecordSeasonData]) -> Vec<RecordCategory> {
    let list: [(&str, &str, bool, GameValue); 9] = [
        ("points", "Most points scored", false, |g| g.game.team_score),
        ("margin", "Largest margin of victory", false, |g| {
            let margin = g.game.team_score? - g.game.opponent_score?;
            (margin > 0).then_some(margin)
        }),
        ("totalOffense", "Most total offense", false, |g| {
            yards(g.team.as_ref()?)
        }),
        ("passingYards", "Most passing yards", false, |g| {
            g.team.as_ref()?.passing_yards
        }),
        ("rushingYards", "Most rushing yards", false, |g| {
            g.team.as_ref()?.rush_yards
        }),
        ("firstDowns", "Most first downs", false, |g| {
            g.team.as_ref()?.first_downs
        }),
        ("takeaways", "Most takeaways", false, |g| {
            g.opponent.as_ref()?.turnovers.filter(|t| *t > 0)
        }),
        ("fewestPointsAllowed", "Fewest points allowed", true, |g| {
            g.game.opponent_score
        }),
        ("fewestYardsAllowed", "Fewest yards allowed", true, |g| {
            yards(g.opponent.as_ref()?)
        }),
    ];
    list.into_iter()
        .map(|(key, label, lower, value)| {
            let candidates = seasons
                .iter()
                .flat_map(|s| s.games.iter().map(move |g| (s, g)))
                .filter_map(|(s, g)| {
                    let v = value(g)?;
                    let mut e = entry(s.year, &s.school);
                    e.game = Some(g.record_game());
                    Some(Candidate {
                        value: v as f64,
                        order: (s.year, g.week, 0),
                        entry: e,
                    })
                })
                .collect();
            category(key, label, RecordFormat::Count, lower, candidates)
        })
        .collect()
}

// --- Team: season ---------------------------------------------------------------

/// A season value: the saved season total, else the sum over the games when
/// every game has it. Carries a note when it came from the games.
fn season_value(
    season: &RecordSeasonData,
    total: Option<i64>,
    game: impl Fn(&RecordGameData) -> Option<i64>,
) -> Option<(i64, Option<String>)> {
    if let Some(total) = total {
        return Some((total, None));
    }
    if season.games.is_empty() {
        return None;
    }
    let sum = season.games.iter().map(&game).sum::<Option<i64>>()?;
    Some((sum, Some(games_note(season.games.len()))))
}

/// Games behind a per-game value: the saved count with saved totals, else the counted games.
fn per_game(
    season: &RecordSeasonData,
    value: Option<(i64, Option<String>)>,
) -> Option<(f64, Option<String>)> {
    let (value, note) = value?;
    let games = match note {
        None => season.totals.as_ref()?.games?,
        Some(_) => season.games.len() as i64,
    };
    (games > 0).then_some((value as f64 / games as f64, note))
}

fn team_season_records(seasons: &[RecordSeasonData]) -> Vec<RecordCategory> {
    let totals = |s: &RecordSeasonData| s.totals.clone().unwrap_or_default();
    let points = |s: &RecordSeasonData| season_value(s, totals(s).points, |g| g.game.team_score);
    let allowed =
        |s: &RecordSeasonData| season_value(s, totals(s).points_allowed, |g| g.game.opponent_score);

    type SeasonValue<'a> = Box<dyn Fn(&RecordSeasonData) -> Option<(f64, Option<String>)> + 'a>;
    let list: Vec<(&str, &str, RecordFormat, bool, SeasonValue)> = vec![
        (
            "wins",
            "Most wins",
            RecordFormat::Count,
            false,
            Box::new(|s| {
                (!s.games.is_empty()).then(|| {
                    let wins = s
                        .games
                        .iter()
                        .filter(|g| g.game.outcome == Some(Outcome::Win))
                        .count();
                    (wins as f64, None)
                })
            }),
        ),
        (
            "points",
            "Most points scored",
            RecordFormat::Count,
            false,
            Box::new(move |s| points(s).map(|(v, n)| (v as f64, n))),
        ),
        (
            "pointsPerGame",
            "Most points per game",
            RecordFormat::Decimal,
            false,
            Box::new(move |s| per_game(s, points(s))),
        ),
        (
            "pointsAllowedPerGame",
            "Fewest points allowed per game",
            RecordFormat::Decimal,
            true,
            Box::new(move |s| per_game(s, allowed(s))),
        ),
        (
            "totalYards",
            "Most total offense",
            RecordFormat::Count,
            false,
            Box::new(move |s| {
                season_value(s, totals(s).total_yards, |g| yards(g.team.as_ref()?))
                    .map(|(v, n)| (v as f64, n))
            }),
        ),
        (
            "passingYards",
            "Most passing yards",
            RecordFormat::Count,
            false,
            Box::new(move |s| {
                season_value(s, totals(s).pass_yards, |g| g.team.as_ref()?.passing_yards)
                    .map(|(v, n)| (v as f64, n))
            }),
        ),
        (
            "rushingYards",
            "Most rushing yards",
            RecordFormat::Count,
            false,
            Box::new(move |s| {
                season_value(s, totals(s).rush_yards, |g| g.team.as_ref()?.rush_yards)
                    .map(|(v, n)| (v as f64, n))
            }),
        ),
        (
            "turnoverMargin",
            "Best turnover margin",
            RecordFormat::Signed,
            false,
            Box::new(move |s| {
                let t = totals(s);
                let saved = (|| {
                    Some(
                        t.interceptions? + t.fumbles_recovered?
                            - t.interceptions_thrown?
                            - t.fumbles_lost?,
                    )
                })();
                season_value(s, saved, |g| {
                    Some(g.opponent.as_ref()?.turnovers? - g.team.as_ref()?.turnovers?)
                })
                .map(|(v, n)| (v as f64, n))
            }),
        ),
    ];
    list.into_iter()
        .map(|(key, label, format, lower, value)| {
            let candidates = seasons
                .iter()
                .filter_map(|s| {
                    let (v, note) = value(s)?;
                    let mut e = entry(s.year, &s.school);
                    e.note = note;
                    Some(Candidate {
                        value: v,
                        order: (s.year, 0, 0),
                        entry: e,
                    })
                })
                .collect();
            category(key, label, format, lower, candidates)
        })
        .collect()
}

// --- Coach ----------------------------------------------------------------------

fn coach_records(seasons: &[RecordSeasonData]) -> Vec<RecordCategory> {
    // Winning streaks, across seasons, in the order the games were played.
    let all: Vec<(&RecordSeasonData, &RecordGameData)> = seasons
        .iter()
        .flat_map(|s| s.games.iter().map(move |g| (s, g)))
        .collect();
    let mut streaks = Vec::new();
    let mut start: Option<usize> = None;
    for i in 0..=all.len() {
        let won = all
            .get(i)
            .is_some_and(|(_, g)| g.game.outcome == Some(Outcome::Win));
        match (won, start) {
            (true, None) => start = Some(i),
            (false, Some(first)) => {
                let (first_season, first_game) = all[first];
                let (last_season, last_game) = all[i - 1];
                let length = i - first;
                let mut e = entry(first_season.year, &last_season.school);
                e.last_year = (last_season.year != first_season.year).then_some(last_season.year);
                let ongoing = i == all.len();
                e.note = Some(format!(
                    "{} {} to {} {}{}",
                    first_season.year,
                    first_game.week_label,
                    last_season.year,
                    last_game.week_label,
                    if ongoing { " (still going)" } else { "" }
                ));
                streaks.push(Candidate {
                    value: length as f64,
                    order: (first_season.year, first_game.week, 0),
                    entry: e,
                });
                start = None;
            }
            _ => {}
        }
    }

    let ranked_wins = all
        .iter()
        .filter(|(_, g)| g.game.outcome == Some(Outcome::Win))
        .filter_map(|(s, g)| {
            let rank = g.game.opponent_rank?;
            let mut e = entry(s.year, &s.school);
            e.game = Some(g.record_game());
            Some(Candidate {
                value: rank as f64,
                order: (s.year, g.week, 0),
                entry: e,
            })
        })
        .collect();

    let ranked_in_season = seasons
        .iter()
        .filter_map(|s| {
            let wins = s
                .games
                .iter()
                .filter(|g| g.game.outcome == Some(Outcome::Win) && g.game.opponent_rank.is_some())
                .count();
            (wins > 0).then(|| Candidate {
                value: wins as f64,
                order: (s.year, 0, 0),
                entry: entry(s.year, &s.school),
            })
        })
        .collect();

    vec![
        category(
            "winStreak",
            "Longest winning streak",
            RecordFormat::Count,
            false,
            streaks,
        ),
        category(
            "highestRankedWin",
            "Highest-ranked opponent beaten",
            RecordFormat::Rank,
            true,
            ranked_wins,
        ),
        category(
            "rankedWinsInSeason",
            "Most wins over ranked teams in a season",
            RecordFormat::Count,
            false,
            ranked_in_season,
        ),
    ]
}

// --- Players --------------------------------------------------------------------

fn player_game_records(
    seasons: &[RecordSeasonData],
    players: &BTreeMap<i64, RecordPlayer>,
) -> Vec<RecordCategory> {
    PLAYER_STATS
        .iter()
        .filter(|info| !info.season_only)
        .map(|info| {
            let mut candidates = Vec::new();
            for s in seasons {
                for g in &s.games {
                    for id in g.player_ids() {
                        let (Some(value), Some(player)) =
                            (g.player_value(id, info.stat), players.get(&id))
                        else {
                            continue;
                        };
                        if value <= 0 {
                            continue;
                        }
                        let mut e = entry(s.year, &s.school);
                        e.player = Some(player.clone());
                        e.game = Some(g.record_game());
                        candidates.push(Candidate {
                            value: value as f64,
                            order: (s.year, g.week, id),
                            entry: e,
                        });
                    }
                }
            }
            category(info.key, info.label, info.format, false, candidates)
        })
        .collect()
}

/// A player's value for one season: saved season totals, else the sum of their
/// game lines that have it (with a note). `None` when neither has it.
fn player_season_value(
    season: &RecordSeasonData,
    player_id: i64,
    stat: PlayerStat,
) -> Option<(f64, Option<String>)> {
    let saved = season
        .player_totals
        .iter()
        .find(|t| t.player_id == player_id)
        .and_then(|t| t.values.get(&stat).copied());
    if let Some(v) = saved {
        return Some((v, None));
    }
    let lines: Vec<i64> = season
        .games
        .iter()
        .filter_map(|g| g.player_value(player_id, stat))
        .collect();
    if lines.is_empty() {
        return None;
    }
    let note = if lines.len() == 1 {
        "From 1 game line".to_string()
    } else {
        format!("From {} game lines", lines.len())
    };
    Some((lines.iter().sum::<i64>() as f64, Some(note)))
}

/// Every player with anything recorded in a season.
fn season_player_ids(season: &RecordSeasonData) -> Vec<i64> {
    let mut ids: Vec<i64> = season
        .player_totals
        .iter()
        .map(|t| t.player_id)
        .chain(season.games.iter().flat_map(|g| g.player_ids()))
        .collect();
    ids.sort_unstable();
    ids.dedup();
    ids
}

fn player_season_records(
    seasons: &[RecordSeasonData],
    players: &BTreeMap<i64, RecordPlayer>,
) -> Vec<RecordCategory> {
    PLAYER_STATS
        .iter()
        .map(|info| {
            let mut candidates = Vec::new();
            for s in seasons {
                for id in season_player_ids(s) {
                    let Some(player) = players.get(&id) else {
                        continue;
                    };
                    let Some((value, note)) = player_season_value(s, id, info.stat) else {
                        continue;
                    };
                    if value <= 0.0 {
                        continue;
                    }
                    let mut e = entry(s.year, &s.school);
                    e.player = Some(player.clone());
                    e.note = note;
                    candidates.push(Candidate {
                        value,
                        order: (s.year, 0, id),
                        entry: e,
                    });
                }
            }
            category(info.key, info.label, info.format, false, candidates)
        })
        .collect()
}

fn player_career_records(
    seasons: &[RecordSeasonData],
    players: &BTreeMap<i64, RecordPlayer>,
) -> Vec<RecordCategory> {
    PLAYER_STATS
        .iter()
        .map(|info| {
            // Player → (total, first year, last year, last school, seasons, any season from game lines).
            let mut careers: BTreeMap<i64, (f64, i64, i64, &Team, usize, bool)> = BTreeMap::new();
            for s in seasons {
                for id in season_player_ids(s) {
                    let Some((value, note)) = player_season_value(s, id, info.stat) else {
                        continue;
                    };
                    let c = careers
                        .entry(id)
                        .or_insert((0.0, s.year, s.year, &s.school, 0, false));
                    c.0 += value;
                    c.2 = s.year;
                    c.3 = &s.school;
                    c.4 += 1;
                    c.5 |= note.is_some();
                }
            }
            let candidates = careers
                .into_iter()
                .filter_map(|(id, (total, first, last, school, count, from_lines))| {
                    let player = players.get(&id)?;
                    if total <= 0.0 {
                        return None;
                    }
                    let mut e = entry(first, school);
                    e.last_year = (last != first).then_some(last);
                    e.player = Some(player.clone());
                    let seasons = if count == 1 {
                        "1 season".to_string()
                    } else {
                        format!("{count} seasons")
                    };
                    e.note = Some(if from_lines {
                        format!("{seasons}, partly from game lines")
                    } else {
                        seasons
                    });
                    Some(Candidate {
                        value: total,
                        order: (first, 0, id),
                        entry: e,
                    })
                })
                .collect();
            category(info.key, info.label, info.format, false, candidates)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn school() -> Team {
        Team {
            id: 1,
            dynasty_id: 1,
            school_name: "Maryland".into(),
            nickname: None,
            abbreviation: None,
            conference: None,
            fcs: false,
            replaced_school: None,
        }
    }

    fn candidates(values: &[(f64, i64)]) -> Vec<Candidate> {
        values
            .iter()
            .map(|&(value, year)| Candidate {
                value,
                order: (year, 0, 0),
                entry: entry(year, &school()),
            })
            .collect()
    }

    #[test]
    fn ties_share_a_rank_and_the_earlier_holder_comes_first() {
        let c = category(
            "points",
            "Most points",
            RecordFormat::Count,
            false,
            candidates(&[(30.0, 2027), (42.0, 2028), (42.0, 2026), (10.0, 2026)]),
        );
        let ranks: Vec<(i64, f64, i64)> = c
            .entries
            .iter()
            .map(|e| (e.rank, e.value, e.year))
            .collect();
        assert_eq!(
            ranks,
            [
                (1, 42.0, 2026),
                (1, 42.0, 2028),
                (3, 30.0, 2027),
                (4, 10.0, 2026)
            ]
        );
    }

    #[test]
    fn lists_stop_at_five_unless_tied_for_fifth() {
        let values: Vec<(f64, i64)> = [9.0, 8.0, 7.0, 6.0, 5.0, 5.0, 4.0]
            .iter()
            .enumerate()
            .map(|(i, v)| (*v, 2026 + i as i64))
            .collect();
        let c = category("x", "X", RecordFormat::Count, false, candidates(&values));
        let ranks: Vec<i64> = c.entries.iter().map(|e| e.rank).collect();
        assert_eq!(ranks, [1, 2, 3, 4, 5, 5]);

        let lower = category(
            "x",
            "X",
            RecordFormat::Rank,
            true,
            candidates(&[(9.0, 2026), (3.0, 2027)]),
        );
        assert_eq!(lower.entries[0].value, 3.0);
    }
}
