//! The game page: scores and both box scores, from the coach's team's side.

mod common;

use dynastyiq_lib::database::{dynasties, game_page, roster, schedule, seasons, teams};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::*;
use sqlx::SqlitePool;

/// A Maryland dynasty with an away game at BYU in week 1. Returns the game id
/// and both team ids.
async fn away_game(pool: &SqlitePool) -> (i64, i64, i64) {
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
    let find = |name: &'static str| async move {
        teams::find_by_name(pool, dynasty, name)
            .await
            .unwrap()
            .unwrap()
            .id
    };
    let (maryland, byu) = (find("Maryland").await, find("BYU").await);
    let saved = schedule::save(
        pool,
        season,
        vec![ScheduleRowInput {
            week: 1,
            opponent_id: Some(byu),
            location: Location::Away,
            phase: None,
            name: None,
            team_rank: None,
            opponent_rank: None,
            team_score: None,
            opponent_score: None,
            simulated: false,
        }],
        None,
    )
    .await
    .unwrap();
    let game = saved.weeks[1].game.as_ref().unwrap().id;
    (game, maryland, byu)
}

#[tokio::test]
async fn the_page_reads_from_the_coachs_side() {
    let t = common::open().await;
    let (game, maryland, byu) = away_game(&t.pool).await;

    let page = game_page::get(&t.pool, game).await.unwrap();
    assert_eq!(page.team.id, maryland);
    assert_eq!(page.game.opponent.id, byu);
    assert_eq!(page.game.location, Location::Away);
    assert_eq!(page.week_label, "Week 1");
    assert_eq!(page.status, GameStatus::Scheduled);
    assert!(page.team_stats.is_none() && page.team_periods.is_empty());
}

#[tokio::test]
async fn scores_are_saved_from_the_coachs_side_with_optional_quarters() {
    let t = common::open().await;
    let (game, maryland, byu) = away_game(&t.pool).await;

    let page = game_page::save_score(
        &t.pool,
        game,
        GameScoreInput {
            team_score: Some(31),
            opponent_score: Some(28),
            overtime_periods: 1,
            team_periods: vec![Some(7), Some(7), Some(7), Some(3), Some(7)],
            opponent_periods: vec![],
            team_rank: Some(5),
            opponent_rank: None,
        },
    )
    .await
    .unwrap();
    assert_eq!(page.game.team_score, Some(31));
    assert_eq!(page.game.outcome, Some(Outcome::Win));
    assert_eq!(page.overtime_periods, 1);
    assert_eq!(page.team_periods.len(), 5);
    assert!(page.team_periods.iter().all(|p| p.team_id == maryland));
    assert!(page.opponent_periods.is_empty());
    // Stored the other way round: Maryland was the away team.
    let stored = dynastyiq_lib::database::games::get(&t.pool, game)
        .await
        .unwrap();
    assert_eq!(
        (stored.home_team_id, stored.home_score, stored.away_score),
        (byu, Some(28), Some(31))
    );
    // So is the rank read from the box score: Maryland's #5 is the away rank.
    assert_eq!((stored.home_rank, stored.away_rank), (None, Some(5)));
    assert_eq!(page.game.team_rank, Some(5));

    // Quarters that don't add up name the right side.
    let error = game_page::save_score(
        &t.pool,
        game,
        GameScoreInput {
            team_score: Some(31),
            opponent_score: Some(28),
            overtime_periods: 0,
            team_periods: vec![Some(7), Some(7), Some(7), Some(7)],
            opponent_periods: vec![],
            ..Default::default()
        },
    )
    .await
    .unwrap_err();
    assert_eq!(
        error.to_string(),
        "Your team's quarter scores add up to 28, but the final score is 31."
    );
    assert!(matches!(error, AppError::Validation { ref field, .. } if field == "teamPeriods"));

    // Clearing both scores marks it unplayed.
    let page = game_page::save_score(&t.pool, game, GameScoreInput::default())
        .await
        .unwrap();
    assert_eq!(page.status, GameStatus::Scheduled);
    assert!(page.team_periods.is_empty());
}

