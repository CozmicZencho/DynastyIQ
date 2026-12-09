//! Consistency checks for a game's statistics.
//!
//! These compare values the game shows separately but that should agree,
//! such as total offense and its parts, or the players' passing yards and the
//! box score's. A failed check means "please review", never "rejected": a value
//! may be mistyped or misread, and the game's own screens sometimes disagree.
//! They mirror `python/validation/checks.py`.

use serde::Serialize;

use super::{PassingLine, ReceivingLine, RushingLine, TeamGameStats};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CheckArea {
    BoxScore,
    Passing,
    Rushing,
    Receiving,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum CheckSide {
    Team,
    Opponent,
}

/// Something to review.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatCheck {
    pub area: CheckArea,
    /// Whose statistics: the coach's team or the opponent.
    pub side: CheckSide,
    /// The statistic the check is about, as the box score or player line names it.
    pub field: String,
    pub message: String,
}

/// Checks one team's box score on its own.
pub fn check_box_score(side: CheckSide, s: &TeamGameStats) -> Vec<StatCheck> {
    let mut found = Vec::new();
    let mut flag = |field: &str, message: String| {
        found.push(StatCheck {
            area: CheckArea::BoxScore,
            side,
            field: field.into(),
            message,
        });
    };
    if let (Some(total), Some(rush), Some(pass)) = (s.total_offense, s.rush_yards, s.passing_yards)
        && total != rush + pass
    {
        flag(
            "totalOffense",
            format!(
                "Total offense ({total}) is not rushing yards ({rush}) plus passing yards ({pass}), which is {}.",
                rush + pass
            ),
        );
    }
    if let (Some(total), Some(offense), Some(pr), Some(kr)) = (
        s.total_yards,
        s.total_offense,
        s.punt_return_yards,
        s.kick_return_yards,
    ) && total != offense + pr + kr
    {
        flag(
            "totalYards",
            format!(
                "Total yards ({total}) is not total offense ({offense}) plus punt return ({pr}) and kick return yards ({kr}), which is {}.",
                offense + pr + kr
            ),
        );
    }
    if let (Some(total), Some(rushes), Some(passes)) =
        (s.total_plays, s.rush_attempts, s.pass_attempts)
        && total != rushes + passes
    {
        flag(
            "totalPlays",
            format!(
                "Total plays ({total}) is not rushes ({rushes}) plus pass attempts ({passes}), which is {}.",
                rushes + passes
            ),
        );
    }
    if let (Some(total), Some(fumbles), Some(picks)) =
        (s.turnovers, s.fumbles_lost, s.interceptions_thrown)
        && total != fumbles + picks
    {
        flag(
            "turnovers",
            format!(
                "Turnovers ({total}) is not fumbles lost ({fumbles}) plus interceptions ({picks}), which is {}.",
                fumbles + picks
            ),
        );
    }
    found
}

/// Something every player line in a category records, such as yards.
type LineValue<L> = fn(&L) -> Option<i64>;
/// Something a box score records.
type BoxValue = fn(&TeamGameStats) -> Option<i64>;

/// The players' total, or `None` unless every line records the value.
fn total<L>(lines: &[L], value: LineValue<L>) -> Option<i64> {
    if lines.is_empty() {
        return None;
    }
    lines.iter().map(value).sum()
}

fn compare<L>(
    found: &mut Vec<StatCheck>,
    area: CheckArea,
    lines: &[L],
    box_score: &TeamGameStats,
    comparisons: &[(&str, LineValue<L>, BoxValue, &str)],
) {
    for &(field, line_value, box_value, label) in comparisons {
        let (Some(players), Some(team)) = (total(lines, line_value), box_value(box_score)) else {
            continue;
        };
        if players == team {
            continue;
        }
        let hint = if players < team {
            " A player may be missing."
        } else {
            ""
        };
        found.push(StatCheck {
            area,
            side: CheckSide::Team,
            field: field.into(),
            message: format!(
                "The players' {label} add up to {players}, but the box score shows {team}.{hint}"
            ),
        });
    }
}

