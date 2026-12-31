//! CSV export: the tables the app writes and how a table becomes CSV text.
//!
//! Files are UTF-8 with a byte order mark (so Excel reads accented names
//! correctly), comma-separated, with CRLF line endings and RFC 4180 quoting.
//! Blank cells are values that were not recorded. Values the game calculates
//! (percentages, averages) are not exported, just as they are not stored.

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

/// One table the user can export. Each becomes one file.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ExportTable {
    Games,
    BoxScores,
    PassingLines,
    RushingLines,
    ReceivingLines,
    TeamSeasonTotals,
    PassingSeasonTotals,
    RushingSeasonTotals,
    ReceivingSeasonTotals,
    DefenseSeasonTotals,
    Roster,
}

impl ExportTable {
    /// Every table, in the order the files are listed.
    pub const ALL: [ExportTable; 11] = [
        Self::Games,
        Self::BoxScores,
        Self::PassingLines,
        Self::RushingLines,
        Self::ReceivingLines,
        Self::TeamSeasonTotals,
        Self::PassingSeasonTotals,
        Self::RushingSeasonTotals,
        Self::ReceivingSeasonTotals,
        Self::DefenseSeasonTotals,
        Self::Roster,
    ];

    /// The file's name, without the folder.
    pub fn file_name(self) -> &'static str {
        match self {
            Self::Games => "games.csv",
            Self::BoxScores => "box-scores.csv",
            Self::PassingLines => "game-passing.csv",
            Self::RushingLines => "game-rushing.csv",
            Self::ReceivingLines => "game-receiving.csv",
            Self::TeamSeasonTotals => "season-team-totals.csv",
            Self::PassingSeasonTotals => "season-passing.csv",
            Self::RushingSeasonTotals => "season-rushing.csv",
            Self::ReceivingSeasonTotals => "season-receiving.csv",
            Self::DefenseSeasonTotals => "season-defense.csv",
            Self::Roster => "roster.csv",
        }
    }
}

/// A table ready to write: a header row and the rows under it.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct CsvTable {
    pub headers: Vec<String>,
    pub rows: Vec<Vec<Cell>>,
}

/// One cell. Numbers are written as they are; text is guarded so a
/// spreadsheet never runs it as a formula.
#[derive(Debug, Clone, PartialEq)]
pub enum Cell {
    Empty,
    Text(String),
    Number(String),
}

impl Cell {
    pub fn text(value: impl Into<String>) -> Self {
        Self::Text(value.into())
    }

    pub fn opt_text(value: Option<impl Into<String>>) -> Self {
        value.map_or(Self::Empty, |v| Self::Text(v.into()))
    }

    pub fn int(value: Option<i64>) -> Self {
        value.map_or(Self::Empty, |v| Self::Number(v.to_string()))
    }

    pub fn yes_no(value: bool) -> Self {
        Self::text(if value { "Yes" } else { "No" })
    }

    fn written(&self) -> String {
        match self {
            Self::Empty => String::new(),
            Self::Number(n) => quoted(n),
            // A cell starting with one of these is a formula in Excel and
            // other spreadsheets; a leading apostrophe keeps it as text.
            Self::Text(t) if t.starts_with(['=', '+', '-', '@', '\t', '\r']) => {
                quoted(&format!("'{t}"))
            }
            Self::Text(t) => quoted(t),
        }
    }
}

/// Quotes a value when it holds a comma, a quote, or a line break.
fn quoted(value: &str) -> String {
    if value.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_string()
    }
}

impl CsvTable {
    /// The whole file's text, starting with the byte order mark.
    pub fn to_csv(&self) -> String {
        let mut out = String::from("\u{feff}");
        let header: Vec<String> = self.headers.iter().map(|h| quoted(h)).collect();
        out.push_str(&header.join(","));
        out.push_str("\r\n");
        for row in &self.rows {
            let cells: Vec<String> = row.iter().map(Cell::written).collect();
            out.push_str(&cells.join(","));
            out.push_str("\r\n");
        }
        out
    }
}

/// Time of possession in seconds as the game shows it, "31:05".
pub fn clock(seconds: Option<i64>) -> Cell {
    seconds.map_or(Cell::Empty, |s| {
        Cell::text(format!("{}:{:02}", s / 60, s % 60))
    })
}

