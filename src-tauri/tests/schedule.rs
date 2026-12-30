//! The season schedule: saving the grid, byes, results, and whose schedule it is.

mod common;

use dynastyiq_lib::database::{dynasties, schedule, seasons, stints, teams};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::*;
use sqlx::SqlitePool;

struct Setup {
    season: i64,
    dynasty: i64,
}

async fn start(pool: &SqlitePool) -> Setup {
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
    Setup { season, dynasty }
}

async fn team(pool: &SqlitePool, dynasty: i64, name: &str) -> i64 {
    teams::find_by_name(pool, dynasty, name)
        .await
        .unwrap()
        .unwrap_or_else(|| panic!("no team {name}"))
        .id
}

fn row(week: i64, opponent: Option<i64>, location: Location) -> ScheduleRowInput {
    ScheduleRowInput {
        week,
        opponent_id: opponent,
        location,
        phase: None,
        name: None,
        team_rank: None,
        opponent_rank: None,
        team_score: None,
        opponent_score: None,
        simulated: false,
    }
}

fn scored(mut row: ScheduleRowInput, ours: i64, theirs: i64) -> ScheduleRowInput {
    row.team_score = Some(ours);
    row.opponent_score = Some(theirs);
    row
}

#[tokio::test]
async fn an_empty_season_is_all_byes_for_the_coachs_team() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let schedule = schedule::get(&t.pool, s.season).await.unwrap();

    assert_eq!(schedule.team.unwrap().school_name, "Maryland");
    assert_eq!(schedule.role, Some(CoachRole::HeadCoach));
    assert_eq!(schedule.weeks.len(), 21);
    assert_eq!(schedule.weeks[20].label, "Bowl Week 4");
    assert!(schedule.weeks.iter().all(|w| w.game.is_none()));
    assert_eq!(schedule.weeks[16].label, "Conference Championship");
    assert_eq!(schedule.weeks[16].kind, WeekKind::ConferenceChampionship);
}

#[tokio::test]
async fn the_grid_saves_games_results_and_byes() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let fcs = team(&t.pool, s.dynasty, "FCS").await;
    let byu = team(&t.pool, s.dynasty, "BYU").await;
    let michigan = team(&t.pool, s.dynasty, "Michigan").await;
    let oregon = team(&t.pool, s.dynasty, "Oregon").await;
    let georgia = team(&t.pool, s.dynasty, "Georgia").await;

    let mut bowl = row(17, Some(oregon), Location::Neutral);
    bowl.name = Some("Rose Bowl".into());
    bowl.phase = Some(GamePhase::Playoff);
    let mut simmed = scored(row(3, Some(michigan), Location::Away), 17, 24);
    simmed.simulated = true;
    simmed.opponent_rank = Some(8);

    let saved = schedule::save(
        &t.pool,
        s.season,
        vec![
            row(0, None, Location::Home),
            scored(row(1, Some(fcs), Location::Home), 52, 3),
            scored(row(2, Some(byu), Location::Home), 31, 28),
            simmed,
            row(4, Some(georgia), Location::Away),
            bowl,
        ],
        None,
    )
    .await
    .unwrap();

    assert_eq!((saved.wins, saved.losses), (2, 1));
    let week = |n: usize| saved.weeks[n].game.clone();
    assert!(week(0).is_none());

    let fcs_game = week(1).unwrap();
    assert_eq!(fcs_game.opponent.school_name, "FCS");
    assert!(!fcs_game.conference_game);
    assert_eq!(fcs_game.outcome, Some(Outcome::Win));

    let at_michigan = week(3).unwrap();
    assert_eq!(at_michigan.location, Location::Away);
    assert_eq!(at_michigan.team_score, Some(17));
    assert_eq!(at_michigan.opponent_score, Some(24));
    assert_eq!(at_michigan.opponent_rank, Some(8));
    assert_eq!(at_michigan.outcome, Some(Outcome::Loss));
    assert!(at_michigan.simulated);
    assert!(at_michigan.conference_game);

    // A game without scores has not been played yet.
    let unplayed = week(4).unwrap();
    assert_eq!(unplayed.outcome, None);
    assert!(!unplayed.conference_game);

    let rose = week(17).unwrap();
    assert_eq!(rose.phase, GamePhase::Playoff);
    assert_eq!(rose.location, Location::Neutral);
    assert_eq!(rose.name.as_deref(), Some("Rose Bowl"));

    // Clearing a week removes its game; other weeks are left alone.
    let saved = schedule::save(&t.pool, s.season, vec![row(4, None, Location::Home)], None)
        .await
        .unwrap();
    assert!(saved.weeks[4].game.is_none());
    assert!(saved.weeks[3].game.is_some());

    // Changing a game keeps it: same id, new result.
    let id = saved.weeks[2].game.as_ref().unwrap().id;
    let saved = schedule::save(
        &t.pool,
        s.season,
        vec![row(2, Some(byu), Location::Home)],
        None,
    )
    .await
    .unwrap();
    let game = saved.weeks[2].game.as_ref().unwrap();
    assert_eq!(game.id, id);
    assert_eq!(game.outcome, None);
    assert_eq!((saved.wins, saved.losses), (1, 1));
}

