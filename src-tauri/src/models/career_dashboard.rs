//! The coaching career dashboard: the coach's record split every way the
//! career is usually told (by role, by school, by season, in the postseason,
//! and against ranked teams), plus conference and national titles.
//!
//! Everything here is worked out from the dynasty overview (the schedules the
//! coach's jobs cover) and the playoff bracket, so it can never disagree with
//! the games. Only games the coach coached count: games after a firing do not.
//!
//! A national title is the playoff final won: the bracket's recorded winner
//! when the bracket has one, otherwise a won playoff game in the last bowl
//! week (the "Nat'l Champ" game a schedule import brings in). Each season
//! counts at most once, so a final in both places is not counted twice.

use std::collections::HashMap;

use serde::Serialize;

use super::calendar::LAST_WEEK;
use super::career::{CareerJob, DynastyOverview, Record};
use super::dynasty::{Coach, Team};
use super::enums::{CoachRole, GamePhase, RankMoment};
use super::poll::TeamSeasonRank;
use super::schedule::{Location, Outcome, ScheduleGame};

/// The coach's record split by kind of game.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CareerSplits {
    pub overall: Record,
    /// Games against teams in the coach's team's conference, as the schedule counts them.
    pub conference: Record,
    pub regular_season: Record,
    pub conference_championship: Record,
    pub bowl: Record,
    pub playoff: Record,
    /// Against teams ranked in the Top 25 at kickoff.
    pub vs_ranked: Record,
    /// Against teams ranked 1 to 10 at kickoff.
    pub vs_top_10: Record,
    pub home: Record,
    pub away: Record,
    pub neutral: Record,
    /// Some coached game has a rank recorded for either team. Without one, the
    /// ranked splits say nothing: an empty rank can mean "unranked" or "not entered".
    pub ranks_recorded: bool,
}

impl CareerSplits {
    fn add(&mut self, game: &ScheduleGame) {
        let Some(outcome) = game.outcome else { return };
        let won = outcome == Outcome::Win;
        self.overall.add(won);
        if game.team_rank.is_some() || game.opponent_rank.is_some() {
            self.ranks_recorded = true;
        }
        if game.conference_game {
            self.conference.add(won);
        }
        match game.phase {
            GamePhase::RegularSeason => self.regular_season.add(won),
            GamePhase::ConferenceChampionship => self.conference_championship.add(won),
            GamePhase::Bowl => self.bowl.add(won),
            GamePhase::Playoff => self.playoff.add(won),
        }
        if let Some(rank) = game.opponent_rank {
            self.vs_ranked.add(won);
            if rank <= 10 {
                self.vs_top_10.add(won);
            }
        }
        match game.location {
            Location::Home => self.home.add(won),
            Location::Away => self.away.add(won),
            Location::Neutral => self.neutral.add(won),
        }
    }
}

impl Record {
    pub fn add(&mut self, won: bool) {
        if won {
            self.wins += 1;
        } else {
            self.losses += 1;
        }
    }
}

/// The coach's record in one role, at every school.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoleRecord {
    pub role: CoachRole,
    pub seasons: i64,
    pub record: Record,
    pub conference_titles: i64,
    pub national_titles: i64,
}

/// The coach's record at one school, in every role held there.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SchoolRecord {
    pub team: Team,
    /// In the order they were held.
    pub roles: Vec<CoachRole>,
    pub first_year: i64,
    /// Empty while the coach still works there.
    pub last_year: Option<i64>,
    pub seasons: i64,
    pub record: Record,
    pub conference_titles: i64,
    pub national_titles: i64,
}

/// One season of the career.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachingSeason {
    pub season_id: i64,
    pub year: i64,
    pub team: Team,
    pub role: CoachRole,
    pub record: Record,
    pub conference_record: Record,
    /// The team's final rank in the first poll that has one recorded (AP, then
    /// Coaches, then CFP). A rank of `None` means it finished unranked. Only
    /// kept when the coach was still there at the end of the season.
    pub final_rank: Option<TeamSeasonRank>,
    /// Won the conference championship game.
    pub conference_title: bool,
    /// Won the College Football Playoff final: the bracket's recorded winner, or,
    /// with no winner recorded there, a won playoff game in the last bowl week.
    pub national_title: bool,
    /// The job ended during this season (a firing or a resignation).
    pub left_during_season: bool,
}

/// A conference championship, bowl, or playoff game the coach coached.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PostseasonGame {
    pub game_id: i64,
    pub year: i64,
    pub team: Team,
    pub role: CoachRole,
    pub phase: GamePhase,
    /// The bowl's name, where recorded.
    pub name: Option<String>,
    pub opponent: Team,
    pub team_rank: Option<i64>,
    pub opponent_rank: Option<i64>,
    pub team_score: Option<i64>,
    pub opponent_score: Option<i64>,
    /// Empty until the game has been played.
    pub outcome: Option<Outcome>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CareerDashboard {
    pub coach: Coach,
    pub splits: CareerSplits,
    /// Head coach, then offensive and defensive coordinator; only roles held.
    pub by_role: Vec<RoleRecord>,
    /// In the order the coach first worked there.
    pub by_school: Vec<SchoolRecord>,
    /// Oldest first.
    pub seasons: Vec<CoachingSeason>,
    /// Oldest first.
    pub postseason: Vec<PostseasonGame>,
}

