//! Opponent pages: the coach's series against each team they have played,
//! and the built-in rivalries of the schools they coached.
//!
//! Everything here is worked out from the dynasty overview, so it counts games
//! exactly as the schedule and the career do: a series record counts only the
//! games the coach coached (not games after a firing), and only played games.
//! A series spans every school the coach led; a rivalry is one school's series
//! against its rival, so the Iron Bowl only counts games coached at Alabama or
//! Auburn.

use serde::Serialize;

use super::career::{DynastyOverview, Record};
use super::dynasty::Team;
use super::enums::{CoachRole, GamePhase};
use super::schedule::{Location, Outcome, ScheduleGame};
use super::scouting::{ScoutedPlayer, TeamRatings};

/// A rivalry the game plays up, between two schools (by school name).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rivalry {
    pub name: &'static str,
    pub schools: [&'static str; 2],
}

const fn r(name: &'static str, a: &'static str, b: &'static str) -> Rivalry {
    Rivalry {
        name,
        schools: [a, b],
    }
}

/// Well-known FBS rivalries and trophy games, by the schools' names in `fbs.rs`.
/// A pair is listed once; a school can have several rivals.
pub const RIVALRIES: &[Rivalry] = &[
    // SEC
    r("Iron Bowl", "Alabama", "Auburn"),
    r("Third Saturday in October", "Alabama", "Tennessee"),
    r("Egg Bowl", "Ole Miss", "Mississippi State"),
    r("Florida–Georgia Game", "Florida", "Georgia"),
    r("Deep South's Oldest Rivalry", "Auburn", "Georgia"),
    r("Magnolia Bowl", "LSU", "Ole Miss"),
    r("Golden Boot", "Arkansas", "LSU"),
    r("Battle Line Rivalry", "Arkansas", "Missouri"),
    r("Southwest Classic", "Arkansas", "Texas A&M"),
    r("Red River Rivalry", "Oklahoma", "Texas"),
    r("Lone Star Showdown", "Texas", "Texas A&M"),
    // Across conferences
    r("Clean, Old-Fashioned Hate", "Georgia", "Georgia Tech"),
    r("Palmetto Bowl", "Clemson", "South Carolina"),
    r("Sunshine Showdown", "Florida", "Florida State"),
    r("Governor's Cup", "Kentucky", "Louisville"),
    r("Bedlam", "Oklahoma", "Oklahoma State"),
    r("Border War", "Kansas", "Missouri"),
    r("Chancellor's Spurs", "Texas", "Texas Tech"),
    r("Backyard Brawl", "Pittsburgh", "West Virginia"),
    r("Holy War", "BYU", "Utah"),
    r("Rumble in the Rockies", "Colorado", "Utah"),
    r("Rocky Mountain Showdown", "Colorado", "Colorado State"),
    r("Cy-Hawk Trophy", "Iowa", "Iowa State"),
    r("Victory Bell", "Cincinnati", "Miami (OH)"),
    r("War on I-4", "UCF", "South Florida"),
    // Big Ten
    r("The Game", "Michigan", "Ohio State"),
    r("Paul Bunyan Trophy", "Michigan", "Michigan State"),
    r("Little Brown Jug", "Michigan", "Minnesota"),
    r("Paul Bunyan's Axe", "Minnesota", "Wisconsin"),
    r("Floyd of Rosedale", "Iowa", "Minnesota"),
    r("Heartland Trophy", "Iowa", "Wisconsin"),
    r("Heroes Trophy", "Iowa", "Nebraska"),
    r("Freedom Trophy", "Nebraska", "Wisconsin"),
    r("$5 Bits of Broken Chair", "Minnesota", "Nebraska"),
    r("Old Oaken Bucket", "Indiana", "Purdue"),
    r("Purdue Cannon", "Illinois", "Purdue"),
    r("Land of Lincoln Trophy", "Illinois", "Northwestern"),
    r("Land Grant Trophy", "Michigan State", "Penn State"),
    r("Victory Bell", "UCLA", "USC"),
    r("Apple Cup", "Washington", "Washington State"),
    r("Oregon–Oregon State", "Oregon", "Oregon State"),
    // Notre Dame
    r("Jeweled Shillelagh", "Notre Dame", "USC"),
    r("Megaphone Trophy", "Michigan State", "Notre Dame"),
    r("Shillelagh Trophy", "Notre Dame", "Purdue"),
    r("Legends Trophy", "Notre Dame", "Stanford"),
    r("Holy War", "Boston College", "Notre Dame"),
    // ACC and Big 12
    r("Big Game", "California", "Stanford"),
    r("Commonwealth Clash", "Virginia", "Virginia Tech"),
    r("South's Oldest Rivalry", "North Carolina", "Virginia"),
    r("Tobacco Road", "Duke", "North Carolina"),
    r("Iron Skillet", "SMU", "TCU"),
    r("Territorial Cup", "Arizona", "Arizona State"),
    r("Sunflower Showdown", "Kansas", "Kansas State"),
    r("Farmageddon", "Iowa State", "Kansas State"),
    r("Bayou Bucket", "Houston", "Rice"),
    // Service academies
    r("Army–Navy Game", "Army", "Navy"),
    r("Commander-in-Chief's Trophy", "Air Force", "Army"),
    r("Commander-in-Chief's Trophy", "Air Force", "Navy"),
    // Group of Five
    r("Fremont Cannon", "Nevada", "UNLV"),
    r("Bronze Boot", "Colorado State", "Wyoming"),
    r("Battle for the Milk Can", "Boise State", "Fresno State"),
    r("Old Oil Can", "Fresno State", "San Diego State"),
    r("Valley Trophy", "Fresno State", "San Jose State"),
    r("Rio Grande Rivalry", "New Mexico", "New Mexico State"),
    r("Battle of I-10", "New Mexico State", "UTEP"),
    r("Crab Bowl Classic", "Maryland", "Navy"),
    r("Battle for the Bell", "Marshall", "Ohio"),
    r("Battle of I-75", "Bowling Green", "Toledo"),
    r("Wagon Wheel", "Akron", "Kent State"),
    r("Bronze Stalk", "Ball State", "Northern Illinois"),
    r("100 Miles of Hate", "Middle Tennessee", "Western Kentucky"),
    r("Battle for the Belt", "South Alabama", "Troy"),
    r("Deeper Than Hate", "Appalachian State", "Georgia Southern"),
];