#[tokio::test]
async fn bad_rows_save_nothing_and_name_the_week() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let byu = team(&t.pool, s.dynasty, "BYU").await;
    let maryland = team(&t.pool, s.dynasty, "Maryland").await;

    let check = |rows: Vec<ScheduleRowInput>| {
        let pool = t.pool.clone();
        async move {
            schedule::save(&pool, s.season, rows, None)
                .await
                .unwrap_err()
        }
    };

    let error = check(vec![
        row(1, Some(byu), Location::Home),
        scored(row(2, Some(byu), Location::Home), 21, 21),
    ])
    .await;
    match error {
        AppError::Validation { field, message } => {
            assert_eq!(field, "week2.opponentScore");
            assert_eq!(
                message,
                "Week 2: college football games cannot end in a tie."
            );
        }
        other => panic!("{other:?}"),
    }

    let mut one_score = row(5, Some(byu), Location::Home);
    one_score.team_score = Some(10);
    assert_eq!(
        check(vec![one_score]).await.to_string(),
        "Week 5: enter both scores, or neither."
    );
    assert_eq!(
        check(vec![row(6, Some(maryland), Location::Home)])
            .await
            .to_string(),
        "Week 6: a team cannot play itself."
    );
    let mut bowl_in_week_3 = row(3, Some(byu), Location::Home);
    bowl_in_week_3.phase = Some(GamePhase::Bowl);
    // The phase follows the week outside the bowl weeks, so this is a regular-season game.
    assert!(
        schedule::save(&t.pool, s.season, vec![bowl_in_week_3], None)
            .await
            .is_ok()
    );
    sqlx::query("DELETE FROM game")
        .execute(&t.pool)
        .await
        .unwrap();

    assert_eq!(
        check(vec![
            row(1, Some(byu), Location::Home),
            row(1, None, Location::Home)
        ])
        .await
        .to_string(),
        "Week 1 is listed twice."
    );
    assert_eq!(
        check(vec![row(21, Some(byu), Location::Home)])
            .await
            .to_string(),
        "Week 21 is not part of the season."
    );

    let schedule = schedule::get(&t.pool, s.season).await.unwrap();
    assert!(schedule.weeks.iter().all(|w| w.game.is_none()));
}

#[tokio::test]
async fn a_game_with_statistics_keeps_them_when_its_opponent_is_fixed() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let maryland = team(&t.pool, s.dynasty, "Maryland").await;
    let byu = team(&t.pool, s.dynasty, "BYU").await;
    let oregon = team(&t.pool, s.dynasty, "Oregon").await;
    let saved = schedule::save(
        &t.pool,
        s.season,
        vec![scored(row(1, Some(byu), Location::Home), 31, 28)],
        None,
    )
    .await
    .unwrap();
    let game = saved.weeks[1].game.as_ref().unwrap().id;
    for (team_id, first_downs) in [(maryland, 22), (byu, 20)] {
        sqlx::query("INSERT INTO game_team_stats (game_id, team_id, first_downs) VALUES (?, ?, ?)")
            .bind(game)
            .bind(team_id)
            .bind(first_downs)
            .execute(&t.pool)
            .await
            .unwrap();
    }
    let schedule = schedule::get(&t.pool, s.season).await.unwrap();
    assert!(schedule.weeks[1].game.as_ref().unwrap().has_stats);

    // BYU was a typo for Oregon: the game, its score, and both box scores stay.
    let saved = schedule::save(
        &t.pool,
        s.season,
        vec![scored(row(1, Some(oregon), Location::Away), 31, 28)],
        None,
    )
    .await
    .unwrap();
    let fixed = saved.weeks[1].game.as_ref().unwrap();
    assert_eq!(fixed.id, game);
    assert_eq!(fixed.opponent.id, oregon);
    assert_eq!(fixed.location, Location::Away);
    assert_eq!(
        (fixed.team_score, fixed.opponent_score),
        (Some(31), Some(28))
    );
    assert!(fixed.has_stats);
    let sides: Vec<(i64, i64)> = sqlx::query_as(
        "SELECT team_id, first_downs FROM game_team_stats WHERE game_id = ? ORDER BY first_downs",
    )
    .bind(game)
    .fetch_all(&t.pool)
    .await
    .unwrap();
    assert_eq!(sides, [(oregon, 20), (maryland, 22)]);
}