const ROLE_ORDER: [CoachRole; 3] = [
    CoachRole::HeadCoach,
    CoachRole::OffensiveCoordinator,
    CoachRole::DefensiveCoordinator,
];

/// Builds the dashboard. `champions` maps a season to the team recorded as the
/// winner of that season's playoff final.
pub fn career_dashboard(
    overview: DynastyOverview,
    champions: &HashMap<i64, i64>,
) -> CareerDashboard {
    let mut splits = CareerSplits::default();
    let mut seasons = Vec::new();
    let mut postseason = Vec::new();

    for group in &overview.jobs {
        let Some(job) = &group.job else { continue };
        for entry in &group.seasons {
            let schedule = &entry.schedule;
            let year = schedule.season.year;
            let mut record = Record::default();
            let mut conference_record = Record::default();
            let mut conference_title = false;
            let mut won_final = false;
            for (week, game) in schedule
                .weeks
                .iter()
                .filter_map(|w| w.game.as_ref().map(|g| (w.week, g)))
            {
                if !game.coached {
                    continue;
                }
                splits.add(game);
                if let Some(outcome) = game.outcome {
                    let won = outcome == Outcome::Win;
                    record.add(won);
                    if game.conference_game {
                        conference_record.add(won);
                    }
                    if won && game.phase == GamePhase::ConferenceChampionship {
                        conference_title = true;
                    }
                    if won && game.phase == GamePhase::Playoff && week == LAST_WEEK {
                        won_final = true;
                    }
                }
                if game.phase != GamePhase::RegularSeason {
                    postseason.push(PostseasonGame {
                        game_id: game.id,
                        year,
                        team: job.team.clone(),
                        role: job.stint.role,
                        phase: game.phase,
                        name: game.name.clone(),
                        opponent: game.opponent.clone(),
                        team_rank: game.team_rank,
                        opponent_rank: game.opponent_rank,
                        team_score: game.team_score,
                        opponent_score: game.opponent_score,
                        outcome: game.outcome,
                    });
                }
            }
            let stayed = stayed_through(job, year);
            // The bracket, when its final has a winner, settles the title.
            let champion = match champions.get(&schedule.season.id) {
                Some(&winner) => winner == job.team.id,
                None => won_final,
            };
            seasons.push(CoachingSeason {
                season_id: schedule.season.id,
                year,
                team: job.team.clone(),
                role: job.stint.role,
                record,
                conference_record,
                final_rank: if stayed {
                    entry
                        .ranks
                        .iter()
                        .find(|r| r.moment == RankMoment::Final)
                        .copied()
                } else {
                    None
                },
                conference_title,
                national_title: stayed && champion,
                left_during_season: !stayed,
            });
        }
    }

    let jobs: Vec<&CareerJob> = overview
        .jobs
        .iter()
        .filter_map(|g| g.job.as_ref())
        .collect();

    let mut by_role = Vec::new();
    for role in ROLE_ORDER {
        if !jobs.iter().any(|j| j.stint.role == role) {
            continue;
        }
        let held: Vec<&CoachingSeason> = seasons.iter().filter(|s| s.role == role).collect();
        by_role.push(RoleRecord {
            role,
            seasons: held.len() as i64,
            record: sum(held.iter().map(|s| s.record)),
            conference_titles: held.iter().filter(|s| s.conference_title).count() as i64,
            national_titles: held.iter().filter(|s| s.national_title).count() as i64,
        });
    }

    let mut by_school: Vec<SchoolRecord> = Vec::new();
    for job in &jobs {
        let end = if job.stint.is_current() {
            None
        } else {
            job.stint.end_year
        };
        match by_school.iter_mut().find(|s| s.team.id == job.team.id) {
            Some(school) => {
                if !school.roles.contains(&job.stint.role) {
                    school.roles.push(job.stint.role);
                }
                school.first_year = school.first_year.min(job.stint.start_year);
                school.last_year = school.last_year.zip(end).map(|(a, b)| a.max(b));
            }
            None => by_school.push(SchoolRecord {
                team: job.team.clone(),
                roles: vec![job.stint.role],
                first_year: job.stint.start_year,
                last_year: end,
                seasons: 0,
                record: Record::default(),
                conference_titles: 0,
                national_titles: 0,
            }),
        }
    }
    for season in &seasons {
        if let Some(school) = by_school.iter_mut().find(|s| s.team.id == season.team.id) {
            school.seasons += 1;
            school.record = sum([school.record, season.record]);
            school.conference_titles += i64::from(season.conference_title);
            school.national_titles += i64::from(season.national_title);
        }
    }

    CareerDashboard {
        coach: overview.coach,
        splits,
        by_role,
        by_school,
        seasons,
        postseason,
    }
}

fn sum(records: impl IntoIterator<Item = Record>) -> Record {
    records.into_iter().fold(Record::default(), |a, b| Record {
        wins: a.wins + b.wins,
        losses: a.losses + b.losses,
    })
}

/// The coach still held the job at the end of the season: the job is current,
/// ends in a later season, or ended after the last bowl week (a new job or a
/// promotion). A firing or resignation during the season does not.
fn stayed_through(job: &CareerJob, year: i64) -> bool {
    match (job.stint.end_year, job.stint.end_week) {
        (None, _) => true,
        (Some(end_year), _) if end_year > year => true,
        (Some(end_year), Some(end_week)) => end_year == year && end_week >= LAST_WEEK,
        (Some(_), None) => true,
    }
}
