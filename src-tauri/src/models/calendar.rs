//! The season calendar as College Football 26 shows it.
//!
//! The regular season runs Week 0 to Week 15 (Army-Navy plays in Week 15),
//! followed by the conference championships and three bowl weeks. The
//! College Football Playoff is played during the bowl weeks.

use serde::Serialize;

use super::enums::GamePhase;
use crate::error::{AppError, AppResult};

pub const LAST_REGULAR_SEASON_WEEK: i64 = 15;
pub const CONFERENCE_CHAMPIONSHIP_WEEK: i64 = 16;
pub const FIRST_BOWL_WEEK: i64 = 17;
pub const LAST_WEEK: i64 = 19;

/// Which kind of games a week holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum WeekKind {
    RegularSeason,
    ConferenceChampionship,
    Bowl,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarWeek {
    pub week: i64,
    pub label: String,
    pub kind: WeekKind,
}

pub fn week_kind(week: i64) -> Option<WeekKind> {
    match week {
        0..=LAST_REGULAR_SEASON_WEEK => Some(WeekKind::RegularSeason),
        CONFERENCE_CHAMPIONSHIP_WEEK => Some(WeekKind::ConferenceChampionship),
        FIRST_BOWL_WEEK..=LAST_WEEK => Some(WeekKind::Bowl),
        _ => None,
    }
}

/// "Week 0", "Conference Championship", "Bowl Week 1".
pub fn week_label(week: i64) -> String {
    match week_kind(week) {
        Some(WeekKind::RegularSeason) => format!("Week {week}"),
        Some(WeekKind::ConferenceChampionship) => "Conference Championship".into(),
        Some(WeekKind::Bowl) => format!("Bowl Week {}", week - FIRST_BOWL_WEEK + 1),
        None => format!("Week {week}"),
    }
}

/// Every week of a season, in order.
pub fn season_calendar() -> Vec<CalendarWeek> {
    (0..=LAST_WEEK)
        .filter_map(|week| {
            week_kind(week).map(|kind| CalendarWeek {
                week,
                label: week_label(week),
                kind,
            })
        })
        .collect()
}

/// A game's phase must fit its week: regular-season games in Weeks 0-15,
/// conference championships in their week, and bowls or playoff games in the bowl weeks.
pub fn check_phase(week: i64, phase: GamePhase) -> AppResult<()> {
    let Some(kind) = week_kind(week) else {
        return Err(AppError::validation(
            "week",
            format!(
                "The season ends with Bowl Week {}.",
                LAST_WEEK - FIRST_BOWL_WEEK + 1
            ),
        ));
    };
    let fits = matches!(
        (kind, phase),
        (WeekKind::RegularSeason, GamePhase::RegularSeason)
            | (
                WeekKind::ConferenceChampionship,
                GamePhase::ConferenceChampionship
            )
            | (WeekKind::Bowl, GamePhase::Bowl | GamePhase::Playoff)
    );
    if !fits {
        let expected = match kind {
            WeekKind::RegularSeason => "regular-season games",
            WeekKind::ConferenceChampionship => "conference championship games",
            WeekKind::Bowl => "bowl and playoff games",
        };
        return Err(AppError::validation(
            "phase",
            format!("{} is for {expected}.", week_label(week)),
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_calendar_matches_the_game() {
        let labels: Vec<String> = season_calendar().into_iter().map(|w| w.label).collect();
        assert_eq!(labels.len(), 20);
        assert_eq!(labels[0], "Week 0");
        assert_eq!(labels[15], "Week 15");
        assert_eq!(labels[16], "Conference Championship");
        assert_eq!(labels[17], "Bowl Week 1");
        assert_eq!(labels[19], "Bowl Week 3");
    }

    #[test]
    fn phases_must_fit_their_week() {
        assert!(check_phase(15, GamePhase::RegularSeason).is_ok());
        assert!(check_phase(16, GamePhase::ConferenceChampionship).is_ok());
        assert!(check_phase(18, GamePhase::Playoff).is_ok());
        assert!(check_phase(17, GamePhase::Bowl).is_ok());
        assert_eq!(
            check_phase(16, GamePhase::Bowl).unwrap_err().to_string(),
            "Conference Championship is for conference championship games."
        );
        assert_eq!(
            check_phase(3, GamePhase::Playoff).unwrap_err().to_string(),
            "Week 3 is for regular-season games."
        );
        assert_eq!(
            check_phase(20, GamePhase::Bowl).unwrap_err().to_string(),
            "The season ends with Bowl Week 3."
        );
    }
}