/// Compares the coach's team's player lines with its box score.
pub fn check_players(
    box_score: &TeamGameStats,
    passing: &[PassingLine],
    rushing: &[RushingLine],
    receiving: &[ReceivingLine],
) -> Vec<StatCheck> {
    let mut found = Vec::new();
    compare(
        &mut found,
        CheckArea::Passing,
        passing,
        box_score,
        &[
            ("yards", |l| l.yards, |b| b.passing_yards, "passing yards"),
            ("tds", |l| l.tds, |b| b.pass_tds, "passing touchdowns"),
            (
                "completions",
                |l| l.completions,
                |b| b.completions,
                "completions",
            ),
            (
                "attempts",
                |l| l.attempts,
                |b| b.pass_attempts,
                "pass attempts",
            ),
            (
                "interceptions",
                |l| l.interceptions,
                |b| b.interceptions_thrown,
                "interceptions",
            ),
        ],
    );
    compare(
        &mut found,
        CheckArea::Rushing,
        rushing,
        box_score,
        &[
            ("yards", |l| l.yards, |b| b.rush_yards, "rushing yards"),
            ("tds", |l| l.tds, |b| b.rush_tds, "rushing touchdowns"),
            ("carries", |l| l.carries, |b| b.rush_attempts, "carries"),
        ],
    );
    compare(
        &mut found,
        CheckArea::Receiving,
        receiving,
        box_score,
        &[
            (
                "yards",
                |l| l.yards,
                |b| b.passing_yards,
                "receiving yards (against passing yards)",
            ),
            (
                "receptions",
                |l| l.receptions,
                |b| b.completions,
                "receptions (against completions)",
            ),
            (
                "tds",
                |l| l.tds,
                |b| b.pass_tds,
                "receiving touchdowns (against passing touchdowns)",
            ),
        ],
    );
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn box_score_parts_must_add_up() {
        let good = TeamGameStats {
            total_offense: Some(412),
            rush_yards: Some(101),
            passing_yards: Some(311),
            total_yards: Some(469),
            punt_return_yards: Some(12),
            kick_return_yards: Some(45),
            total_plays: Some(54),
            rush_attempts: Some(27),
            pass_attempts: Some(27),
            turnovers: Some(1),
            fumbles_lost: Some(0),
            interceptions_thrown: Some(1),
            ..Default::default()
        };
        assert!(check_box_score(CheckSide::Team, &good).is_empty());

        let bad = TeamGameStats {
            total_offense: Some(400),
            turnovers: Some(2),
            ..good
        };
        let found = check_box_score(CheckSide::Opponent, &bad);
        let fields: Vec<&str> = found.iter().map(|c| c.field.as_str()).collect();
        // Total yards is off too, since it is built from total offense.
        assert_eq!(fields, ["totalOffense", "totalYards", "turnovers"]);
        assert_eq!(
            found[0].message,
            "Total offense (400) is not rushing yards (101) plus passing yards (311), which is 412."
        );
        assert_eq!(found[0].side, CheckSide::Opponent);
    }

    #[test]
    fn missing_values_are_not_flagged() {
        let partial = TeamGameStats {
            total_offense: Some(400),
            rush_yards: Some(101),
            ..Default::default()
        };
        assert!(check_box_score(CheckSide::Team, &partial).is_empty());
    }

    #[test]
    fn player_totals_are_compared_with_the_box_score() {
        let box_score = TeamGameStats {
            passing_yards: Some(311),
            completions: Some(24),
            rush_yards: Some(101),
            ..Default::default()
        };
        let passing = [PassingLine {
            yards: Some(311),
            completions: Some(23),
            ..Default::default()
        }];
        let receiving = [
            ReceivingLine {
                yards: Some(144),
                receptions: Some(7),
                ..Default::default()
            },
            ReceivingLine {
                yards: Some(98),
                receptions: None,
                ..Default::default()
            },
        ];
        let found = check_players(&box_score, &passing, &[], &receiving);
        let messages: Vec<&str> = found.iter().map(|c| c.message.as_str()).collect();
        assert_eq!(
            messages,
            [
                "The players' completions add up to 23, but the box score shows 24. A player may be missing.",
                "The players' receiving yards (against passing yards) add up to 242, but the box score shows 311. A player may be missing.",
            ]
        );
        // Receptions are skipped: one line doesn't record them.
        assert_eq!(found[1].area, CheckArea::Receiving);
    }
}
