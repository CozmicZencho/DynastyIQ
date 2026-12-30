//! Dynasties, coaches, teams, seasons, and coaching stints.

use serde::{Deserialize, Serialize};

use super::enums::{CoachRole, StintEndReason};
use super::validate::*;
use crate::error::{AppError, AppResult};

pub const MIN_YEAR: i64 = 2000;
pub const MAX_YEAR: i64 = 2200;
/// Highest week number: regular season, championships, bowls, and the playoff.
pub const MAX_WEEK: i64 = 30;

// --- Dynasty -----------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Dynasty {
    pub id: i64,
    pub name: String,
    pub game_title: String,
    pub start_year: i64,
    pub created_at: String,
    pub updated_at: String,
}

/// Used both to create a dynasty and to change one.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DynastyInput {
    pub name: String,
    pub game_title: Option<String>,
    pub start_year: i64,
}

pub const DEFAULT_GAME_TITLE: &str = "College Football 26";

impl DynastyInput {
    pub fn validated(self) -> AppResult<Self> {
        in_range(
            "startYear",
            "the starting year",
            self.start_year,
            MIN_YEAR,
            MAX_YEAR,
        )?;
        Ok(Self {
            name: required_text("name", "a dynasty name", &self.name, 100)?,
            game_title: Some(
                optional_text("gameTitle", "a game title", self.game_title.as_deref(), 100)?
                    .unwrap_or_else(|| DEFAULT_GAME_TITLE.to_owned()),
            ),
            start_year: self.start_year,
        })
    }
}

// --- Coach -------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Coach {
    pub id: i64,
    pub dynasty_id: i64,
    pub first_name: String,
    pub last_name: String,
    pub archetype: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CoachInput {
    pub first_name: String,
    pub last_name: String,
    pub archetype: Option<String>,
    pub notes: Option<String>,
}

impl CoachInput {
    pub fn validated(self) -> AppResult<Self> {
        Ok(Self {
            first_name: required_text("firstName", "a first name", &self.first_name, 50)?,
            last_name: required_text("lastName", "a last name", &self.last_name, 50)?,
            archetype: optional_text("archetype", "an archetype", self.archetype.as_deref(), 50)?,
            notes: optional_text("notes", "notes", self.notes.as_deref(), 2000)?,
        })
    }
}

// --- Team --------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Team {
    pub id: i64,
    pub dynasty_id: i64,
    pub school_name: String,
    pub nickname: Option<String>,
    pub abbreviation: Option<String>,
    /// The conference the team plays in now. Each season keeps its own on `team_season`.
    pub conference: Option<String>,
    /// The generic FCS opponent, which stands for every FCS school.
    pub fcs: bool,
    /// For a custom team (the game's Team Builder), the school whose place it took.
    pub replaced_school: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamInput {
    pub school_name: String,
    pub nickname: Option<String>,
    pub abbreviation: Option<String>,
    /// One of the FBS conferences (see `fbs::CONFERENCES`), for conference realignment.
    #[serde(default)]
    pub conference: Option<String>,
}

impl TeamInput {
    pub fn validated(self) -> AppResult<Self> {
        Ok(Self {
            school_name: required_text("schoolName", "a school name", &self.school_name, 60)?,
            nickname: optional_text("nickname", "a nickname", self.nickname.as_deref(), 60)?,
            abbreviation: optional_text(
                "abbreviation",
                "an abbreviation",
                self.abbreviation.as_deref(),
                10,
            )?,
            conference: fbs_conference(self.conference.as_deref())?,
        })
    }
}

/// One of the FBS conferences (see `fbs::CONFERENCES`), named as the app names it.
/// Empty means no FBS conference.
pub fn fbs_conference(value: Option<&str>) -> AppResult<Option<String>> {
    match optional_text("conference", "a conference", value, 30)? {
        None => Ok(None),
        Some(c) => super::fbs::CONFERENCES
            .iter()
            .find(|k| k.eq_ignore_ascii_case(&c))
            .map(|k| Some(k.to_string()))
            .ok_or_else(|| {
                AppError::validation("conference", format!("{c} is not an FBS conference."))
            }),
    }
}

/// Whether two teams in these conferences play a conference game: both in the
/// same conference, which isn't Independent (independents have no conference games).
pub fn same_conference(a: Option<&str>, b: Option<&str>) -> bool {
    matches!((a, b), (Some(a), Some(b)) if a == b && a != super::fbs::INDEPENDENT)
}

// --- Conference realignment ----------------------------------------------------

