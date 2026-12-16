//! All-American teams: the game's National and conference All-American lists
//! (1st Team, 2nd Team, Freshman, Preseason 1st Team, Preseason 2nd Team),
//! saved per season. Each list is saved whole, replacing what was there.
//!
//! Rows name players of any school: the list is the award, like a Top 25 is a
//! poll. Players are kept by name and school only, with no statistics. The
//! coach's own players are the rows whose school is the coach's team that season.

use serde::{Deserialize, Serialize};

use super::dynasty::Team;
use super::enums::ClassYear;
use super::fbs::CONFERENCES;
use super::validate::{in_range, required_text};
use crate::error::{AppError, AppResult};

/// The scope of a national list. Conference lists use the conference's name.
pub const NATIONAL: &str = "National";

/// The most rows a list can have: the game lists about 25 positions.
pub const MAX_ROWS: usize = 40;

/// The positions in the order the game lists them; rows are shown in this order.
pub const POSITION_ORDER: [&str; 27] = [
    "QB", "HB", "FB", "WR", "TE", "LT", "LG", "C", "RG", "RT", "LEDG", "REDG", "DT", "SAM", "MIKE",
    "WILL", "CB", "FS", "SS", "K", "P", "ATH", "KR", "PR", "LS", "DE", "LB",
];

/// Which All-American team a list is, as the screen's right-hand label shows it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, sqlx::Type)]
#[serde(rename_all = "snake_case")]
#[sqlx(rename_all = "snake_case")]
pub enum AllAmericanTeam {
    First,
    Second,
    Freshman,
    PreseasonFirst,
    PreseasonSecond,
}

impl AllAmericanTeam {
    pub const ALL: [AllAmericanTeam; 5] = [
        Self::First,
        Self::Second,
        Self::Freshman,
        Self::PreseasonFirst,
        Self::PreseasonSecond,
    ];

    /// The engine's name for the team (`TEAMS` in `python/parsers/all_americans.py`).
    pub fn from_engine(text: &str) -> Option<Self> {
        serde_json::from_value(serde_json::Value::String(text.to_owned())).ok()
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::First => "1st Team",
            Self::Second => "2nd Team",
            Self::Freshman => "Freshman",
            Self::PreseasonFirst => "Preseason 1st Team",
            Self::PreseasonSecond => "Preseason 2nd Team",
        }
    }
}

/// "NATIONAL" → "National"; a conference as the game or the user writes it
/// ("BIG TEN", "AAC", "C-USA") → its name in the app; anything else → None.
pub fn scope_name(text: &str) -> Option<&'static str> {
    let key: String = text
        .trim()
        .to_ascii_uppercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect();
    if key == "NATIONAL" {
        return Some(NATIONAL);
    }
    let alias = match key.as_str() {
        "AAC" => Some("American"),
        "CUSA" => Some("Conference USA"),
        "B1G" => Some("Big Ten"),
        "MWC" => Some("Mountain West"),
        "INDEPENDENTS" => Some("Independent"),
        _ => None,
    };
    alias.or_else(|| {
        CONFERENCES.into_iter().find(|c| {
            c.chars()
                .filter(|c| c.is_ascii_alphanumeric())
                .collect::<String>()
                .eq_ignore_ascii_case(&key)
        })
    })
}

/// Where a position falls in the game's order; unknown positions go last.
pub fn position_rank(position: &str) -> usize {
    POSITION_ORDER
        .iter()
        .position(|p| p.eq_ignore_ascii_case(position))
        .unwrap_or(POSITION_ORDER.len())
}

/// One player on a list, as entered or read.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AllAmericanRowInput {
    pub position: String,
    /// The full name the screen shows ("Alex Lopez").
    pub name: String,
    /// The player's school.
    pub school_id: Option<i64>,
    /// The school's rank as the screen showed it.
    pub rank: Option<i64>,
    pub class_year: Option<ClassYear>,
    #[serde(default)]
    pub redshirted: bool,
}

/// A whole list to save: replaces the list with the same season, scope and team.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AllAmericanListInput {
    pub season_id: i64,
    /// "National" or a conference.
    pub scope: String,
    pub team: AllAmericanTeam,
    pub rows: Vec<AllAmericanRowInput>,
}

impl AllAmericanRowInput {
    /// The row with its text tidied. `field` prefixes the field names (`rows.3`).
    pub fn validated(&self, field: &str) -> AppResult<Self> {
        let position = required_text(
            &format!("{field}.position"),
            "a position",
            &self.position,
            4,
        )?
        .to_ascii_uppercase();
        if !position.chars().all(|c| c.is_ascii_alphabetic()) {
            return Err(AppError::validation(
                format!("{field}.position"),
                "A position is letters only, like QB or LEDG.",
            ));
        }
        let name = required_text(
            &format!("{field}.name"),
            "the player's name",
            &self.name,
            60,
        )?;
        if self.school_id.is_none() {
            return Err(AppError::validation(
                format!("{field}.schoolId"),
                "Choose the player's school.",
            ));
        }
        if let Some(rank) = self.rank {
            in_range(&format!("{field}.rank"), "the rank", rank, 1, 25)?;
        }
        if self.redshirted && self.class_year.is_none() {
            return Err(AppError::validation(
                format!("{field}.classYear"),
                "Choose the class that goes with (RS).",
            ));
        }
        Ok(Self {
            position,
            name,
            ..self.clone()
        })
    }
}

