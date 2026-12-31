//! Players and their season-by-season roster entries.

use serde::{Deserialize, Serialize};

use super::enums::{ClassYear, DevTrait};
use super::validate::*;
use crate::error::AppResult;

#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Player {
    pub id: i64,
    pub dynasty_id: i64,
    pub first_name: Option<String>,
    pub last_name: String,
    pub position: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerInput {
    /// Optional: game screens often show only an initial ("R.Phenix").
    pub first_name: Option<String>,
    pub last_name: String,
    pub position: Option<String>,
}

impl PlayerInput {
    pub fn validated(self) -> AppResult<Self> {
        Ok(Self {
            first_name: optional_text("firstName", "a first name", self.first_name.as_deref(), 50)?,
            last_name: required_text("lastName", "a last name", &self.last_name, 50)?,
            position: optional_text("position", "a position", self.position.as_deref(), 10)?
                .map(|p| p.to_uppercase()),
        })
    }
}

/// A player on a team's roster in one season.
#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct RosterEntry {
    pub id: i64,
    pub player_id: i64,
    pub team_season_id: i64,
    pub jersey_number: Option<i64>,
    pub class_year: Option<ClassYear>,
    /// This is the season the player sat out to save a year of eligibility.
    pub redshirting: bool,
    /// The player has already used their redshirt; the class is shown with "(RS)".
    pub redshirted: bool,
    pub position: Option<String>,
    pub overall: Option<i64>,
    /// NIL paid to the player this season, as the roster's NIL column shows it.
    pub nil: Option<i64>,
    pub dev_trait: Option<DevTrait>,
    pub first_name: Option<String>,
    pub last_name: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RosterEntryInput {
    pub jersey_number: Option<i64>,
    pub class_year: Option<ClassYear>,
    #[serde(default)]
    pub redshirting: bool,
    #[serde(default)]
    pub redshirted: bool,
    pub position: Option<String>,
    pub overall: Option<i64>,
    #[serde(default)]
    pub nil: Option<i64>,
    #[serde(default)]
    pub dev_trait: Option<DevTrait>,
}

impl RosterEntryInput {
    pub fn validated(self) -> AppResult<Self> {
        optional_in_range(
            "jerseyNumber",
            "the jersey number",
            self.jersey_number,
            0,
            99,
        )?;
        optional_in_range("overall", "the overall rating", self.overall, 1, 99)?;
        not_negative("nil", "NIL", self.nil)?;
        if self.redshirting && self.redshirted {
            return Err(crate::error::AppError::validation(
                "redshirting",
                "A player who has already redshirted cannot redshirt again.",
            ));
        }
        Ok(Self {
            position: optional_text("position", "a position", self.position.as_deref(), 10)?
                .map(|p| p.to_uppercase()),
            ..self
        })
    }
}

/// One row of a roster read from screenshots, to save: a player already in the
/// dynasty (`player_id`), or a new one (`player`).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RosterImportRow {
    pub player_id: Option<i64>,
    pub player: Option<PlayerInput>,
    pub entry: RosterEntryInput,
}

impl RosterEntry {
    /// The class as the game shows it, e.g. "FR (RS)".
    pub fn class_label(&self) -> Option<String> {
        self.class_year.map(|c| c.label(self.redshirted))
    }
}

/// What a player's roster entry should be the season after `entry`: one class
/// up, or the same class with "(RS)" after a redshirt year. `None` when the
/// player has no eligibility left (a senior who did not redshirt).
pub fn next_season(entry: &RosterEntry) -> Option<RosterEntryInput> {
    let class_year = match entry.class_year {
        None => None,
        Some(_) if entry.redshirting => entry.class_year,
        Some(ClassYear::Sr) => return None,
        Some(c) => Some(ClassYear::ALL[c.index() as usize + 1]),
    };
    Some(RosterEntryInput {
        jersey_number: entry.jersey_number,
        class_year,
        redshirting: false,
        redshirted: entry.redshirted || entry.redshirting,
        position: entry.position.clone(),
        overall: None,
        // NIL is agreed each season; the dev trait usually stays.
        nil: None,
        dev_trait: entry.dev_trait,
    })
}

/// A team's roster for one season, with the players who could return from the season before.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonRoster {
    pub season: super::Season,
    /// The coach's team that season; `None` if the coach had no job.
    pub team: Option<super::Team>,
    pub players: Vec<RosterEntry>,
    /// Last season's players on this team who are not on this roster yet and have eligibility left.
    pub returning: Vec<ReturningPlayer>,
    /// The team's overall, offense and defense ratings that season, from the game's Rosters
    /// screen or typed in; each None until saved.
    pub ratings: super::TeamRatings,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReturningPlayer {
    /// The player's entry on last season's roster.
    pub last_season: RosterEntry,
    /// The suggested entry for this season.
    pub suggested: RosterEntryInput,
}