/// The rivalry between two schools, if the list has one. Order doesn't matter;
/// names are compared without regard to case.
pub fn rivalry_between(a: &str, b: &str) -> Option<&'static Rivalry> {
    let (a, b) = (a.trim(), b.trim());
    RIVALRIES.iter().find(|r| {
        let [x, y] = r.schools;
        (x.eq_ignore_ascii_case(a) && y.eq_ignore_ascii_case(b))
            || (x.eq_ignore_ascii_case(b) && y.eq_ignore_ascii_case(a))
    })
}

/// A school's rivals: each rivalry's name and the other school, in list order.
pub fn rivals_of(school: &str) -> Vec<(&'static str, &'static str)> {
    let school = school.trim();
    RIVALRIES
        .iter()
        .filter_map(|r| {
            let [x, y] = r.schools;
            if x.eq_ignore_ascii_case(school) {
                Some((r.name, y))
            } else if y.eq_ignore_ascii_case(school) {
                Some((r.name, x))
            } else {
                None
            }
        })
        .collect()
}

/// One game against an opponent, from the coach's side.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Meeting {
    pub game_id: i64,
    pub season_id: i64,
    pub year: i64,
    pub week: i64,
    pub week_label: String,
    /// The coach's team in that game.
    pub team: Team,
    pub role: Option<CoachRole>,
    pub location: Location,
    pub phase: GamePhase,
    /// The bowl's name, where recorded.
    pub name: Option<String>,
    pub team_rank: Option<i64>,
    pub opponent_rank: Option<i64>,
    pub team_score: Option<i64>,
    pub opponent_score: Option<i64>,
    /// Empty until the game has been played.
    pub outcome: Option<Outcome>,
    /// False for games after the coach was fired: shown, never counted.
    pub coached: bool,
    pub has_stats: bool,
}

impl Meeting {
    /// Played and coached: counts toward records and streaks.
    fn counts(&self) -> bool {
        self.coached && self.outcome.is_some()
    }

    /// Points ahead (or behind, below zero), when both scores are in.
    fn margin(&self) -> Option<i64> {
        Some(self.team_score? - self.opponent_score?)
    }
}