/// One row of a team's conference history: the conference from `from_year` on,
/// until the team's next row. None is no FBS conference.
#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ConferenceChange {
    pub team_id: i64,
    pub from_year: i64,
    pub conference: Option<String>,
}

/// A team's conference in one season.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamConference {
    pub team_id: i64,
    pub conference: Option<String>,
    /// The team changed conference going into this season.
    pub moved: bool,
    /// The conference it was in the season before, when it moved.
    pub previous: Option<String>,
}

/// Moves a team to a conference from a season on.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConferenceMoveInput {
    pub from_year: i64,
    #[serde(default)]
    pub conference: Option<String>,
}

impl ConferenceMoveInput {
    pub fn validated(self) -> AppResult<Self> {
        in_range("fromYear", "the season", self.from_year, MIN_YEAR, MAX_YEAR)?;
        Ok(Self {
            conference: fbs_conference(self.conference.as_deref())?,
            ..self
        })
    }
}

/// Every team's conference history in a dynasty, to tell which conference a
/// team was in each season. Teams without history have always been in
/// `Team::conference`.
#[derive(Debug, Clone, Default)]
pub struct ConferenceHistory {
    by_team: std::collections::HashMap<i64, Vec<ConferenceChange>>,
}

impl ConferenceHistory {
    pub fn new(changes: Vec<ConferenceChange>) -> Self {
        let mut by_team: std::collections::HashMap<i64, Vec<ConferenceChange>> =
            std::collections::HashMap::new();
        for change in changes {
            by_team.entry(change.team_id).or_default().push(change);
        }
        for rows in by_team.values_mut() {
            rows.sort_by_key(|c| c.from_year);
        }
        Self { by_team }
    }

    /// The team's rows, oldest first.
    pub fn rows(&self, team_id: i64) -> &[ConferenceChange] {
        self.by_team.get(&team_id).map_or(&[], Vec::as_slice)
    }

    /// The team's conference in a season. Before its first row, the first row's.
    pub fn conference(&self, team: &Team, year: i64) -> Option<String> {
        let rows = self.rows(team.id);
        match rows
            .iter()
            .rev()
            .find(|c| c.from_year <= year)
            .or(rows.first())
        {
            Some(row) => row.conference.clone(),
            None => team.conference.clone(),
        }
    }

    /// The team's conference in a season, and whether it changed going into it.
    pub fn in_year(&self, team: &Team, year: i64) -> TeamConference {
        let conference = self.conference(team, year);
        let changed_here = self
            .rows(team.id)
            .iter()
            .skip(1)
            .any(|c| c.from_year == year);
        let previous = self.conference(team, year - 1);
        let moved = changed_here && previous != conference;
        TeamConference {
            team_id: team.id,
            conference,
            moved,
            previous: if moved { previous } else { None },
        }
    }

