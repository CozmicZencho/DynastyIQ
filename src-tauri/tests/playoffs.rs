//! The 12-team playoff bracket.

mod common;

use PlayoffRound::*;
use common::{game_input, sample};
use dynastyiq_lib::database::{games, playoffs, teams};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::*;

/// A season with 12 seeded teams. Returns (season id, team id for each seed 1-12).
async fn seeded(pool: &sqlx::SqlitePool) -> (i64, Vec<i64>) {
    let s = sample(pool).await;
    let mut ids = vec![s.maryland.id, s.byu.id, s.oregon.id];
    for name in [
        "Texas",
        "Ohio State",
        "Georgia",
        "Alabama",
        "Miami",
        "Penn State",
        "Notre Dame",
        "Clemson",
        "LSU",
    ] {
        let team = teams::create(
            pool,
            s.dynasty.id,
            TeamInput {
                school_name: name.into(),
                nickname: None,
                abbreviation: None,
                conference: None,
            },
        )
        .await
        .unwrap();
        ids.push(team.id);
    }
    let seeds: Vec<PlayoffSeed> = ids
        .iter()
        .enumerate()
        .map(|(i, &team_id)| PlayoffSeed {
            seed: i as i64 + 1,
            team_id,
        })
        .collect();
    playoffs::save_seeds(pool, s.seasons[0].id, &seeds)
        .await
        .unwrap();
    (s.seasons[0].id, ids)
}

fn won(winner_team_id: i64) -> PlayoffResultInput {
    PlayoffResultInput {
        winner_team_id,
        ..Default::default()
    }
}

fn seeds_of(game: &BracketGame) -> [Option<i64>; 2] {
    game.teams.map(|t| t.map(|t| t.seed))
}