/// A stored decimal without a needless ".0": sacks 4.5 stay, 3.0 is "3".
pub fn decimal(value: Option<f64>) -> Cell {
    value.map_or(Cell::Empty, |v| {
        if v.fract() == 0.0 {
            Cell::Number(format!("{v:.0}"))
        } else {
            Cell::Number(v.to_string())
        }
    })
}

/// The tables picked for an export, each once, in the usual order. At least one is needed.
pub fn validated_tables(tables: &[ExportTable]) -> AppResult<Vec<ExportTable>> {
    let picked: Vec<ExportTable> = ExportTable::ALL
        .into_iter()
        .filter(|t| tables.contains(t))
        .collect();
    if picked.is_empty() {
        return Err(AppError::validation(
            "tables",
            "Pick at least one table to export.",
        ));
    }
    Ok(picked)
}

/// A name safe to use for a folder on Windows, macOS, and Linux.
pub fn folder_name(dynasty: &str, scope: &str, date: &str) -> String {
    let cleaned: String = dynasty
        .chars()
        .map(|c| {
            if c.is_control() || matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') {
                ' '
            } else {
                c
            }
        })
        .collect();
    let cleaned = cleaned.split_whitespace().collect::<Vec<_>>().join(" ");
    let cleaned = cleaned.trim_end_matches('.');
    let dynasty = if cleaned.is_empty() {
        "Dynasty"
    } else {
        cleaned
    };
    format!("{dynasty} {scope} CSV {date}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn values_are_quoted_only_when_needed() {
        let table = CsvTable {
            headers: vec!["Name".into(), "Yards".into()],
            rows: vec![
                vec![Cell::text("Smith, Jr."), Cell::int(Some(-3))],
                vec![Cell::text("The \"Rocket\""), Cell::Empty],
                vec![Cell::text("Two\nlines"), Cell::int(Some(120))],
            ],
        };
        assert_eq!(
            table.to_csv(),
            "\u{feff}Name,Yards\r\n\"Smith, Jr.\",-3\r\n\"The \"\"Rocket\"\"\",\r\n\"Two\nlines\",120\r\n"
        );
    }

    #[test]
    fn text_that_looks_like_a_formula_stays_text() {
        for (value, written) in [
            ("=SUM(A1)", "'=SUM(A1)"),
            ("+1", "'+1"),
            ("-Smith", "'-Smith"),
            ("@home", "'@home"),
            ("Ole Miss", "Ole Miss"),
        ] {
            assert_eq!(Cell::text(value).written(), written);
        }
        // Numbers may be negative.
        assert_eq!(Cell::int(Some(-12)).written(), "-12");
    }

    #[test]
    fn clock_and_decimals_read_like_the_game() {
        assert_eq!(clock(Some(1865)), Cell::text("31:05"));
        assert_eq!(clock(None), Cell::Empty);
        assert_eq!(decimal(Some(4.5)), Cell::Number("4.5".into()));
        assert_eq!(decimal(Some(3.0)), Cell::Number("3".into()));
    }

    #[test]
    fn tables_keep_the_usual_order_and_need_one() {
        assert_eq!(
            validated_tables(&[ExportTable::Roster, ExportTable::Games, ExportTable::Roster])
                .unwrap(),
            [ExportTable::Games, ExportTable::Roster]
        );
        assert!(matches!(
            validated_tables(&[]),
            Err(AppError::Validation { field, .. }) if field == "tables"
        ));
    }

    #[test]
    fn folder_names_are_safe_everywhere() {
        assert_eq!(
            folder_name("Terps: \"Year 1\"/2", "2026", "2026-12-31"),
            "Terps Year 1 2 2026 CSV 2026-12-31"
        );
        assert_eq!(
            folder_name("...", "All seasons", "2026-12-31"),
            "Dynasty All seasons CSV 2026-12-31"
        );
    }

    #[test]
    fn every_table_has_its_own_file() {
        let mut names: Vec<_> = ExportTable::ALL.iter().map(|t| t.file_name()).collect();
        names.sort();
        names.dedup();
        assert_eq!(names.len(), ExportTable::ALL.len());
    }
}
