//! A game's moments: the records it set and the career highs players reached
//! in it, shown as small corner messages after a save on the game page. Pure,
//! like the records book it reads; `database/game_moments.rs` gathers the data.
//!
//! A record counts only when another game holds a value in that category, so a
//! dynasty's first recorded game doesn't set every record at once. A career
//! high needs another game line of the player's with that statistic, and the
//! value must beat every one of them (a tie isn't a new high). A record by the
//! same player in the same statistic is the bigger news, so it replaces the
//! career high.

use std::collections::BTreeMap;

use serde::Serialize;

use super::dynasty::Team;
use super::records_book::{
    RecordCategory, RecordFormat, RecordPlayer, RecordSeasonData, game_player_stats, records_book,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum MomentKind {
    /// The best value in the coach's whole career, across every school.
    CareerRecord,
    /// The best value at the game's school while the coach was there.
    ProgramRecord,
    /// A player's best single game.
    CareerHigh,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameMoment {
    pub kind: MomentKind,
    /// Tells moments apart, so the page can show only the new ones after a save.
    pub key: String,
    /// The record's name ("Most points scored") or the statistic ("Passing yards").
    pub label: String,
    pub value: f64,
    pub format: RecordFormat,
    /// The value it beat or tied: the old record, or the player's best other game.
    pub previous: Option<f64>,
    /// Shares the record with another game.
    pub tied: bool,
    pub player: Option<RecordPlayer>,
    pub school: Team,
}

/// The moments of game `game_id`, from every season the coach coached (oldest
/// first): career records, then program records, then career highs. Empty when
/// the game isn't a coached game with a final score.
pub fn game_moments(
    game_id: i64,
    seasons: &[RecordSeasonData],
    players: &BTreeMap<i64, RecordPlayer>,
) -> Vec<GameMoment> {
    let Some((season, game)) = seasons.iter().find_map(|s| {
        s.games
            .iter()
            .find(|g| g.game.id == game_id)
            .map(|g| (s, g))
    }) else {
        return Vec::new();
    };
    let school = &season.school;
    let mut schools: Vec<i64> = seasons.iter().map(|s| s.school.id).collect();
    schools.sort_unstable();
    schools.dedup();

    let mut moments = Vec::new();
    if schools.len() > 1 {
        let career = records_book(None, Vec::new(), seasons, players);
        record_moments(
            &career,
            game_id,
            school,
            MomentKind::CareerRecord,
            &mut moments,
        );
    }
    let program: Vec<RecordSeasonData> = seasons
        .iter()
        .filter(|s| s.school.id == school.id)
        .cloned()
        .collect();
    let book = records_book(Some(school.clone()), Vec::new(), &program, players);
    let mut program_moments = Vec::new();
    record_moments(
        &book,
        game_id,
        school,
        MomentKind::ProgramRecord,
        &mut program_moments,
    );
    // A career record is also the program's; say it once.
    program_moments.retain(|m| !moments.iter().any(|c| same_record(c, m)));
    moments.extend(program_moments);

    for player_id in game.player_ids() {
        let Some(player) = players.get(&player_id) else {
            continue;
        };
        for (stat, key, label, format) in game_player_stats() {
            let Some(value) = game.player_value(player_id, stat).filter(|v| *v > 0) else {
                continue;
            };
            let best_other = seasons
                .iter()
                .flat_map(|s| s.games.iter())
                .filter(|g| g.game.id != game_id)
                .filter_map(|g| g.player_value(player_id, stat))
                .max();
            let Some(best_other) = best_other.filter(|best| value > *best) else {
                continue;
            };
            let has_record = moments
                .iter()
                .any(|m| m.key.ends_with(&format!(":playerGame:{key}:{player_id}")));
            if has_record {
                continue;
            }
            moments.push(GameMoment {
                kind: MomentKind::CareerHigh,
                key: format!("careerHigh:{key}:{player_id}"),
                label: label.to_string(),
                value: value as f64,
                format,
                previous: Some(best_other as f64),
                tied: false,
                player: Some(player.clone()),
                school: school.clone(),
            });
        }
    }
    moments
}

fn same_record(a: &GameMoment, b: &GameMoment) -> bool {
    a.key.split_once(':').map(|(_, rest)| rest) == b.key.split_once(':').map(|(_, rest)| rest)
}

/// Single-game records held by this game, from one records book.
fn record_moments(
    book: &super::records_book::RecordsBook,
    game_id: i64,
    school: &Team,
    kind: MomentKind,
    out: &mut Vec<GameMoment>,
) {
    let prefix = match kind {
        MomentKind::CareerRecord => "careerRecord",
        _ => "programRecord",
    };
    for section in book
        .sections
        .iter()
        .filter(|s| s.key == "teamGame" || s.key == "playerGame")
    {
        for category in &section.records {
            add_category(category, section.key, prefix, game_id, school, kind, out);
        }
    }
}

fn add_category(
    category: &RecordCategory,
    section: &str,
    prefix: &str,
    game_id: i64,
    school: &Team,
    kind: MomentKind,
    out: &mut Vec<GameMoment>,
) {
    let in_game =
        |e: &&super::records_book::RecordEntry| e.game.as_ref().is_some_and(|g| g.id == game_id);
    let others: Vec<_> = category.entries.iter().filter(|e| !in_game(e)).collect();
    // Another game has to hold a value, so the first game recorded isn't a record of everything.
    let Some(previous) = others.first() else {
        return;
    };
    let tied = others.iter().any(|e| e.rank == 1);
    for entry in category
        .entries
        .iter()
        .filter(|e| e.rank == 1)
        .filter(|e| in_game(e))
    {
        let player = entry
            .player
            .as_ref()
            .map_or(String::new(), |p| format!(":{}", p.id));
        out.push(GameMoment {
            kind,
            key: format!("{prefix}:{section}:{}{player}", category.key),
            label: category.label.to_string(),
            value: entry.value,
            format: category.format,
            previous: Some(previous.value),
            tied,
            player: entry.player.clone(),
            school: school.clone(),
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::records_book::RecordGameData;
    use crate::models::stats::PassingLine;
    use crate::models::{GamePhase, Location, Outcome, ScheduleGame};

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

    fn game(id: i64, week: i64, points: i64, passing: &[(i64, i64)]) -> RecordGameData {
        RecordGameData {
            game: ScheduleGame {
                id,
                opponent: team(99, "Iowa"),
                location: Location::Home,
                phase: GamePhase::RegularSeason,
                name: None,
                team_rank: None,
                opponent_rank: None,
                team_score: Some(points),
                // Left out, so the margin and points-allowed records stay out of the way.
                opponent_score: None,
                outcome: Some(Outcome::Win),
                simulated: false,
                conference_game: false,
                has_stats: true,
                has_period_scores: false,
                coached: true,
            },
            week,
            week_label: format!("Week {week}"),
            team: None,
            opponent: None,
            passing: passing
                .iter()
                .map(|&(player_id, yards)| PassingLine {
                    player_id,
                    yards: Some(yards),
                    ..Default::default()
                })
                .collect(),
            rushing: Vec::new(),
            receiving: Vec::new(),
        }
    }

    fn season(year: i64, school: Team, games: Vec<RecordGameData>) -> RecordSeasonData {
        RecordSeasonData {
            year,
            school,
            games,
            totals: None,
            player_totals: Vec::new(),
        }
    }

    fn players() -> BTreeMap<i64, RecordPlayer> {
        [1, 2]
            .into_iter()
            .map(|id| {
                (
                    id,
                    RecordPlayer {
                        id,
                        first_name: None,
                        last_name: format!("Player {id}"),
                        position: Some("QB".into()),
                    },
                )
            })
            .collect()
    }

    fn keys(moments: &[GameMoment]) -> Vec<&str> {
        moments.iter().map(|m| m.key.as_str()).collect()
    }

    #[test]
    fn the_first_game_recorded_sets_no_records() {
        let seasons = [season(
            2026,
            team(1, "Maryland"),
            vec![game(10, 1, 42, &[(1, 300)])],
        )];
        assert!(game_moments(10, &seasons, &players()).is_empty());
    }

    #[test]
    fn a_record_replaces_the_career_high_in_the_same_statistic() {
        let seasons = [season(
            2026,
            team(1, "Maryland"),
            vec![
                game(10, 1, 21, &[(1, 250), (2, 400)]),
                game(11, 2, 42, &[(1, 300)]),
            ],
        )];
        let moments = game_moments(11, &seasons, &players());
        // Most points: 42 beats 21. Player 1's 300 is a career high, not a record (400 is).
        assert_eq!(
            keys(&moments),
            ["programRecord:teamGame:points", "careerHigh:passingYards:1"]
        );
        assert_eq!(moments[0].previous, Some(21.0));
        assert_eq!(moments[1].previous, Some(250.0));

        // 400 yards in the first game: a record, so no separate career high.
        let moments = game_moments(10, &seasons, &players());
        assert_eq!(keys(&moments), ["programRecord:playerGame:passingYards:2"]);
    }

    #[test]
    fn a_tie_shares_the_record_but_is_no_new_career_high() {
        let seasons = [season(
            2026,
            team(1, "Maryland"),
            vec![game(10, 1, 42, &[(1, 300)]), game(11, 2, 42, &[(1, 300)])],
        )];
        let moments = game_moments(11, &seasons, &players());
        assert_eq!(
            keys(&moments),
            [
                "programRecord:teamGame:points",
                "programRecord:playerGame:passingYards:1"
            ]
        );
        assert!(moments.iter().all(|m| m.tied));
    }

    #[test]
    fn a_career_record_is_said_once_and_program_records_stay_at_their_school() {
        let seasons = [
            season(2026, team(1, "Maryland"), vec![game(10, 1, 35, &[])]),
            season(
                2027,
                team(2, "Oregon"),
                vec![game(20, 1, 21, &[]), game(21, 2, 49, &[])],
            ),
        ];
        let moments = game_moments(21, &seasons, &players());
        assert_eq!(keys(&moments), ["careerRecord:teamGame:points"]);
        assert_eq!(moments[0].previous, Some(35.0));
        // 21 points: Oregon's record is the later 49 game; nothing to say.
        assert!(game_moments(20, &seasons, &players()).is_empty());
        // A game that isn't coached or saved yet has no moments.
        assert!(game_moments(77, &seasons, &players()).is_empty());
    }
}