impl AllAmericanListInput {
    /// The list with its scope named as the app names it and every row checked.
    pub fn validated(&self) -> AppResult<Self> {
        let scope = scope_name(&self.scope).ok_or_else(|| {
            AppError::validation("scope", "Choose National or a conference for the list.")
        })?;
        if self.rows.len() > MAX_ROWS {
            return Err(AppError::validation(
                "rows",
                format!("A list can have at most {MAX_ROWS} players."),
            ));
        }
        let rows = self
            .rows
            .iter()
            .enumerate()
            .map(|(index, row)| row.validated(&format!("rows.{index}")))
            .collect::<AppResult<Vec<_>>>()?;
        for (index, row) in rows.iter().enumerate() {
            if rows[..index].iter().any(|earlier| {
                earlier.name.eq_ignore_ascii_case(&row.name) && earlier.position == row.position
            }) {
                return Err(AppError::validation(
                    format!("rows.{index}.name"),
                    format!("{} is on the list twice at {}.", row.name, row.position),
                ));
            }
        }
        Ok(Self {
            scope: scope.to_owned(),
            rows,
            ..self.clone()
        })
    }
}

/// A saved row, with its school.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AllAmerican {
    pub id: i64,
    pub position: String,
    pub name: String,
    pub school: Team,
    pub rank: Option<i64>,
    pub class_year: Option<ClassYear>,
    pub redshirted: bool,
    /// The player plays for the coach's team that season.
    pub own: bool,
}

/// One saved list.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AllAmericanList {
    pub scope: String,
    pub team: AllAmericanTeam,
    pub rows: Vec<AllAmerican>,
}

/// A season's All-American lists: National first, then conferences by name;
/// within a scope, in the order of `AllAmericanTeam::ALL`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonAllAmericans {
    pub season_id: i64,
    /// The coach's team that season, whose players are marked as their own.
    pub team: Option<Team>,
    pub lists: Vec<AllAmericanList>,
}

/// Sorts lists the way they are shown.
pub fn sort_lists(lists: &mut [AllAmericanList]) {
    lists.sort_by(|a, b| {
        (
            a.scope != NATIONAL,
            a.scope.to_ascii_lowercase(),
            team_index(a.team),
        )
            .cmp(&(
                b.scope != NATIONAL,
                b.scope.to_ascii_lowercase(),
                team_index(b.team),
            ))
    });
}

fn team_index(team: AllAmericanTeam) -> usize {
    AllAmericanTeam::ALL
        .iter()
        .position(|t| *t == team)
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(position: &str, name: &str) -> AllAmericanRowInput {
        AllAmericanRowInput {
            position: position.into(),
            name: name.into(),
            school_id: Some(1),
            ..Default::default()
        }
    }

    #[test]
    fn scopes_are_named_as_the_app_names_them() {
        assert_eq!(scope_name("NATIONAL"), Some(NATIONAL));
        assert_eq!(scope_name("ACC"), Some("ACC"));
        assert_eq!(scope_name("BIG TEN"), Some("Big Ten"));
        assert_eq!(scope_name("big 12"), Some("Big 12"));
        assert_eq!(scope_name("PAC-12"), Some("Pac-12"));
        assert_eq!(scope_name("AAC"), Some("American"));
        assert_eq!(scope_name("C-USA"), Some("Conference USA"));
        assert_eq!(scope_name("SUN BELT"), Some("Sun Belt"));
        assert_eq!(scope_name("Heisman"), None);
    }

    #[test]
    fn a_list_is_checked_row_by_row() {
        let list = AllAmericanListInput {
            season_id: 1,
            scope: "national".into(),
            team: AllAmericanTeam::First,
            rows: vec![row("qb", " Alex Lopez "), row("HB", "Bo Jones")],
        };
        let valid = list.validated().unwrap();
        assert_eq!(valid.scope, "National");
        assert_eq!(
            (valid.rows[0].position.as_str(), valid.rows[0].name.as_str()),
            ("QB", "Alex Lopez")
        );

        let mut bad = list.clone();
        bad.rows[1].school_id = None;
        let error = bad.validated().unwrap_err();
        assert!(
            matches!(error, AppError::Validation { ref field, .. } if field == "rows.1.schoolId")
        );

        let mut twice = list.clone();
        twice.rows[1] = row("QB", "alex lopez");
        assert!(twice.validated().is_err());

        let mut ranked = list.clone();
        ranked.rows[0].rank = Some(26);
        assert!(ranked.validated().is_err());

        let mut scope = list;
        scope.scope = "Heisman".into();
        assert!(scope.validated().is_err());
    }

    #[test]
    fn positions_follow_the_games_order() {
        assert!(position_rank("QB") < position_rank("RT"));
        assert!(position_rank("RT") < position_rank("LEDG"));
        assert!(position_rank("K") < position_rank("P"));
        assert_eq!(position_rank("XYZ"), POSITION_ORDER.len());
        assert_eq!(
            AllAmericanTeam::from_engine("preseason_first"),
            Some(AllAmericanTeam::PreseasonFirst)
        );
        assert_eq!(AllAmericanTeam::from_engine("third"), None);
    }

    #[test]
    fn national_lists_come_first() {
        let list = |scope: &str, team| AllAmericanList {
            scope: scope.into(),
            team,
            rows: vec![],
        };
        let mut lists = vec![
            list("SEC", AllAmericanTeam::First),
            list("ACC", AllAmericanTeam::Second),
            list(NATIONAL, AllAmericanTeam::Freshman),
            list("ACC", AllAmericanTeam::First),
            list(NATIONAL, AllAmericanTeam::First),
        ];
        sort_lists(&mut lists);
        let order: Vec<_> = lists.iter().map(|l| (l.scope.as_str(), l.team)).collect();
        assert_eq!(
            order,
            [
                (NATIONAL, AllAmericanTeam::First),
                (NATIONAL, AllAmericanTeam::Freshman),
                ("ACC", AllAmericanTeam::First),
                ("ACC", AllAmericanTeam::Second),
                ("SEC", AllAmericanTeam::First),
            ]
        );
    }
}
