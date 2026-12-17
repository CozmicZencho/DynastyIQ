//! What a season's recorded games add up to, and the rule that they may not add
//! up to more than the season totals saved for it.
//!
//! The season totals are the game's own count of the whole season, so every
//! game recorded is part of them: the games' sum can be less (games not
//! recorded yet) but never more. A game that would push a sum past its saved
//! season total is turned away, and so are season totals below what the
//! recorded games already add up to. Values the games don't record (sacks, on
//! the team side) are left out. Nothing here is stored.

use serde_json::{Map, Value};

use super::season_players::SeasonCategory;
use super::season_stats::TeamSeasonStats;
use super::team_trends::{TrendGame, total_yards};
use crate::models::recognized::camel_case;

/// A games' sum past its season total.
#[derive(Debug, Clone, PartialEq)]
pub struct Overage {
    /// The season total's field, in camelCase (`passYards`, `yardsAfterContact`).
    pub field: String,
    /// For messages, in lower case: "passing yards".
    pub label: &'static str,
    /// What the games add up to.
    pub games: f64,
    /// The saved season total.
    pub season: f64,
}

impl Overage {
    /// "3,520 passing yards": the games' sum, for messages.
    pub fn games_text(&self) -> String {
        format!("{} {}", number(self.games), self.label)
    }

    /// The saved season total, for messages.
    pub fn season_text(&self) -> String {
        number(self.season)
    }

    /// Why a game can't be saved, given the season's year.
    pub fn game_message(&self, year: i64) -> String {
        let fix = "Fix this game, or change the season totals on the Season stats page.";
        let what = match self.field.as_str() {
            "long" => format!(
                "This game would make the {} {} yards, longer than the {} in the saved {year} season totals.",
                self.label,
                number(self.games),
                self.season_text()
            ),
            _ => format!(
                "With this game, your recorded {year} games add up to {}, more than the {} in the saved season totals.",
                self.games_text(),
                self.season_text()
            ),
        };
        format!("{what} {fix}")
    }

    /// Why a season total can't be saved.
    pub fn season_message(&self) -> String {
        match self.field.as_str() {
            "long" => format!(
                "A recorded game has a {} of {} yards, so the season's can't be shorter.",
                self.label,
                number(self.games)
            ),
            _ => format!(
                "Your recorded games already add up to {}, so the season total can't be less.",
                self.games_text()
            ),
        }
    }
}

/// 3520 → "3,520"; 4.5 → "4.5".
fn number(value: f64) -> String {
    if value.fract() != 0.0 {
        return format!("{value}");
    }
    let digits = (value.abs() as i64).to_string();
    let mut out = String::new();
    for (i, c) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(c);
    }
    if value < 0.0 { format!("-{out}") } else { out }
}

type Get = fn(&TeamSeasonStats) -> Option<i64>;

/// The team totals the games record, with their labels.
pub const TEAM_SUMS: [(&str, &str, Get); 16] = [
    ("games", "games played", |s| s.games),
    ("points", "points", |s| s.points),
    ("totalYards", "total yards", |s| s.total_yards),
    ("passYards", "passing yards", |s| s.pass_yards),
    ("passTds", "passing touchdowns", |s| s.pass_tds),
    ("rushYards", "rushing yards", |s| s.rush_yards),
    ("rushTds", "rushing touchdowns", |s| s.rush_tds),
    ("firstDowns", "first downs", |s| s.first_downs),
    ("pointsAllowed", "points allowed", |s| s.points_allowed),
    ("yardsAllowed", "yards allowed", |s| s.yards_allowed),
    ("passYardsAllowed", "passing yards allowed", |s| {
        s.pass_yards_allowed
    }),
    ("rushYardsAllowed", "rushing yards allowed", |s| {
        s.rush_yards_allowed
    }),
    ("interceptionsThrown", "interceptions thrown", |s| {
        s.interceptions_thrown
    }),
    ("fumblesLost", "fumbles lost", |s| s.fumbles_lost),
    ("interceptions", "interceptions", |s| s.interceptions),
    ("fumblesRecovered", "fumbles recovered", |s| {
        s.fumbles_recovered
    }),
];

fn add(sum: &mut Option<i64>, value: Option<i64>) {
    if let Some(value) = value {
        *sum = Some(sum.unwrap_or(0) + value);
    }
}