#[tokio::test]
async fn box_scores_save_together_and_empty_ones_are_removed() {
    let t = common::open().await;
    let (game, maryland, byu) = away_game(&t.pool).await;

    let ours = TeamGameStats {
        first_downs: Some(22),
        rush_attempts: Some(27),
        rush_yards: Some(101),
        rush_tds: Some(1),
        time_of_possession_seconds: Some(702),
        ..Default::default()
    };
    let theirs = TeamGameStats {
        first_downs: Some(18),
        ..Default::default()
    };
    let page = game_page::save_box_scores(&t.pool, game, ours.clone(), theirs)
        .await
        .unwrap();
    let saved = page.team_stats.unwrap();
    assert_eq!((saved.team_id, saved.rush_yards), (maryland, Some(101)));
    assert_eq!(page.opponent_stats.unwrap().team_id, byu);
    assert!(page.game.has_stats);

    // An invalid opponent box score saves nothing, and its field says which side.
    let bad = TeamGameStats {
        completions: Some(20),
        pass_attempts: Some(10),
        ..Default::default()
    };
    let error = game_page::save_box_scores(&t.pool, game, TeamGameStats::default(), bad)
        .await
        .unwrap_err();
    let AppError::Validation { field, .. } = error else {
        panic!("{error}")
    };
    assert_eq!(field, "opponent.completions");
    assert!(
        game_page::get(&t.pool, game)
            .await
            .unwrap()
            .team_stats
            .is_some()
    );

    // Emptying the opponent's box score removes it.
    let page = game_page::save_box_scores(&t.pool, game, ours, TeamGameStats::default())
        .await
        .unwrap();
    assert!(page.team_stats.is_some());
    assert!(page.opponent_stats.is_none());
}

async fn add_player(pool: &SqlitePool, game: i64, last: &str, position: &str) -> i64 {
    let season = game_page::get(pool, game).await.unwrap().season.id;
    let r = roster::add_new_player(
        pool,
        season,
        PlayerInput {
            first_name: None,
            last_name: last.into(),
            position: None,
        },
        RosterEntryInput {
            jersey_number: None,
            class_year: None,
            redshirting: false,
            redshirted: false,
            position: Some(position.into()),
            overall: None,
            ..Default::default()
        },
    )
    .await
    .unwrap();
    r.players
        .iter()
        .find(|p| p.last_name == last)
        .unwrap()
        .player_id
}

#[tokio::test]
async fn player_lines_replace_what_was_recorded() {
    let t = common::open().await;
    let (game, maryland, _) = away_game(&t.pool).await;
    let qb = add_player(&t.pool, game, "Washington", "QB").await;
    let hb = add_player(&t.pool, game, "Hemby", "HB").await;

    let page = game_page::get(&t.pool, game).await.unwrap();
    assert_eq!(page.roster.len(), 2);

    let lines = PlayerLinesInput {
        passing: vec![PassingLine {
            player_id: qb,
            completions: Some(18),
            attempts: Some(27),
            yards: Some(233),
            ..Default::default()
        }],
        rushing: vec![
            RushingLine {
                player_id: hb,
                carries: Some(20),
                yards: Some(88),
                ..Default::default()
            },
            RushingLine {
                player_id: qb,
                carries: Some(7),
                yards: Some(13),
                ..Default::default()
            },
        ],
        receiving: vec![],
    };
    let page = game_page::save_player_lines(&t.pool, game, lines)
        .await
        .unwrap();
    assert_eq!(page.passing.len(), 1);
    assert_eq!(page.passing[0].team_id, maryland);
    assert_eq!(page.rushing.len(), 2);
    assert!(page.game.has_stats);

    // Saving again replaces: the QB's run is gone, and an empty line is dropped.
    let lines = PlayerLinesInput {
        rushing: vec![
            RushingLine {
                player_id: hb,
                carries: Some(21),
                ..Default::default()
            },
            RushingLine {
                player_id: qb,
                ..Default::default()
            },
        ],
        ..Default::default()
    };
    let page = game_page::save_player_lines(&t.pool, game, lines)
        .await
        .unwrap();
    assert!(page.passing.is_empty());
    assert_eq!(page.rushing.len(), 1);
    assert_eq!(page.rushing[0].carries, Some(21));
}

#[tokio::test]
async fn player_lines_are_checked_before_anything_is_saved() {
    let t = common::open().await;
    let (game, _, _) = away_game(&t.pool).await;
    let qb = add_player(&t.pool, game, "Washington", "QB").await;
    let first = PlayerLinesInput {
        passing: vec![PassingLine {
            player_id: qb,
            yards: Some(200),
            ..Default::default()
        }],
        ..Default::default()
    };
    game_page::save_player_lines(&t.pool, game, first)
        .await
        .unwrap();

    let field = |input: PlayerLinesInput| async {
        match game_page::save_player_lines(&t.pool, game, input)
            .await
            .unwrap_err()
        {
            AppError::Validation { field, message } => (field, message),
            other => panic!("{other}"),
        }
    };

    let twice = PlayerLinesInput {
        receiving: vec![
            ReceivingLine {
                player_id: qb,
                receptions: Some(1),
                ..Default::default()
            },
            ReceivingLine {
                player_id: qb,
                receptions: Some(2),
                ..Default::default()
            },
        ],
        ..Default::default()
    };
    assert_eq!(
        field(twice).await,
        (
            "receiving.1.playerId".into(),
            "That player already has a receiving line.".into()
        )
    );

    let bad = PlayerLinesInput {
        passing: vec![PassingLine {
            player_id: qb,
            completions: Some(30),
            attempts: Some(20),
            ..Default::default()
        }],
        ..Default::default()
    };
    assert_eq!(field(bad).await.0, "passing.0.completions");

    let stranger = PlayerLinesInput {
        rushing: vec![RushingLine {
            player_id: 9999,
            carries: Some(1),
            ..Default::default()
        }],
        ..Default::default()
    };
    assert_eq!(
        field(stranger).await.1,
        "That player is not on the 2026 roster. Add them to the roster first."
    );

    // Nothing was replaced.
    let page = game_page::get(&t.pool, game).await.unwrap();
    assert_eq!(page.passing[0].yards, Some(200));
}

