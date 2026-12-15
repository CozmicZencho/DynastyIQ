//! Players' season totals, as the game's season Passing, Rushing, Receiving and
//! Defense tables show them.
//!
//! The four categories share one shape, so they are described by
//! `SEASON_CATEGORIES` instead of a struct each. Values the game calculates
//! (percentages, averages, total tackles) are not kept.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::recognized::camel_case;
use crate::error::{AppError, AppResult};

/// What kind of number a column holds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SeasonValue {
    /// Games played: 0 to 20.
    Games,
    /// A whole number that can't be negative.
    Count,
    /// Yards: a whole number that can be negative.
    Yards,
    /// Sacks, which come in halves.
    Sacks,
}

#[derive(Debug)]
pub struct SeasonColumn {
    /// As the engine and the database name it (snake_case).
    pub field: &'static str,
    /// For messages, in lower case.
    pub label: &'static str,
    pub kind: SeasonValue,
}

#[derive(Debug)]
pub struct SeasonCategory {
    /// `passing`, `rushing`, `receiving` or `defense`.
    pub name: &'static str,
    pub table: &'static str,
    /// The engine's screen type for this table.
    pub screen_type: &'static str,
    pub columns: &'static [SeasonColumn],
    /// Columns summed from game lines to compare with the season totals; `long` is the longest.
    pub from_games: &'static [&'static str],
    /// The game line table, if games record this category.
    pub game_table: Option<&'static str>,
}

const fn col(field: &'static str, label: &'static str, kind: SeasonValue) -> SeasonColumn {
    SeasonColumn { field, label, kind }
}

use SeasonValue::{Count, Games, Sacks, Yards};

pub const SEASON_CATEGORIES: [SeasonCategory; 4] = [
    SeasonCategory {
        name: "passing",
        table: "player_season_passing",
        screen_type: "season_passing",
        columns: &[
            col("games", "games played", Games),
            col("completions", "completions", Count),
            col("attempts", "attempts", Count),
            col("yards", "passing yards", Yards),
            col("tds", "touchdowns", Count),
            col("interceptions", "interceptions", Count),
        ],
        from_games: &["completions", "attempts", "yards", "tds", "interceptions"],
        game_table: Some("player_game_passing"),
    },
    SeasonCategory {
        name: "rushing",
        table: "player_season_rushing",
        screen_type: "season_rushing",
        columns: &[
            col("games", "games played", Games),
            col("carries", "carries", Count),
            col("yards", "rushing yards", Yards),
            col("tds", "touchdowns", Count),
            col("runs_20_plus", "20+ yard runs", Count),
            col("broken_tackles", "broken tackles", Count),
            col("yards_after_contact", "yards after contact", Yards),
            col("long", "longest run", Yards),
        ],
        from_games: &[
            "carries",
            "yards",
            "tds",
            "runs_20_plus",
            "broken_tackles",
            "yards_after_contact",
            "long",
        ],
        game_table: Some("player_game_rushing"),
    },
    SeasonCategory {
        name: "receiving",
        table: "player_season_receiving",
        screen_type: "season_receiving",
        columns: &[
            col("games", "games played", Games),
            col("receptions", "receptions", Count),
            col("yards", "receiving yards", Yards),
            col("tds", "touchdowns", Count),
            col("long", "longest catch", Yards),
            col("run_after_catch", "run after catch", Yards),
            col("drops", "drops", Count),
        ],
        from_games: &[
            "receptions",
            "yards",
            "tds",
            "long",
            "run_after_catch",
            "drops",
        ],
        game_table: Some("player_game_receiving"),
    },
    SeasonCategory {
        name: "defense",
        table: "player_season_defense",
        screen_type: "season_defense",
        columns: &[
            col("games", "games played", Games),
            col("solo", "solo tackles", Count),
            col("assists", "assisted tackles", Count),
            col("tackles_for_loss", "tackles for loss", Count),
            col("sacks", "sacks", Sacks),
            col("interceptions", "interceptions", Count),
            col("interception_yards", "interception return yards", Yards),
            col("interception_long", "longest interception return", Yards),
        ],
        from_games: &[],
        game_table: None,
    },
];

/// The most of anything in a season, and the furthest yardage either way.
const MAX_SEASON_VALUE: f64 = 20_000.0;

pub fn season_category(name: &str) -> Option<&'static SeasonCategory> {
    SEASON_CATEGORIES.iter().find(|c| c.name == name)
}

/// A whole number as a JSON integer, anything else as a decimal.
pub fn season_number(value: f64) -> Value {
    if value.fract() == 0.0 && value.abs() <= MAX_SEASON_VALUE * 10.0 {
        Value::from(value as i64)
    } else {
        Value::from(value)
    }
}

/// One player's season line in one category. `values` is keyed by the columns
/// in camelCase (`yardsAfterContact`); a value not recorded is null or left out.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SeasonPlayerLine {
    pub player_id: i64,
    pub values: Map<String, Value>,
}

/// Season lines by category.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct SeasonPlayerLines {
    pub passing: Vec<SeasonPlayerLine>,
    pub rushing: Vec<SeasonPlayerLine>,
    pub receiving: Vec<SeasonPlayerLine>,
    pub defense: Vec<SeasonPlayerLine>,
}