#[tokio::test]
async fn the_bracket_fills_in_as_winners_are_picked() {
    let t = common::open().await;
    let (season, team) = seeded(&t.pool).await;
    let seed = |n: usize| team[n - 1];

    let bracket = playoffs::bracket(&t.pool, season).await.unwrap();
    assert_eq!(bracket.len(), 11);
    assert_eq!(seeds_of(&bracket[0]), [Some(8), Some(9)]);
    // Seeds 1-4 have a bye and wait in the quarterfinals.
    assert_eq!(seeds_of(&bracket[4]), [Some(1), None]);

    // First round: the 9 seed upsets the 8 seed.
    playoffs::save_result(
        &t.pool,
        season,
        FirstRound,
        1,
        PlayoffResultInput {
            winner_team_id: seed(9),
            winner_score: Some(24),
            loser_score: Some(21),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    let bracket = playoffs::bracket(&t.pool, season).await.unwrap();
    assert_eq!(seeds_of(&bracket[4]), [Some(1), Some(9)]);

    // The quarterfinal can't be decided until the other first-round game is played.
    let error = playoffs::save_result(&t.pool, season, Quarterfinal, 2, won(seed(4)))
        .await
        .unwrap_err();
    assert_eq!(
        error.to_string(),
        "Both teams in this game must be known before its result is recorded."
    );

    for (slot, winner) in [(2, 5), (3, 6), (4, 7)] {
        playoffs::save_result(&t.pool, season, FirstRound, slot, won(seed(winner)))
            .await
            .unwrap();
    }
    let quarterfinal = PlayoffResultInput {
        winner_team_id: seed(1),
        bowl_name: Some("Rose Bowl".into()),
        ..Default::default()
    };
    playoffs::save_result(&t.pool, season, Quarterfinal, 1, quarterfinal)
        .await
        .unwrap();
    for (slot, winner) in [(2, 5), (3, 3), (4, 2)] {
        playoffs::save_result(&t.pool, season, Quarterfinal, slot, won(seed(winner)))
            .await
            .unwrap();
    }
    playoffs::save_result(&t.pool, season, Semifinal, 1, won(seed(1)))
        .await
        .unwrap();
    playoffs::save_result(&t.pool, season, Semifinal, 2, won(seed(2)))
        .await
        .unwrap();
    let title = playoffs::save_result(&t.pool, season, Championship, 1, won(seed(1)))
        .await
        .unwrap();
    assert_eq!(title.winner_team_id, seed(1));

    let bracket = playoffs::bracket(&t.pool, season).await.unwrap();
    assert_eq!(seeds_of(&bracket[8]), [Some(1), Some(5)], "semifinal 1");
    assert_eq!(seeds_of(&bracket[10]), [Some(1), Some(2)], "championship");
    assert_eq!(
        bracket[4].result.as_ref().unwrap().bowl_name.as_deref(),
        Some("Rose Bowl")
    );
}

#[tokio::test]
async fn bracket_rules() {
    let t = common::open().await;
    let (season, team) = seeded(&t.pool).await;
    let seed = |n: usize| team[n - 1];

    let error = playoffs::save_result(&t.pool, season, FirstRound, 1, won(seed(1)))
        .await
        .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The winner must be one of the two teams in this game."
    );
    let error = playoffs::save_result(&t.pool, season, Semifinal, 3, won(seed(1)))
        .await
        .unwrap_err();
    assert_eq!(error.to_string(), "The semifinal has games 1 to 2.");

    playoffs::save_result(&t.pool, season, FirstRound, 1, won(seed(8)))
        .await
        .unwrap();
    playoffs::save_result(&t.pool, season, Quarterfinal, 1, won(seed(8)))
        .await
        .unwrap();

    // The quarterfinal depends on the first-round winner.
    assert_eq!(
        conflict(playoffs::save_result(&t.pool, season, FirstRound, 1, won(seed(9))).await),
        "Clear the quarterfinal result first; it depends on this game's winner."
    );
    assert_eq!(
        conflict(playoffs::clear_result(&t.pool, season, FirstRound, 1).await),
        "Clear the quarterfinal result first; it depends on this game's winner."
    );
    // Changing only the score is fine.
    playoffs::save_result(
        &t.pool,
        season,
        FirstRound,
        1,
        PlayoffResultInput {
            winner_team_id: seed(8),
            winner_score: Some(30),
            loser_score: Some(3),
            ..Default::default()
        },
    )
    .await
    .unwrap();

    // Seeds are locked once results exist.
    let mut reseeded = playoffs::seeds(&t.pool, season).await.unwrap();
    reseeded.swap(0, 1);
    reseeded[0].seed = 1;
    reseeded[1].seed = 2;
    assert_eq!(
        conflict(playoffs::save_seeds(&t.pool, season, &reseeded).await),
        "Clear the playoff results before changing the seeds."
    );

    playoffs::clear_result(&t.pool, season, Quarterfinal, 1)
        .await
        .unwrap();
    playoffs::save_result(&t.pool, season, FirstRound, 1, won(seed(9)))
        .await
        .unwrap();

    playoffs::clear(&t.pool, season).await.unwrap();
    assert!(playoffs::seeds(&t.pool, season).await.unwrap().is_empty());
    playoffs::save_seeds(&t.pool, season, &reseeded)
        .await
        .unwrap();

    let error = playoffs::save_seeds(
        &t.pool,
        season,
        &[
            PlayoffSeed {
                seed: 1,
                team_id: seed(1),
            },
            PlayoffSeed {
                seed: 2,
                team_id: seed(1),
            },
        ],
    )
    .await
    .unwrap_err();
    assert_eq!(error.to_string(), "A team is seeded twice (at seed 2).");
    let error = playoffs::save_seeds(
        &t.pool,
        season,
        &[PlayoffSeed {
            seed: 13,
            team_id: seed(1),
        }],
    )
    .await
    .unwrap_err();
    assert_eq!(error.to_string(), "The seed must be between 1 and 12.");
}

#[tokio::test]
async fn the_users_own_playoff_game_links_to_the_bracket() {
    let t = common::open().await;
    let (season, team) = seeded(&t.pool).await;
    let seed = |n: usize| team[n - 1];

    // The user's first-round game: the 8 seed hosts the 9 seed.
    let mut input = game_input(17, seed(8), seed(9));
    input.phase = GamePhase::Playoff;
    let game = games::create(&t.pool, season, input).await.unwrap();
    let quarters = |team_id: i64, points: [i64; 4]| {
        points
            .into_iter()
            .enumerate()
            .map(move |(i, points)| PeriodScore {
                team_id,
                period: i as i64 + 1,
                points,
            })
    };
    games::record_result(
        &t.pool,
        game.id,
        GameResult {
            home_score: 35,
            away_score: 14,
            overtime_periods: 0,
            period_scores: quarters(seed(8), [7, 14, 7, 7])
                .chain(quarters(seed(9), [0, 7, 7, 0]))
                .collect(),
        },
    )
    .await
    .unwrap();

    let linked = |winner: usize, scores: Option<(i64, i64)>| PlayoffResultInput {
        winner_team_id: seed(winner),
        winner_score: scores.map(|s| s.0),
        loser_score: scores.map(|s| s.1),
        game_id: Some(game.id),
        ..Default::default()
    };
    let error = playoffs::save_result(&t.pool, season, FirstRound, 1, linked(9, None))
        .await
        .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The linked game's final score has the other team winning."
    );
    let error = playoffs::save_result(&t.pool, season, FirstRound, 1, linked(8, Some((35, 10))))
        .await
        .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The score does not match the linked game's final score."
    );
    let error = playoffs::save_result(
        &t.pool,
        season,
        FirstRound,
        2,
        PlayoffResultInput {
            game_id: Some(game.id),
            ..won(seed(5))
        },
    )
    .await
    .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The linked game must be between the same two teams."
    );

    let saved = playoffs::save_result(&t.pool, season, FirstRound, 1, linked(8, Some((35, 14))))
        .await
        .unwrap();
    assert_eq!(saved.game_id, Some(game.id));

    // Deleting the game keeps the bracket result, without the link.
    games::delete(&t.pool, game.id).await.unwrap();
    let bracket = playoffs::bracket(&t.pool, season).await.unwrap();
    assert_eq!(bracket[0].result.as_ref().unwrap().game_id, None);
}

fn conflict<T: std::fmt::Debug>(result: Result<T, AppError>) -> String {
    match result {
        Err(AppError::Conflict(message)) => message,
        other => panic!("expected a conflict, got {other:?}"),
    }
}
