//! The team efficiency profile: measures from both box scores of the coach's games.

mod common;

use dynastyiq_lib::database::{dynasties, game_page, schedule, seasons, team_efficiency, teams};
use dynastyiq_lib::models::*;
use sqlx::SqlitePool;

fn row(week: i64, opponent: i64) -> ScheduleRowInput {
    ScheduleRowInput {
        week,
        opponent_id: Some(opponent),
        location: Location::Home,
        phase: None,
        name: None,
        team_rank: None,
        opponent_rank: None,
        team_score: Some(28),
        opponent_score: Some(14),
        simulated: false,
    }
}

/// A Maryland dynasty with home games against BYU (week 1) and Oregon (week 2).
async fn two_games(pool: &SqlitePool) -> (i64, Vec<i64>) {
    let summary = dynasties::start(
        pool,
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
            school_name: "Maryland".into(),
            role: CoachRole::HeadCoach,
            custom_team: None,
        },
    )
    .await
    .unwrap();
    let dynasty = summary.dynasty.id;
    let season = seasons::list_for_dynasty(pool, dynasty).await.unwrap()[0].id;
    let mut opponents = Vec::new();
    for name in ["BYU", "Oregon"] {
        opponents.push(
            teams::find_by_name(pool, dynasty, name)
                .await
                .unwrap()
                .unwrap()
                .id,
        );
    }
    let saved = schedule::save(
        pool,
        season,
        vec![row(1, opponents[0]), row(2, opponents[1])],
        None,
    )
    .await
    .unwrap();
    let games = [1, 2]
        .iter()
        .map(|&w| saved.weeks[w].game.as_ref().unwrap().id)
        .collect();
    (season, games)
}

fn stats(f: impl FnOnce(&mut TeamGameStats)) -> TeamGameStats {
    let mut s = TeamGameStats::default();
    f(&mut s);
    s
}

#[tokio::test]
async fn measures_come_from_both_box_scores_of_the_coachs_games() {
    let t = common::open().await;
    let (season, games) = two_games(&t.pool).await;

    let empty = team_efficiency::get(&t.pool, season).await.unwrap();
    assert_eq!(empty.team.as_ref().unwrap().school_name, "Maryland");
    assert_eq!(
        (empty.year, empty.games, empty.measures.len()),
        (2026, 0, 8)
    );
    assert!(empty.measures.iter().all(|m| m.value.is_none()));
    assert!(empty.by_game.is_empty());

    game_page::save_box_scores(
        &t.pool,
        games[0],
        stats(|s| {
            s.passing_yards = Some(320);
            s.pass_attempts = Some(40);
            s.total_offense = Some(420);
            s.total_plays = Some(70);
            s.turnovers = Some(1);
        }),
        stats(|s| {
            s.rush_yards = Some(120);
            s.rush_attempts = Some(30);
            s.total_offense = Some(250);
            s.total_plays = Some(50);
            s.turnovers = Some(3);
        }),
    )
    .await
    .unwrap();
    // Only the opponent's box score: the game doesn't count.
    game_page::save_box_scores(
        &t.pool,
        games[1],
        TeamGameStats::default(),
        stats(|s| {
            s.rush_yards = Some(300);
            s.rush_attempts = Some(30);
        }),
    )
    .await
    .unwrap();

    let profile = team_efficiency::get(&t.pool, season).await.unwrap();
    assert_eq!(profile.games, 1);
    let find = |key: &str| profile.measures.iter().find(|m| m.key == key).unwrap();
    assert_eq!(find("passing").value, Some(8.0));
    assert_eq!(find("rushDefense").value, Some(4.0));
    assert_eq!(find("rushDefense").games, 1);
    assert_eq!(find("turnovers").value, Some(2.0));
    assert_eq!(find("rushing").value, None);

    // One game in the game charts: the one with the coach's box score, from the coach's side.
    assert_eq!(profile.by_game.len(), 1);
    let game = &profile.by_game[0];
    assert_eq!((game.game_id, game.week), (games[0], 1));
    assert_eq!(game.week_label, "Week 1");
    assert_eq!(game.opponent.school_name, "BYU");
    assert_eq!((game.team_score, game.opponent_score), (Some(28), Some(14)));
    assert_eq!(game.yards_per_play, Some(6.0));
    assert_eq!(game.yards_per_play_allowed, Some(5.0));
    let passing = game.measures.iter().find(|m| m.key == "passing").unwrap();
    assert_eq!((passing.value, passing.games), (Some(8.0), 1));

    // Advanced measures use the final score, from the coach's side and the opponent's.
    let advanced = |key: &str| profile.advanced.iter().find(|m| m.key == key).unwrap();
    assert_eq!(advanced("pointsPerPlay").value, Some(28.0 / 70.0));
    assert_eq!(advanced("pointsPerPlay").allowed, Some(14.0 / 50.0));
    assert_eq!(advanced("yardsPerPoint").value, Some(15.0));
    assert_eq!(advanced("giveawayRate").allowed, Some(6.0));
}