/// The most seasons a player can spend on rosters: four classes plus one redshirt year.
pub const MAX_ROSTER_SEASONS: usize = 5;

/// One season of a player's career, used to check the career fits together.
#[derive(Debug, Clone, Copy, PartialEq, Eq, sqlx::FromRow)]
pub struct CareerSeason {
    pub year: i64,
    pub class_year: Option<ClassYear>,
    pub redshirting: bool,
    pub redshirted: bool,
}

/// Checks that a player's seasons fit together:
///
/// - at most five seasons, and at most one redshirt year;
/// - after the redshirt year the player is shown as "(RS)", and not before (the
///   season before the first "(RS)" counts as the redshirt year even when it
///   wasn't marked: the game can grant a redshirt at the end of a season);
/// - the class goes up by one each year, except after the redshirt year,
///   when it stays the same (2026 FR redshirting, 2027 FR (RS), 2028 SO (RS)).
///
/// Years in between that were not recorded are allowed.
pub fn check_career(seasons: &[CareerSeason]) -> AppResult<()> {
    use crate::error::AppError;

    let mut seasons = seasons.to_vec();
    seasons.sort_by_key(|s| s.year);

    if seasons.len() > MAX_ROSTER_SEASONS {
        return Err(AppError::validation(
            "teamSeasonId",
            "A player can be on a roster for at most 5 seasons.",
        ));
    }
    let redshirt_years: Vec<i64> = seasons
        .iter()
        .filter(|s| s.redshirting)
        .map(|s| s.year)
        .collect();
    if redshirt_years.len() > 1 {
        return Err(AppError::validation(
            "redshirting",
            format!(
                "The player already redshirted in {}. A player can redshirt only once.",
                redshirt_years[0]
            ),
        ));
    }
    if let Some(&year) = redshirt_years.first() {
        if let Some(s) = seasons.iter().find(|s| s.year > year && !s.redshirted) {
            return Err(AppError::validation(
                "redshirted",
                format!(
                    "The player redshirted in {year}, so in {} the class should show (RS).",
                    s.year
                ),
            ));
        }
        if let Some(s) = seasons.iter().find(|s| s.year <= year && s.redshirted) {
            return Err(AppError::validation(
                "redshirted",
                format!(
                    "The player redshirted in {year}, so in {} the class should not show (RS) yet.",
                    s.year
                ),
            ));
        }
    }

    for pair in seasons.windows(2) {
        let (earlier, later) = (pair[0], pair[1]);
        if earlier.redshirted && !later.redshirted {
            return Err(AppError::validation(
                "redshirted",
                format!(
                    "The player showed (RS) in {}, so in {} the class should show (RS) too.",
                    earlier.year, later.year
                ),
            ));
        }
        // "(RS)" can appear after a season that wasn't marked as the redshirt year:
        // the game can grant the redshirt only at the end of a season (a player
        // who played few games), so the mark was never on the roster. That
        // season then counts as the redshirt year below (the class stays).
        let (Some(from), Some(to)) = (earlier.class_year, later.class_year) else {
            continue;
        };
        // One class per year, minus the redshirt year if it falls in between.
        let redshirt_between = i64::from(later.redshirted) - i64::from(earlier.redshirted);
        let expected = from.index() + (later.year - earlier.year) - redshirt_between;
        if expected > ClassYear::Sr.index() {
            return Err(AppError::validation(
                "classYear",
                format!(
                    "The player was {} in {}, so by {} their eligibility has run out.",
                    from.label(earlier.redshirted),
                    earlier.year,
                    later.year
                ),
            ));
        }
        if to.index() != expected {
            let should_be = ClassYear::ALL[expected as usize].label(later.redshirted);
            return Err(AppError::validation(
                "classYear",
                format!(
                    "The player was {} in {}, so in {} the class should be {should_be}.",
                    from.label(earlier.redshirted),
                    earlier.year,
                    later.year
                ),
            ));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use ClassYear::*;

    fn season(year: i64, class: ClassYear, redshirting: bool, redshirted: bool) -> CareerSeason {
        CareerSeason {
            year,
            class_year: Some(class),
            redshirting,
            redshirted,
        }
    }

    fn entry(class: Option<ClassYear>, redshirting: bool, redshirted: bool) -> RosterEntry {
        RosterEntry {
            id: 1,
            player_id: 1,
            team_season_id: 1,
            jersey_number: Some(7),
            class_year: class,
            redshirting,
            redshirted,
            position: Some("QB".into()),
            overall: Some(80),
            nil: Some(10),
            dev_trait: Some(DevTrait::Star),
            first_name: None,
            last_name: "Phenix".into(),
        }
    }

    #[test]
    fn the_next_season_moves_up_a_class_or_adds_rs() {
        let next = next_season(&entry(Some(Fr), false, false)).unwrap();
        assert_eq!((next.class_year, next.redshirted), (Some(So), false));
        assert_eq!(next.jersey_number, Some(7));
        assert_eq!(next.position.as_deref(), Some("QB"));
        // The overall rating changes every year, so it is not carried over.
        assert_eq!(next.overall, None);
        assert_eq!((next.nil, next.dev_trait), (None, Some(DevTrait::Star)));

        let next = next_season(&entry(Some(Fr), true, false)).unwrap();
        assert_eq!((next.class_year, next.redshirted), (Some(Fr), true));
        let next = next_season(&entry(Some(Jr), false, true)).unwrap();
        assert_eq!((next.class_year, next.redshirted), (Some(Sr), true));
        let next = next_season(&entry(Some(Sr), true, false)).unwrap();
        assert_eq!((next.class_year, next.redshirted), (Some(Sr), true));
        assert_eq!(next_season(&entry(Some(Sr), false, true)), None);
        assert_eq!(
            next_season(&entry(None, false, false)).unwrap().class_year,
            None
        );
    }

    #[test]
    fn a_five_year_career_with_a_redshirt() {
        let career = [
            season(2026, Fr, true, false),
            season(2027, Fr, false, true),
            season(2028, So, false, true),
            season(2029, Jr, false, true),
            season(2030, Sr, false, true),
        ];
        check_career(&career).unwrap();
        // Recorded out of order, or with years missing, is fine.
        check_career(&[career[4], career[0]]).unwrap();
        check_career(&[career[1], career[3]]).unwrap();
    }

    #[test]
    fn a_four_year_career_without_a_redshirt() {
        check_career(&[
            season(2026, Fr, false, false),
            season(2027, So, false, false),
            season(2028, Jr, false, false),
            season(2029, Sr, false, false),
        ])
        .unwrap();
    }

    #[test]
    fn a_redshirt_before_the_dynasty_started() {
        // The first recorded season already shows (RS); the redshirt year was earlier.
        check_career(&[season(2026, So, false, true), season(2027, Jr, false, true)]).unwrap();
        // A redshirt that happened in a year that was not recorded.
        check_career(&[
            season(2026, Fr, false, false),
            season(2028, So, false, true),
        ])
        .unwrap();
    }

    #[test]
    fn mistakes_are_explained() {
        // A senior can still redshirt: 2026 SR redshirting, 2027 SR (RS).
        check_career(&[season(2026, Sr, true, false), season(2027, Sr, false, true)]).unwrap();
        let error = |career: &[CareerSeason]| check_career(career).unwrap_err().to_string();
        assert_eq!(
            error(&[
                season(2026, Fr, false, false),
                season(2027, Fr, false, false)
            ]),
            "The player was FR in 2026, so in 2027 the class should be SO."
        );
        assert_eq!(
            error(&[season(2026, Fr, true, false), season(2027, So, false, true)]),
            "The player was FR in 2026, so in 2027 the class should be FR (RS)."
        );
        assert_eq!(
            error(&[
                season(2026, Fr, true, false),
                season(2027, Fr, false, false)
            ]),
            "The player redshirted in 2026, so in 2027 the class should show (RS)."
        );
        assert_eq!(
            error(&[season(2026, Fr, true, false), season(2027, Fr, true, false)]),
            "The player already redshirted in 2026. A player can redshirt only once."
        );
        assert_eq!(
            error(&[
                season(2026, Sr, false, false),
                season(2027, Sr, false, false)
            ]),
            "The player was SR in 2026, so by 2027 their eligibility has run out."
        );
        assert_eq!(
            error(&[
                season(2026, Jr, false, true),
                season(2027, Sr, false, false)
            ]),
            "The player showed (RS) in 2026, so in 2027 the class should show (RS) too."
        );
        // A redshirt the game granted at the end of a season was never marked on
        // that season's roster: "(RS)" the next year is fine, with the class kept.
        check_career(&[
            season(2030, Jr, false, false),
            season(2031, Jr, false, true),
        ])
        .unwrap();
        assert_eq!(
            error(&[
                season(2030, So, false, false),
                season(2031, Jr, false, true)
            ]),
            "The player was SO in 2030, so in 2031 the class should be SO (RS)."
        );
        let six: Vec<_> = (0..6)
            .map(|i| CareerSeason {
                year: 2026 + i,
                class_year: None,
                redshirting: false,
                redshirted: false,
            })
            .collect();
        assert_eq!(
            error(&six),
            "A player can be on a roster for at most 5 seasons."
        );
    }
}