/// What the team's games add up to. `games` counts the games with a final
/// score. A value no game recorded is `None`; sacks are always `None`, because
/// box scores don't record them.
pub fn team_sums(games: &[TrendGame]) -> TeamSeasonStats {
    let mut s = TeamSeasonStats::default();
    for game in games {
        if let (Some(ours), Some(theirs)) = (game.team_score, game.opponent_score) {
            add(&mut s.games, Some(1));
            add(&mut s.points, Some(ours));
            add(&mut s.points_allowed, Some(theirs));
        }
        if let Some(us) = &game.team {
            add(&mut s.total_yards, total_yards(us));
            add(&mut s.pass_yards, us.passing_yards);
            add(&mut s.pass_tds, us.pass_tds);
            add(&mut s.rush_yards, us.rush_yards);
            add(&mut s.rush_tds, us.rush_tds);
            add(&mut s.first_downs, us.first_downs);
            add(&mut s.interceptions_thrown, us.interceptions_thrown);
            add(&mut s.fumbles_lost, us.fumbles_lost);
        }
        if let Some(them) = &game.opponent {
            add(&mut s.yards_allowed, total_yards(them));
            add(&mut s.pass_yards_allowed, them.passing_yards);
            add(&mut s.rush_yards_allowed, them.rush_yards);
            add(&mut s.interceptions, them.interceptions_thrown);
            add(&mut s.fumbles_recovered, them.fumbles_lost);
        }
    }
    s
}

/// Every team total the games add up to more than. Only values both sides
/// have are compared.
pub fn team_overages(saved: &TeamSeasonStats, sums: &TeamSeasonStats) -> Vec<Overage> {
    TEAM_SUMS
        .iter()
        .filter_map(|(field, label, get)| {
            let (season, games) = (get(saved)?, get(sums)?);
            (games > season).then(|| Overage {
                field: (*field).into(),
                label,
                games: games as f64,
                season: season as f64,
            })
        })
        .collect()
}

/// The first team total the games add up to more than, if any.
pub fn team_overage(saved: &TeamSeasonStats, sums: &TeamSeasonStats) -> Option<Overage> {
    team_overages(saved, sums).into_iter().next()
}

/// Like `team_overage`, but only for totals a change made bigger: a game saved
/// with nothing new over a season total is never turned away for an older one.
pub fn team_overage_added(
    saved: &TeamSeasonStats,
    before: &TeamSeasonStats,
    after: &TeamSeasonStats,
) -> Option<Overage> {
    team_overages(saved, after).into_iter().find(|over| {
        let get = TEAM_SUMS
            .iter()
            .find(|(f, _, _)| *f == over.field)
            .map(|(_, _, g)| *g);
        get.and_then(|g| g(before))
            .is_none_or(|b| (b as f64) < over.games)
    })
}

fn number_of(values: &Map<String, Value>, key: &str) -> Option<f64> {
    values.get(key).and_then(Value::as_f64)
}

/// Adds one game line (keyed in camelCase, as a line serializes) to a player's
/// running sum of a category: the summed columns are added, `long` keeps the
/// longest, and `games` counts the lines.
pub fn add_game_line(
    category: &SeasonCategory,
    sum: &mut Map<String, Value>,
    line: &Map<String, Value>,
) {
    let games = number_of(sum, "games").unwrap_or(0.0) + 1.0;
    sum.insert("games".into(), Value::from(games));
    for column in category.from_games {
        let key = camel_case(column);
        let Some(value) = number_of(line, &key) else {
            continue;
        };
        let next = match number_of(sum, &key) {
            Some(before) if *column == "long" => before.max(value),
            Some(before) => before + value,
            None => value,
        };
        sum.insert(key, Value::from(next));
    }
}

/// Every one of a player's season totals in a category that their game lines
/// add up to more than (or, for `long`, beat). `games` is compared too: a
/// player can't have game lines in more games than they played.
pub fn player_overages(
    category: &SeasonCategory,
    saved: &Map<String, Value>,
    sums: &Map<String, Value>,
) -> Vec<Overage> {
    let keys = std::iter::once("games").chain(category.from_games.iter().copied());
    keys.filter_map(|column| player_overage_of(category, column, saved, sums))
        .collect()
}

/// The first of `player_overages`, if any.
pub fn player_overage(
    category: &SeasonCategory,
    saved: &Map<String, Value>,
    sums: &Map<String, Value>,
) -> Option<Overage> {
    player_overages(category, saved, sums).into_iter().next()
}

/// Like `player_overage`, but only for totals a change made bigger.
pub fn player_overage_added(
    category: &SeasonCategory,
    saved: &Map<String, Value>,
    before: &Map<String, Value>,
    after: &Map<String, Value>,
) -> Option<Overage> {
    player_overages(category, saved, after)
        .into_iter()
        .find(|over| number_of(before, &over.field).is_none_or(|b| b < over.games))
}