/// The current run of wins or losses, most recent game backward.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Streak {
    pub outcome: Outcome,
    pub games: i64,
}

/// The coach's record against one team (or one school's record against its
/// rival), worked out from a list of meetings in date order.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Series {
    pub record: Record,
    /// Points scored and allowed in counted games with both scores.
    pub points_for: i64,
    pub points_against: i64,
    /// The run the series is on now.
    pub streak: Option<Streak>,
    /// The most games won in a row.
    pub longest_win_streak: i64,
    pub first_meeting: Option<Meeting>,
    /// The latest counted game.
    pub last_meeting: Option<Meeting>,
    /// The first game on the schedule not played yet.
    pub next_meeting: Option<Meeting>,
    /// The widest winning margin (the earliest on a tie).
    pub biggest_win: Option<Meeting>,
    /// The widest losing margin (the earliest on a tie).
    pub biggest_loss: Option<Meeting>,
}

impl Series {
    /// `meetings` must be oldest first.
    pub fn from_meetings(meetings: &[Meeting]) -> Self {
        let counted: Vec<&Meeting> = meetings.iter().filter(|m| m.counts()).collect();
        let mut record = Record::default();
        let (mut points_for, mut points_against) = (0, 0);
        let mut longest_win_streak = 0;
        let mut run = 0;
        let mut biggest_win: Option<&Meeting> = None;
        let mut biggest_loss: Option<&Meeting> = None;
        for m in &counted {
            let won = m.outcome == Some(Outcome::Win);
            record.add(won);
            run = if won { run + 1 } else { 0 };
            longest_win_streak = longest_win_streak.max(run);
            if let (Some(ours), Some(theirs)) = (m.team_score, m.opponent_score) {
                points_for += ours;
                points_against += theirs;
            }
            if let Some(margin) = m.margin() {
                let slot = if won {
                    &mut biggest_win
                } else {
                    &mut biggest_loss
                };
                if slot.is_none_or(|b| margin.abs() > b.margin().unwrap_or(0).abs()) {
                    *slot = Some(m);
                }
            }
        }
        let streak = counted
            .last()
            .and_then(|last| last.outcome)
            .map(|outcome| Streak {
                outcome,
                games: counted
                    .iter()
                    .rev()
                    .take_while(|m| m.outcome == Some(outcome))
                    .count() as i64,
            });
        Self {
            record,
            points_for,
            points_against,
            streak,
            longest_win_streak,
            first_meeting: counted.first().map(|m| (*m).clone()),
            last_meeting: counted.last().map(|m| (*m).clone()),
            next_meeting: meetings
                .iter()
                .find(|m| m.outcome.is_none() && m.coached)
                .cloned(),
            biggest_win: biggest_win.cloned(),
            biggest_loss: biggest_loss.cloned(),
        }
    }

    pub fn games(&self) -> i64 {
        self.record.wins + self.record.losses
    }
}

/// A row of the opponents list.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpponentSummary {
    pub opponent: Team,
    pub series: Series,
    /// Every game on the schedule against them, played or not.
    pub meetings: i64,
    /// The rivalry names that tie this opponent to a school the coach led.
    pub rivalries: Vec<String>,
}

/// One school's series against its rival.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RivalrySeries {
    pub name: String,
    /// The coach's school.
    pub team: Team,
    /// Its rival. `None` when the dynasty has no team by that name.
    pub opponent: Option<Team>,
    /// The rival's school name, as the rivalry list has it.
    pub opponent_name: String,
    /// The coach leads (or last led) this school.
    pub current: bool,
    pub series: Series,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Opponents {
    /// The current school's rivalries first, then past schools', in list order.
    pub rivalries: Vec<RivalrySeries>,
    /// Most games played first, then by name.
    pub opponents: Vec<OpponentSummary>,
}

/// The latest scouted roster of the opponent, for the report.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpponentScouting {
    pub season_id: i64,
    pub year: i64,
    pub ratings: TeamRatings,
    /// The best players by overall, at most `SCOUTED_PLAYERS_SHOWN`.
    pub players: Vec<ScoutedPlayer>,
    /// Every player on the saved list.
    pub roster_size: i64,
}