    /// Gives the team the conference it had in a season.
    pub fn apply(&self, team: &mut Team, year: i64) {
        team.conference = self.conference(team, year);
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct TeamAlias {
    pub id: i64,
    pub team_id: i64,
    pub alias: String,
}

// --- Season ------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Season {
    pub id: i64,
    pub dynasty_id: i64,
    pub year: i64,
    /// 1 for the dynasty's first season, 2 for the next, and so on.
    pub dynasty_year: i64,
    /// False in years of the game that skip Week 15 (Week 14 is followed by the
    /// conference championships); the schedule then leaves the week out.
    pub has_week_15: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct TeamSeason {
    pub id: i64,
    pub team_id: i64,
    pub season_id: i64,
    pub conference: Option<String>,
    pub conference_champion: bool,
    pub national_champion: bool,
    /// Team ratings from the game, 1-99.
    pub overall_rating: Option<i64>,
    pub offense_rating: Option<i64>,
    pub defense_rating: Option<i64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeamSeasonInput {
    pub conference: Option<String>,
    #[serde(default)]
    pub conference_champion: bool,
    #[serde(default)]
    pub national_champion: bool,
    pub overall_rating: Option<i64>,
    pub offense_rating: Option<i64>,
    pub defense_rating: Option<i64>,
}

impl TeamSeasonInput {
    pub fn validated(self) -> AppResult<Self> {
        for (field, label, value) in [
            ("overallRating", "the overall rating", self.overall_rating),
            ("offenseRating", "the offense rating", self.offense_rating),
            ("defenseRating", "the defense rating", self.defense_rating),
        ] {
            optional_in_range(field, label, value, 1, 99)?;
        }
        Ok(Self {
            conference: optional_text(
                "conference",
                "a conference",
                self.conference.as_deref(),
                60,
            )?,
            ..self
        })
    }
}

// --- Coaching stint ------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct CoachingStint {
    pub id: i64,
    pub coach_id: i64,
    pub team_id: i64,
    pub role: CoachRole,
    pub start_season_id: i64,
    pub start_week: i64,
    pub end_season_id: Option<i64>,
    pub end_week: Option<i64>,
    pub end_reason: Option<StintEndReason>,
    /// Years of the start and end seasons, for display and ordering.
    pub start_year: i64,
    pub end_year: Option<i64>,
}

impl CoachingStint {
    pub fn is_current(&self) -> bool {
        self.end_season_id.is_none()
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewCoachingStint {
    pub team_id: i64,
    pub role: CoachRole,
    pub start_season_id: i64,
    #[serde(default)]
    pub start_week: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StintEnd {
    pub end_season_id: i64,
    pub end_week: i64,
    pub end_reason: StintEndReason,
}

pub fn validate_week(field: &str, week: i64) -> AppResult<()> {
    in_range(field, "the week", week, 0, MAX_WEEK)
}

/// A point in a dynasty's calendar, used to order and compare stints.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct CalendarPoint {
    pub year: i64,
    pub week: i64,
}

/// Inclusive span of a stint. `None` as the end means "still current".
pub fn spans_overlap(
    a: (CalendarPoint, Option<CalendarPoint>),
    b: (CalendarPoint, Option<CalendarPoint>),
) -> bool {
    let a_starts_before_b_ends = b.1.is_none_or(|b_end| a.0 <= b_end);
    let b_starts_before_a_ends = a.1.is_none_or(|a_end| b.0 <= a_end);
    a_starts_before_b_ends && b_starts_before_a_ends
}

pub fn ensure_end_after_start(start: CalendarPoint, end: CalendarPoint) -> AppResult<()> {
    if end < start {
        return Err(AppError::validation(
            "endWeek",
            "A coaching stint cannot end before it starts.",
        ));
    }
    Ok(())
}

/// A custom team (made in the game's Team Builder), which takes the place of a
/// school. Its fields are named `custom...` so a form can show it beside the
/// school it replaces.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomTeamInput {
    pub school_name: String,
    pub nickname: Option<String>,
    pub abbreviation: Option<String>,
}

impl CustomTeamInput {
    pub fn validated(self) -> AppResult<Self> {
        Ok(Self {
            school_name: required_text(
                "customSchoolName",
                "the custom team's school name",
                &self.school_name,
                60,
            )?,
            nickname: optional_text("customNickname", "a mascot", self.nickname.as_deref(), 60)?,
            abbreviation: optional_text(
                "customAbbreviation",
                "an abbreviation",
                self.abbreviation.as_deref(),
                10,
            )?,
        })
    }
}

// --- Starting a dynasty ---------------------------------------------------------

/// Everything needed to start a dynasty: the dynasty, its coach, and the coach's first job.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartDynastyInput {
    pub name: String,
    pub game_title: Option<String>,
    pub start_year: i64,
    pub coach: CoachInput,
    /// One of the FBS teams, by school name. With `custom_team`, the school it replaces.
    pub school_name: String,
    pub role: CoachRole,
    /// A custom team the coach starts at, in the place of `school_name`.
    #[serde(default)]
    pub custom_team: Option<CustomTeamInput>,
}

impl StartDynastyInput {
    pub fn validated(self) -> AppResult<Self> {
        let dynasty = DynastyInput {
            name: self.name,
            game_title: self.game_title,
            start_year: self.start_year,
        }
        .validated()?;
        let coach = self.coach.validated()?;
        let custom_team = self
            .custom_team
            .map(CustomTeamInput::validated)
            .transpose()?;
        let school_name = match super::fbs::find_fbs_team(&self.school_name) {
            Some(team) => team.school_name.to_owned(),
            None if self.school_name.trim().is_empty() => {
                let message = if custom_team.is_some() {
                    "Choose the school your custom team replaces."
                } else {
                    "Choose a team."
                };
                return Err(AppError::validation("schoolName", message));
            }
            None => {
                return Err(AppError::validation(
                    "schoolName",
                    format!("{} is not an FBS team.", self.school_name.trim()),
                ));
            }
        };
        Ok(Self {
            name: dynasty.name,
            game_title: dynasty.game_title,
            start_year: dynasty.start_year,
            coach,
            school_name,
            role: self.role,
            custom_team,
        })
    }
}

/// A dynasty with what the dynasty list shows about it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DynastySummary {
    pub dynasty: Dynasty,
    pub coach: Option<Coach>,
    /// The coach's current job, if they have one.
    pub current_job: Option<CurrentJob>,
    pub season_count: i64,
    pub latest_season_year: Option<i64>,
    /// The coach's career record in games they coached.
    pub record: super::career::Record,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CurrentJob {
    pub team: Team,
    pub role: CoachRole,
    pub since_year: i64,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(year: i64, week: i64) -> CalendarPoint {
        CalendarPoint { year, week }
    }

    #[test]
    fn independents_play_no_conference_games() {
        assert!(same_conference(Some("SEC"), Some("SEC")));
        assert!(!same_conference(Some("SEC"), Some("ACC")));
        assert!(!same_conference(Some("Independent"), Some("Independent")));
        assert!(!same_conference(None, None));
    }

    #[test]
    fn a_teams_conference_follows_its_history() {
        let team = Team {
            id: 1,
            dynasty_id: 1,
            school_name: "Oregon".into(),
            nickname: None,
            abbreviation: None,
            conference: Some("Big 12".into()),
            fcs: false,
            replaced_school: None,
        };
        let row = |from_year, conference: &str| ConferenceChange {
            team_id: 1,
            from_year,
            conference: Some(conference.into()),
        };
        let none = ConferenceHistory::default();
        assert_eq!(none.conference(&team, 2020).as_deref(), Some("Big 12"));
        let history = ConferenceHistory::new(vec![row(2031, "Big 12"), row(2026, "Pac-12")]);
        assert_eq!(history.conference(&team, 2025).as_deref(), Some("Pac-12"));
        assert_eq!(history.conference(&team, 2030).as_deref(), Some("Pac-12"));
        assert_eq!(history.conference(&team, 2033).as_deref(), Some("Big 12"));
        let moved = history.in_year(&team, 2031);
        assert!(moved.moved);
        assert_eq!(moved.previous.as_deref(), Some("Pac-12"));
        assert!(!history.in_year(&team, 2026).moved);
    }

    #[test]
    fn dynasty_input_defaults_the_game_title() {
        let input = DynastyInput {
            name: " Terps ".into(),
            game_title: None,
            start_year: 2026,
        }
        .validated()
        .unwrap();
        assert_eq!(input.name, "Terps");
        assert_eq!(input.game_title.as_deref(), Some(DEFAULT_GAME_TITLE));
    }

    fn start_input(school_name: &str) -> StartDynastyInput {
        StartDynastyInput {
            name: "Terps".into(),
            game_title: None,
            start_year: 2026,
            coach: CoachInput {
                first_name: "Cam".into(),
                last_name: "Cosmic".into(),
                archetype: None,
                notes: None,
            },
            school_name: school_name.into(),
            role: CoachRole::OffensiveCoordinator,
            custom_team: None,
        }
    }

    #[test]
    fn start_input_uses_the_fbs_team_name() {
        let input = start_input("maryland").validated().unwrap();
        assert_eq!(input.school_name, "Maryland");
    }

    #[test]
    fn start_input_needs_an_fbs_team() {
        let error = start_input("Hogwarts").validated().unwrap_err();
        assert_eq!(error.to_string(), "Hogwarts is not an FBS team.");
        let error = start_input(" ").validated().unwrap_err();
        assert_eq!(error.to_string(), "Choose a team.");
    }

    #[test]
    fn dynasty_input_rejects_bad_years() {
        let error = DynastyInput {
            name: "x".into(),
            game_title: None,
            start_year: 1999,
        }
        .validated()
        .unwrap_err();
        assert_eq!(
            error.to_string(),
            "The starting year must be between 2000 and 2200."
        );
    }

    #[test]
    fn stint_overlap() {
        // Maryland 2026 wk 0 - 2027 wk 20; Oregon from 2028 wk 0: no overlap.
        assert!(!spans_overlap(
            (p(2026, 0), Some(p(2027, 20))),
            (p(2028, 0), None)
        ));
        // A new job starting before the old one ends overlaps.
        assert!(spans_overlap(
            (p(2026, 0), Some(p(2027, 20))),
            (p(2027, 10), None)
        ));
        // Two current stints always overlap.
        assert!(spans_overlap((p(2026, 0), None), (p(2030, 0), None)));
        // Same week counts as overlapping.
        assert!(spans_overlap(
            (p(2026, 0), Some(p(2026, 15))),
            (p(2026, 15), None)
        ));
        // Leaving after week 15 and starting the next week does not.
        assert!(!spans_overlap(
            (p(2026, 0), Some(p(2026, 15))),
            (p(2026, 16), None)
        ));
    }
}