impl SeasonPlayerLines {
    pub fn category(&self, name: &str) -> &[SeasonPlayerLine] {
        match name {
            "passing" => &self.passing,
            "rushing" => &self.rushing,
            "receiving" => &self.receiving,
            _ => &self.defense,
        }
    }

    pub fn category_mut(&mut self, name: &str) -> &mut Vec<SeasonPlayerLine> {
        match name {
            "passing" => &mut self.passing,
            "rushing" => &mut self.rushing,
            "receiving" => &mut self.receiving,
            _ => &mut self.defense,
        }
    }
}

fn capitalize(text: &str) -> String {
    let mut chars = text.chars();
    chars
        .next()
        .map(|c| c.to_uppercase().chain(chars).collect())
        .unwrap_or_default()
}

impl SeasonCategory {
    /// The line's values in column order, checked. `row` places error fields,
    /// like `passing.0.yards`. All `None` means an empty line.
    pub fn checked_values(
        &self,
        row: usize,
        line: &SeasonPlayerLine,
    ) -> AppResult<Vec<Option<f64>>> {
        let field = |key: &str| format!("{}.{row}.{key}", self.name);
        for key in line.values.keys() {
            if !self.columns.iter().any(|c| camel_case(c.field) == *key) {
                return Err(AppError::validation(
                    field(key),
                    format!("{key} is not a {} statistic.", self.name),
                ));
            }
        }
        let mut values = Vec::with_capacity(self.columns.len());
        for column in self.columns {
            let key = camel_case(column.field);
            let label = capitalize(column.label);
            let value = match line.values.get(&key) {
                None | Some(Value::Null) => None,
                Some(value) => Some(value.as_f64().filter(|v| v.is_finite()).ok_or_else(|| {
                    AppError::validation(field(&key), format!("{label}: enter a number."))
                })?),
            };
            if let Some(v) = value {
                let whole = v.fract() == 0.0;
                let problem = match column.kind {
                    Games if !whole || !(0.0..=20.0).contains(&v) => {
                        Some(format!("{label} must be a whole number from 0 to 20."))
                    }
                    Count if !whole => Some(format!("{label} must be a whole number.")),
                    Count | Sacks if v < 0.0 => Some(format!("{label} cannot be negative.")),
                    Sacks if (v * 2.0).fract() != 0.0 => {
                        Some("Sacks come in whole and half sacks, like 1.5.".to_owned())
                    }
                    Yards if !whole => Some(format!("{label} must be a whole number.")),
                    _ if v.abs() > MAX_SEASON_VALUE => Some(format!(
                        "{label} can't be more than {MAX_SEASON_VALUE} in a season."
                    )),
                    _ => None,
                };
                if let Some(message) = problem {
                    return Err(AppError::validation(field(&key), message));
                }
            }
            values.push(value);
        }
        let get = |name: &str| {
            self.columns
                .iter()
                .position(|c| c.field == name)
                .and_then(|i| values[i])
        };
        if let (Some(completions), Some(attempts)) = (get("completions"), get("attempts"))
            && completions > attempts
        {
            return Err(AppError::validation(
                field("completions"),
                "Completions can't be more than attempts.",
            ));
        }
        Ok(values)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn line(values: Value) -> SeasonPlayerLine {
        SeasonPlayerLine {
            player_id: 1,
            values: values.as_object().unwrap().clone(),
        }
    }

    fn error_field(category: &str, values: Value) -> String {
        match season_category(category)
            .unwrap()
            .checked_values(2, &line(values))
            .unwrap_err()
        {
            AppError::Validation { field, .. } => field,
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn values_come_back_in_column_order() {
        let passing = season_category("passing").unwrap();
        let values = passing
            .checked_values(
                0,
                &line(json!({"games": 11, "yards": 2822, "completions": 145, "attempts": null})),
            )
            .unwrap();
        assert_eq!(
            values,
            [Some(11.0), Some(145.0), None, Some(2822.0), None, None]
        );
    }

    #[test]
    fn bad_values_name_their_row_and_field() {
        assert_eq!(
            error_field("passing", json!({"games": 21})),
            "passing.2.games"
        );
        assert_eq!(error_field("passing", json!({"tds": -1})), "passing.2.tds");
        assert_eq!(
            error_field("passing", json!({"completions": 20, "attempts": 19})),
            "passing.2.completions"
        );
        assert_eq!(
            error_field("defense", json!({"sacks": 1.25})),
            "defense.2.sacks"
        );
        assert_eq!(
            error_field("rushing", json!({"carries": 1.5})),
            "rushing.2.carries"
        );
        assert_eq!(
            error_field("rushing", json!({"rating": 100})),
            "rushing.2.rating"
        );
        assert_eq!(
            error_field("receiving", json!({"yards": "a lot"})),
            "receiving.2.yards"
        );
    }

    #[test]
    fn half_sacks_and_negative_yards_are_fine() {
        season_category("defense")
            .unwrap()
            .checked_values(0, &line(json!({"sacks": 1.5, "interceptionYards": -3})))
            .unwrap();
        season_category("rushing")
            .unwrap()
            .checked_values(0, &line(json!({"yards": -12, "long": -2})))
            .unwrap();
    }

    #[test]
    fn whole_numbers_come_out_as_integers() {
        assert_eq!(season_number(11.0), json!(11));
        assert_eq!(season_number(1.5), json!(1.5));
    }
}