/// Box score averages from the games against the opponent that have them.
#[derive(Debug, Clone, Copy, PartialEq, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpponentAverages {
    /// Counted games with total offense recorded for both teams.
    pub games: i64,
    pub yards_for: Option<f64>,
    pub yards_against: Option<f64>,
    /// Counted games with turnovers recorded for both teams.
    pub turnover_games: i64,
    /// Takeaways minus giveaways, per game.
    pub turnover_margin: Option<f64>,
}

/// Totals from one game's box score, from the coach's side.
#[derive(Debug, Clone, Copy, Default)]
pub struct BoxScoreTotals {
    pub yards_for: Option<i64>,
    pub yards_against: Option<i64>,
    pub turnovers: Option<i64>,
    pub takeaways: Option<i64>,
}

impl OpponentAverages {
    pub fn from_box_scores(totals: &[BoxScoreTotals]) -> Self {
        let yards: Vec<(i64, i64)> = totals
            .iter()
            .filter_map(|t| Some((t.yards_for?, t.yards_against?)))
            .collect();
        let turnovers: Vec<i64> = totals
            .iter()
            .filter_map(|t| Some(t.takeaways? - t.turnovers?))
            .collect();
        let mean = |sum: i64, n: usize| (n > 0).then_some(sum as f64 / n as f64);
        Self {
            games: yards.len() as i64,
            yards_for: mean(yards.iter().map(|y| y.0).sum(), yards.len()),
            yards_against: mean(yards.iter().map(|y| y.1).sum(), yards.len()),
            turnover_games: turnovers.len() as i64,
            turnover_margin: mean(turnovers.iter().sum(), turnovers.len()),
        }
    }
}

pub const SCOUTED_PLAYERS_SHOWN: usize = 10;

/// One opponent's report.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpponentReport {
    pub opponent: Team,
    pub series: Series,
    /// Oldest first, played or not, coached or not.
    pub meetings: Vec<Meeting>,
    /// The series split by the coach's school, in the order first played.
    pub by_school: Vec<SchoolSeries>,
    pub rivalries: Vec<RivalrySeries>,
    pub averages: OpponentAverages,
    /// The latest season with the opponent's roster or ratings saved.
    pub scouting: Option<OpponentScouting>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SchoolSeries {
    pub team: Team,
    pub record: Record,
}

/// Every game the coach's teams have on the schedule, grouped by opponent, each
/// group oldest first. Groups come in the order the opponents were first met.
pub fn meetings_by_opponent(overview: &DynastyOverview) -> Vec<(Team, Vec<Meeting>)> {
    let mut groups: Vec<(Team, Vec<Meeting>)> = Vec::new();
    for job in &overview.jobs {
        let role = job.job.as_ref().map(|j| j.stint.role);
        for entry in &job.seasons {
            let schedule = &entry.schedule;
            let Some(team) = &schedule.team else { continue };
            for week in &schedule.weeks {
                let Some(game) = &week.game else { continue };
                let meeting = meeting(
                    schedule.season.id,
                    schedule.season.year,
                    week,
                    team,
                    role,
                    game,
                );
                match groups.iter_mut().find(|(t, _)| t.id == game.opponent.id) {
                    Some((_, list)) => list.push(meeting),
                    None => groups.push((game.opponent.clone(), vec![meeting])),
                }
            }
        }
    }
    groups
}

fn meeting(
    season_id: i64,
    year: i64,
    week: &super::schedule::ScheduleWeek,
    team: &Team,
    role: Option<CoachRole>,
    game: &ScheduleGame,
) -> Meeting {
    Meeting {
        game_id: game.id,
        season_id,
        year,
        week: week.week,
        week_label: week.label.clone(),
        team: team.clone(),
        role,
        location: game.location,
        phase: game.phase,
        name: game.name.clone(),
        team_rank: game.team_rank,
        opponent_rank: game.opponent_rank,
        team_score: game.team_score,
        opponent_score: game.opponent_score,
        outcome: game.outcome,
        coached: game.coached,
        has_stats: game.has_stats,
    }
}

/// The schools the coach led, oldest job first, with whether it is the latest.
fn coached_schools(overview: &DynastyOverview) -> Vec<(Team, bool)> {
    let mut schools: Vec<Team> = Vec::new();
    for job in overview.jobs.iter().filter_map(|j| j.job.as_ref()) {
        if !schools.iter().any(|t| t.id == job.team.id) {
            schools.push(job.team.clone());
        }
    }
    let latest = overview
        .jobs
        .iter()
        .rev()
        .find_map(|j| j.job.as_ref())
        .map(|j| j.team.id);
    schools
        .into_iter()
        .map(|t| {
            let current = Some(t.id) == latest;
            (t, current)
        })
        .collect()
}