#[tokio::test]
async fn removing_a_game_with_statistics_needs_confirming() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let byu = team(&t.pool, s.dynasty, "BYU").await;
    let saved = schedule::save(
        &t.pool,
        s.season,
        vec![scored(row(1, Some(byu), Location::Home), 31, 28)],
        None,
    )
    .await
    .unwrap();
    let game = saved.weeks[1].game.as_ref().unwrap().id;
    sqlx::query("INSERT INTO game_team_stats (game_id, team_id, first_downs) VALUES (?, ?, 20)")
        .bind(game)
        .bind(byu)
        .execute(&t.pool)
        .await
        .unwrap();

    let error = schedule::save(&t.pool, s.season, vec![row(1, None, Location::Home)], None)
        .await
        .unwrap_err();
    assert!(matches!(error, AppError::Conflict(_)));
    assert_eq!(
        error.to_string(),
        "Week 1's game has recorded statistics. Removing it deletes its box score and player stats, so confirm it first."
    );

    // The same opponent can still be edited, for example marked as simulated.
    let mut edit = scored(row(1, Some(byu), Location::Home), 31, 28);
    edit.simulated = true;
    let saved = schedule::save(&t.pool, s.season, vec![edit], None)
        .await
        .unwrap();
    assert!(saved.weeks[1].game.as_ref().unwrap().simulated);

    let saved =
        schedule::save_discarding(&t.pool, s.season, vec![row(1, None, Location::Home)], None)
            .await
            .unwrap();
    assert!(saved.weeks[1].game.is_none());
    let left: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM game_team_stats WHERE game_id = ?")
        .bind(game)
        .fetch_one(&t.pool)
        .await
        .unwrap();
    assert_eq!(left, 0);
}

#[tokio::test]
async fn changing_a_score_with_quarter_scores_needs_confirming_and_clears_them() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let maryland = team(&t.pool, s.dynasty, "Maryland").await;
    let byu = team(&t.pool, s.dynasty, "BYU").await;
    let saved = schedule::save(
        &t.pool,
        s.season,
        vec![scored(row(1, Some(byu), Location::Home), 31, 28)],
        None,
    )
    .await
    .unwrap();
    let game = saved.weeks[1].game.as_ref().unwrap().id;
    for (team_id, points) in [(maryland, [7, 10, 7, 7]), (byu, [7, 7, 7, 7])] {
        for (i, p) in points.into_iter().enumerate() {
            sqlx::query(
                "INSERT INTO game_period_score (game_id, team_id, period, points) VALUES (?, ?, ?, ?)",
            )
            .bind(game)
            .bind(team_id)
            .bind(i as i64 + 1)
            .bind(p)
            .execute(&t.pool)
            .await
            .unwrap();
        }
    }
    let schedule = schedule::get(&t.pool, s.season).await.unwrap();
    assert!(schedule.weeks[1].game.as_ref().unwrap().has_period_scores);

    // Moving the game to a neutral site keeps the score, so the quarters stay.
    let saved = schedule::save(
        &t.pool,
        s.season,
        vec![scored(row(1, Some(byu), Location::Neutral), 31, 28)],
        None,
    )
    .await
    .unwrap();
    assert!(saved.weeks[1].game.as_ref().unwrap().has_period_scores);

    let new_score = scored(row(1, Some(byu), Location::Neutral), 34, 28);
    let error = schedule::save(&t.pool, s.season, vec![new_score.clone()], None)
        .await
        .unwrap_err();
    assert!(matches!(error, AppError::Conflict(_)));

    let saved = schedule::save_discarding(&t.pool, s.season, vec![new_score], None)
        .await
        .unwrap();
    let fixed = saved.weeks[1].game.as_ref().unwrap();
    assert_eq!(
        (fixed.team_score, fixed.opponent_score),
        (Some(34), Some(28))
    );
    assert!(!fixed.has_period_scores);
}