fn player_overage_of(
    category: &SeasonCategory,
    column: &str,
    saved: &Map<String, Value>,
    sums: &Map<String, Value>,
) -> Option<Overage> {
    let key = camel_case(column);
    let (season, games) = (number_of(saved, &key)?, number_of(sums, &key)?);
    let label = category.columns.iter().find(|c| c.field == column)?.label;
    (games > season).then_some(Overage {
        field: key,
        label,
        games,
        season,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::TeamGameStats;
    use crate::models::season_players::SEASON_CATEGORIES;
    use serde_json::json;

    fn game(ours: i64, theirs: i64, passing: i64) -> TrendGame {
        TrendGame {
            team_score: Some(ours),
            opponent_score: Some(theirs),
            team: Some(TeamGameStats {
                passing_yards: Some(passing),
                rush_yards: Some(100),
                interceptions_thrown: Some(1),
                ..Default::default()
            }),
            opponent: Some(TeamGameStats {
                total_offense: Some(300),
                fumbles_lost: Some(2),
                ..Default::default()
            }),
        }
    }

    #[test]
    fn games_add_up_from_both_sides() {
        let sums = team_sums(&[game(35, 10, 250), game(21, 24, 200), TrendGame::default()]);
        assert_eq!(sums.games, Some(2));
        assert_eq!(sums.points, Some(56));
        assert_eq!(sums.points_allowed, Some(34));
        assert_eq!(sums.pass_yards, Some(450));
        // No total offense on our side: rushing plus passing.
        assert_eq!(sums.total_yards, Some(650));
        assert_eq!(sums.yards_allowed, Some(600));
        assert_eq!(sums.interceptions_thrown, Some(2));
        assert_eq!(sums.fumbles_recovered, Some(4));
        assert_eq!(sums.first_downs, None);
        assert_eq!(sums.sacks, None);
    }

    #[test]
    fn the_games_may_not_add_up_to_more_than_the_season() {
        let sums = team_sums(&[game(35, 10, 250), game(21, 24, 200)]);
        let mut saved = TeamSeasonStats {
            games: Some(12),
            pass_yards: Some(450),
            ..Default::default()
        };
        assert_eq!(team_overage(&saved, &sums), None);
        saved.pass_yards = Some(449);
        let over = team_overage(&saved, &sums).unwrap();
        assert_eq!(over.field, "passYards");
        assert_eq!(over.games_text(), "450 passing yards");
        assert_eq!(over.season_text(), "449");
        // Only a total the change made bigger turns a save away.
        let before = team_sums(&[game(35, 10, 250), game(21, 24, 300)]);
        assert_eq!(team_overage_added(&saved, &before, &sums), None);
        let fewer = team_sums(&[game(35, 10, 250)]);
        assert_eq!(
            team_overage_added(&saved, &fewer, &sums).unwrap().field,
            "passYards"
        );
        // Nothing saved for a value: nothing to compare.
        assert_eq!(team_overage(&TeamSeasonStats::default(), &sums), None);
    }

    #[test]
    fn player_lines_add_up_and_long_is_the_longest() {
        let rushing = &SEASON_CATEGORIES[1];
        let mut sum = Map::new();
        for line in [
            json!({"carries": 20, "yards": 110, "long": 40}),
            json!({"carries": 15, "yards": 60, "long": 22}),
        ] {
            add_game_line(rushing, &mut sum, line.as_object().unwrap());
        }
        assert_eq!(sum.get("games"), Some(&json!(2.0)));
        assert_eq!(sum.get("yards"), Some(&json!(170.0)));
        assert_eq!(sum.get("long"), Some(&json!(40.0)));
        assert_eq!(sum.get("tds"), None);

        let saved = json!({"games": 13, "carries": 221, "yards": 1404, "long": 71});
        assert_eq!(
            player_overage(rushing, saved.as_object().unwrap(), &sum),
            None
        );
        let short = json!({"games": 1, "yards": 1404});
        let over = player_overage(rushing, short.as_object().unwrap(), &sum).unwrap();
        assert_eq!((over.field.as_str(), over.label), ("games", "games played"));
        let before = json!({"games": 2.0, "yards": 180.0})
            .as_object()
            .unwrap()
            .clone();
        assert_eq!(
            player_overage_added(rushing, short.as_object().unwrap(), &before, &sum),
            None
        );
        let longest = json!({"long": 30});
        let over = player_overage(rushing, longest.as_object().unwrap(), &sum).unwrap();
        assert_eq!(over.field, "long");
        assert!(
            over.game_message(2026)
                .starts_with("This game would make the longest run 40 yards, longer than the 30")
        );
        assert_eq!(
            over.season_message(),
            "A recorded game has a longest run of 40 yards, so the season's can't be shorter."
        );
    }

    #[test]
    fn numbers_read_well() {
        assert_eq!(number(3520.0), "3,520");
        assert_eq!(number(-12.0), "-12");
        assert_eq!(number(1_234_567.0), "1,234,567");
        assert_eq!(number(4.5), "4.5");
    }
}