fn row(week: i64, opponent: i64) -> ScheduleRowInput {
    ScheduleRowInput {
        week,
        opponent_id: Some(opponent),
        location: Location::Neutral,
        phase: None,
        name: None,
        team_rank: None,
        opponent_rank: None,
        team_score: None,
        opponent_score: None,
        simulated: false,
    }
}

#[tokio::test]
async fn statistics_that_dont_agree_are_flagged_not_rejected() {
    let t = common::open().await;
    let (game, _, _) = away_game(&t.pool).await;
    let qb = add_player(&t.pool, game, "Washington", "QB").await;

    let ours = TeamGameStats {
        total_offense: Some(400),
        rush_yards: Some(101),
        passing_yards: Some(311),
        completions: Some(24),
        ..Default::default()
    };
    let page = game_page::save_box_scores(&t.pool, game, ours, TeamGameStats::default())
        .await
        .unwrap();
    assert_eq!(page.checks.len(), 1);
    assert_eq!(page.checks[0].area, CheckArea::BoxScore);
    assert_eq!(page.checks[0].field, "totalOffense");

    let lines = PlayerLinesInput {
        passing: vec![PassingLine {
            player_id: qb,
            yards: Some(311),
            completions: Some(23),
            ..Default::default()
        }],
        ..Default::default()
    };
    let page = game_page::save_player_lines(&t.pool, game, lines)
        .await
        .unwrap();
    let passing: Vec<_> = page
        .checks
        .iter()
        .filter(|c| c.area == CheckArea::Passing)
        .collect();
    assert_eq!(passing.len(), 1);
    assert_eq!(passing[0].field, "completions");
    assert_eq!(passing[0].side, CheckSide::Team);
}

#[tokio::test]
async fn the_page_lists_other_meetings_with_the_opponent() {
    let t = common::open().await;
    let (game, _, byu) = away_game(&t.pool).await;
    let season = game_page::get(&t.pool, game).await.unwrap().season.id;
    // A bowl rematch is fine; only the regular season is once per opponent.
    schedule::save(&t.pool, season, vec![row(18, byu)], None)
        .await
        .unwrap();

    let page = game_page::get(&t.pool, game).await.unwrap();
    assert_eq!(page.meetings.len(), 1);
    assert_eq!(page.meetings[0].year, 2026);
    assert_eq!(page.meetings[0].week_label, "Bowl Week 2");
    assert_eq!(page.meetings[0].team.school_name, "Maryland");
}

#[tokio::test]
async fn an_opponent_is_on_the_regular_season_schedule_once() {
    let t = common::open().await;
    let (game, _, byu) = away_game(&t.pool).await;
    let page = game_page::get(&t.pool, game).await.unwrap();
    let season = page.season.id;

    let error = schedule::save(&t.pool, season, vec![row(5, byu)], None)
        .await
        .unwrap_err();
    let AppError::Validation { field, message } = error else {
        panic!("{error}")
    };
    assert_eq!(field, "week5.opponentId");
    assert_eq!(
        message,
        "BYU is on the regular-season schedule twice (Week 1 and Week 5). Teams meet once in the regular season."
    );

    // Moving the game to another week in the same save is fine.
    let mut moved = vec![row(5, byu)];
    moved.push(ScheduleRowInput {
        opponent_id: None,
        ..row(1, byu)
    });
    schedule::save(&t.pool, season, moved, None).await.unwrap();

    // The generic FCS opponent stands for many schools.
    let fcs = teams::list_for_dynasty(&t.pool, page.season.dynasty_id)
        .await
        .unwrap()
        .into_iter()
        .find(|t| t.fcs)
        .unwrap()
        .id;
    schedule::save(&t.pool, season, vec![row(2, fcs), row(3, fcs)], None)
        .await
        .unwrap();
}