/// The rivalries of every school the coach led. `teams` are the dynasty's
/// teams, to find each rival. A past school's rivalry is listed only once a
/// game in it has been scheduled; the latest school's are always listed.
pub fn rivalries(
    overview: &DynastyOverview,
    groups: &[(Team, Vec<Meeting>)],
    teams: &[Team],
) -> Vec<RivalrySeries> {
    let mut schools = coached_schools(overview);
    // The current school first, the rest in the order they were coached.
    schools.sort_by_key(|(_, current)| !*current);
    let mut list = Vec::new();
    for (school, current) in schools {
        for (name, rival_name) in rivals_of(&school.school_name) {
            let opponent = teams
                .iter()
                .find(|t| t.school_name.eq_ignore_ascii_case(rival_name))
                .cloned();
            let meetings: Vec<Meeting> = opponent
                .as_ref()
                .and_then(|o| groups.iter().find(|(t, _)| t.id == o.id))
                .map(|(_, list)| {
                    list.iter()
                        .filter(|m| m.team.id == school.id)
                        .cloned()
                        .collect()
                })
                .unwrap_or_default();
            if !current && meetings.is_empty() {
                continue;
            }
            list.push(RivalrySeries {
                name: name.to_string(),
                team: school.clone(),
                opponent,
                opponent_name: rival_name.to_string(),
                current,
                series: Series::from_meetings(&meetings),
            });
        }
    }
    list
}

/// The opponents list and the rivalries. `teams` are the dynasty's teams.
pub fn opponents(overview: &DynastyOverview, teams: &[Team]) -> Opponents {
    let groups = meetings_by_opponent(overview);
    let rivalries = rivalries(overview, &groups, teams);
    let mut opponents: Vec<OpponentSummary> = groups
        .iter()
        .map(|(opponent, meetings)| OpponentSummary {
            opponent: opponent.clone(),
            series: Series::from_meetings(meetings),
            meetings: meetings.len() as i64,
            rivalries: rivalry_names(&rivalries, opponent.id),
        })
        .collect();
    opponents.sort_by(|a, b| {
        b.series
            .games()
            .cmp(&a.series.games())
            .then(b.meetings.cmp(&a.meetings))
            .then_with(|| {
                a.opponent
                    .school_name
                    .to_lowercase()
                    .cmp(&b.opponent.school_name.to_lowercase())
            })
    });
    Opponents {
        rivalries,
        opponents,
    }
}

fn rivalry_names(rivalries: &[RivalrySeries], opponent_id: i64) -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    for r in rivalries {
        if r.opponent.as_ref().is_some_and(|o| o.id == opponent_id) && !names.contains(&r.name) {
            names.push(r.name.clone());
        }
    }
    names
}