#[tokio::test]
async fn a_coach_who_changes_jobs_keeps_the_old_team_until_the_season_ends() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let coach = dynasties::list_summaries(&t.pool).await.unwrap()[0]
        .coach
        .clone()
        .unwrap();
    let season_2027 = seasons::create(&t.pool, s.dynasty, 2027).await.unwrap();
    let current = stints::current(&t.pool, coach.id).await.unwrap().unwrap();
    // Hired away during the 2026 season; the new job is in place for 2027.
    stints::end(
        &t.pool,
        current.id,
        StintEnd {
            end_season_id: s.season,
            end_week: 10,
            end_reason: StintEndReason::HiredAway,
        },
    )
    .await
    .unwrap();
    let oregon = team(&t.pool, s.dynasty, "Oregon").await;
    stints::create(
        &t.pool,
        coach.id,
        NewCoachingStint {
            team_id: oregon,
            role: CoachRole::HeadCoach,
            start_season_id: s.season,
            start_week: 11,
        },
    )
    .await
    .unwrap();

    let (team_2026, _) = schedule::team_for_season(&t.pool, s.season)
        .await
        .unwrap()
        .unwrap();
    let (team_2027, _) = schedule::team_for_season(&t.pool, season_2027.id)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(team_2026.school_name, "Maryland");
    assert_eq!(team_2027.school_name, "Oregon");
}

#[tokio::test]
async fn the_fcs_opponent_cannot_be_the_coachs_team() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let coach = dynasties::list_summaries(&t.pool).await.unwrap()[0]
        .coach
        .clone()
        .unwrap();
    let fcs = team(&t.pool, s.dynasty, "FCS").await;
    let season_2027 = seasons::create(&t.pool, s.dynasty, 2027).await.unwrap();
    let error = stints::create(
        &t.pool,
        coach.id,
        NewCoachingStint {
            team_id: fcs,
            role: CoachRole::HeadCoach,
            start_season_id: season_2027.id,
            start_week: 0,
        },
    )
    .await
    .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The FCS opponent cannot be the coach's team."
    );
}

#[tokio::test]
async fn a_season_can_skip_week_15_while_it_has_no_game() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let byu = team(&t.pool, s.dynasty, "BYU").await;
    let michigan = team(&t.pool, s.dynasty, "Michigan").await;
    assert!(
        schedule::get(&t.pool, s.season)
            .await
            .unwrap()
            .season
            .has_week_15
    );

    let saved = schedule::save(&t.pool, s.season, vec![], Some(false))
        .await
        .unwrap();
    assert!(!saved.season.has_week_15);
    // The grid still lists the week, so it can be turned back on.
    assert!(saved.weeks.iter().any(|w| w.week == 15));
    // Not given: the setting stays as it was.
    let saved = schedule::save(
        &t.pool,
        s.season,
        vec![row(1, Some(byu), Location::Home)],
        None,
    )
    .await
    .unwrap();
    assert!(!saved.season.has_week_15);

    // A Week 15 game keeps the week.
    let error = schedule::save(
        &t.pool,
        s.season,
        vec![row(15, Some(michigan), Location::Home)],
        Some(false),
    )
    .await
    .unwrap_err();
    assert!(
        matches!(&error, AppError::Validation { field, .. } if field == "week15.opponentId"),
        "{error:?}"
    );
    let saved = schedule::save(
        &t.pool,
        s.season,
        vec![row(15, Some(michigan), Location::Away)],
        Some(true),
    )
    .await
    .unwrap();
    assert!(saved.season.has_week_15);
    let error = schedule::save(&t.pool, s.season, vec![], Some(false))
        .await
        .unwrap_err();
    assert!(matches!(error, AppError::Validation { .. }), "{error:?}");
    // Clearing the game in the same save lets the week go.
    let saved = schedule::save(
        &t.pool,
        s.season,
        vec![row(15, None, Location::Home)],
        Some(false),
    )
    .await
    .unwrap();
    assert!(!saved.season.has_week_15);
}