/// The series against one opponent split by the coach's school, in the order first played.
pub fn by_school(meetings: &[Meeting]) -> Vec<SchoolSeries> {
    let mut list: Vec<SchoolSeries> = Vec::new();
    for m in meetings {
        let index = match list.iter().position(|s| s.team.id == m.team.id) {
            Some(i) => i,
            None => {
                list.push(SchoolSeries {
                    team: m.team.clone(),
                    record: Record::default(),
                });
                list.len() - 1
            }
        };
        if m.counts() {
            list[index].record.add(m.outcome == Some(Outcome::Win));
        }
    }
    list
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::fbs::FBS_TEAMS;

    fn team(id: i64, name: &str) -> Team {
        Team {
            id,
            dynasty_id: 1,
            school_name: name.into(),
            nickname: None,
            abbreviation: None,
            conference: None,
            fcs: false,
            replaced_school: None,
        }
    }

    fn game(year: i64, ours: Option<i64>, theirs: Option<i64>, coached: bool) -> Meeting {
        let outcome = match (ours, theirs) {
            (Some(a), Some(b)) => Some(if a > b { Outcome::Win } else { Outcome::Loss }),
            _ => None,
        };
        Meeting {
            game_id: year,
            season_id: year,
            year,
            week: 13,
            week_label: "Week 13".into(),
            team: team(1, "Alabama"),
            role: Some(CoachRole::HeadCoach),
            location: Location::Home,
            phase: GamePhase::RegularSeason,
            name: None,
            team_rank: None,
            opponent_rank: None,
            team_score: ours,
            opponent_score: theirs,
            outcome,
            coached,
            has_stats: false,
        }
    }

    #[test]
    fn every_rivalry_names_two_fbs_schools_once() {
        for r in RIVALRIES {
            for school in r.schools {
                assert!(
                    FBS_TEAMS.iter().any(|t| t.school_name == school),
                    "{school} in {} is not an FBS school",
                    r.name
                );
            }
            assert_ne!(r.schools[0], r.schools[1]);
            let pairs = RIVALRIES
                .iter()
                .filter(|o| rivalry_between(o.schools[0], o.schools[1]) == Some(r))
                .count();
            assert_eq!(pairs, 1, "{} is listed twice", r.name);
        }
    }

    #[test]
    fn rivalries_are_found_either_way_round() {
        assert_eq!(
            rivalry_between("auburn", "Alabama").unwrap().name,
            "Iron Bowl"
        );
        assert!(rivalry_between("Alabama", "Oregon").is_none());
        let rivals = rivals_of("Alabama");
        assert_eq!(
            rivals,
            [
                ("Iron Bowl", "Auburn"),
                ("Third Saturday in October", "Tennessee")
            ]
        );
    }

    #[test]
    fn a_series_counts_played_coached_games_in_order() {
        let meetings = vec![
            game(2026, Some(10), Some(24), true),
            game(2027, Some(31), Some(28), true),
            game(2028, Some(42), Some(3), true),
            game(2029, Some(0), Some(7), false), // after a firing
            game(2030, Some(27), Some(20), true),
            game(2031, None, None, true),
        ];
        let s = Series::from_meetings(&meetings);
        assert_eq!(s.record, Record { wins: 3, losses: 1 });
        assert_eq!((s.points_for, s.points_against), (110, 75));
        assert_eq!(
            s.streak,
            Some(Streak {
                outcome: Outcome::Win,
                games: 3
            })
        );
        assert_eq!(s.longest_win_streak, 3);
        assert_eq!(s.first_meeting.unwrap().year, 2026);
        assert_eq!(s.last_meeting.unwrap().year, 2030);
        assert_eq!(s.next_meeting.unwrap().year, 2031);
        assert_eq!(s.biggest_win.unwrap().year, 2028);
        assert_eq!(s.biggest_loss.unwrap().year, 2026);
    }

    #[test]
    fn an_empty_series_has_no_streak() {
        let s = Series::from_meetings(&[game(2026, None, None, true)]);
        assert_eq!(s.games(), 0);
        assert!(s.streak.is_none() && s.last_meeting.is_none());
        assert_eq!(s.next_meeting.unwrap().year, 2026);
    }

    #[test]
    fn a_losing_run_is_a_streak_too() {
        let s = Series::from_meetings(&[
            game(2026, Some(30), Some(3), true),
            game(2027, Some(3), Some(30), true),
            game(2028, Some(14), Some(17), true),
        ]);
        assert_eq!(
            s.streak,
            Some(Streak {
                outcome: Outcome::Loss,
                games: 2
            })
        );
        assert_eq!(s.longest_win_streak, 1);
        assert_eq!(s.biggest_loss.unwrap().year, 2027);
    }

    #[test]
    fn averages_use_only_games_with_both_values() {
        let a = OpponentAverages::from_box_scores(&[
            BoxScoreTotals {
                yards_for: Some(400),
                yards_against: Some(300),
                turnovers: Some(1),
                takeaways: Some(3),
            },
            BoxScoreTotals {
                yards_for: Some(200),
                yards_against: None,
                turnovers: Some(2),
                takeaways: Some(1),
            },
            BoxScoreTotals::default(),
        ]);
        assert_eq!(
            (a.games, a.yards_for, a.yards_against),
            (1, Some(400.0), Some(300.0))
        );
        assert_eq!((a.turnover_games, a.turnover_margin), (2, Some(0.5)));
        assert_eq!(OpponentAverages::from_box_scores(&[]).yards_for, None);
    }
}
