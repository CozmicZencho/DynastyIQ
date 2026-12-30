//! The coach's team's season: its roster (players added as they show up, returning players) and its ranks.

mod common;

use dynastyiq_lib::database::{
    career, coaches, dynasties, players, roster, schedule, seasons, teams,
};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::*;
use sqlx::SqlitePool;

async fn start(pool: &SqlitePool) -> (i64, i64) {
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
    (
        dynasty,
        seasons::list_for_dynasty(pool, dynasty).await.unwrap()[0].id,
    )
}

fn player(first: &str, last: &str) -> PlayerInput {
    PlayerInput {
        first_name: Some(first.into()),
        last_name: last.into(),
        position: None,
    }
}

fn entry(number: i64, class: ClassYear, redshirting: bool, position: &str) -> RosterEntryInput {
    RosterEntryInput {
        jersey_number: Some(number),
        class_year: Some(class),
        redshirting,
        redshirted: false,
        position: Some(position.into()),
        overall: Some(75),
        ..Default::default()
    }
}

#[tokio::test]
async fn players_are_added_as_they_show_up() {
    let t = common::open().await;
    let (dynasty, season) = start(&t.pool).await;

    let empty = roster::get(&t.pool, season).await.unwrap();
    assert_eq!(empty.team.unwrap().school_name, "Maryland");
    assert!(empty.players.is_empty());

    roster::add_new_player(
        &t.pool,
        season,
        player("Roman", "Hemby"),
        entry(1, ClassYear::Jr, false, "hb"),
    )
    .await
    .unwrap();
    let r = roster::add_new_player(
        &t.pool,
        season,
        player("Malik", "Washington"),
        entry(7, ClassYear::Fr, false, "QB"),
    )
    .await
    .unwrap();
    let names: Vec<(Option<i64>, &str, Option<&str>)> = r
        .players
        .iter()
        .map(|p| (p.jersey_number, p.last_name.as_str(), p.position.as_deref()))
        .collect();
    assert_eq!(
        names,
        [
            (Some(1), "Hemby", Some("HB")),
            (Some(7), "Washington", Some("QB"))
        ]
    );
    // The player record keeps the position as a default.
    let all = players::list_for_dynasty(&t.pool, dynasty).await.unwrap();
    assert_eq!(all[0].position.as_deref(), Some("HB"));

    // A bad entry adds no player.
    let error = roster::add_new_player(
        &t.pool,
        season,
        player("Too", "Many"),
        RosterEntryInput {
            jersey_number: Some(100),
            ..Default::default()
        },
    )
    .await
    .unwrap_err();
    assert!(matches!(error, AppError::Validation { .. }));
    assert_eq!(
        players::list_for_dynasty(&t.pool, dynasty)
            .await
            .unwrap()
            .len(),
        2
    );
}

#[tokio::test]
async fn last_seasons_players_can_return_with_their_next_class() {
    let t = common::open().await;
    let (dynasty, season_2026) = start(&t.pool).await;
    for (first, last, class, redshirting) in [
        ("Malik", "Washington", ClassYear::Fr, true),
        ("Roman", "Hemby", ClassYear::Jr, false),
        ("Old", "Senior", ClassYear::Sr, false),
    ] {
        roster::add_new_player(
            &t.pool,
            season_2026,
            player(first, last),
            entry(1, class, redshirting, "QB"),
        )
        .await
        .unwrap();
    }
    let season_2027 = career::advance_season(&t.pool, dynasty).await.unwrap().id;

    let r = roster::get(&t.pool, season_2027).await.unwrap();
    assert!(r.players.is_empty());
    let returning: Vec<(&str, Option<ClassYear>, bool)> = r
        .returning
        .iter()
        .map(|p| {
            (
                p.last_season.last_name.as_str(),
                p.suggested.class_year,
                p.suggested.redshirted,
            )
        })
        .collect();
    // The senior has no eligibility left.
    assert_eq!(
        returning,
        [
            ("Hemby", Some(ClassYear::Sr), false),
            ("Washington", Some(ClassYear::Fr), true)
        ]
    );

    let washington = &r.returning[1];
    let r = roster::save_entry(
        &t.pool,
        season_2027,
        washington.last_season.player_id,
        washington.suggested.clone(),
    )
    .await
    .unwrap();
    assert_eq!(r.players.len(), 1);
    assert_eq!(r.returning.len(), 1);
    assert_eq!(r.players[0].class_label().as_deref(), Some("FR (RS)"));

    // A class that does not follow from last season is explained.
    let hemby = r.returning[0].last_season.player_id;
    let error = roster::save_entry(
        &t.pool,
        season_2027,
        hemby,
        entry(1, ClassYear::Jr, false, "HB"),
    )
    .await
    .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The player was JR in 2026, so in 2027 the class should be SR."
    );
}

#[tokio::test]
async fn a_coach_without_a_team_has_no_roster() {
    let t = common::open().await;
    let (dynasty, season_2026) = start(&t.pool).await;
    let coach = coaches::list_for_dynasty(&t.pool, dynasty).await.unwrap()[0].clone();
    career::leave_job(
        &t.pool,
        coach.id,
        LeaveJobInput {
            season_id: season_2026,
            week: 20,
            reason: LeaveReason::Retired,
        },
    )
    .await
    .unwrap();
    let season_2027 = career::advance_season(&t.pool, dynasty).await.unwrap().id;

    let r = roster::get(&t.pool, season_2027).await.unwrap();
    assert!(r.team.is_none());
    let error = roster::add_new_player(
        &t.pool,
        season_2027,
        player("Roman", "Hemby"),
        entry(1, ClassYear::Jr, false, "HB"),
    )
    .await
    .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The coach had no team in 2027, so there is no roster to record."
    );
}

#[tokio::test]
async fn removing_a_player_keeps_their_statistics() {
    let t = common::open().await;
    let (dynasty, season) = start(&t.pool).await;
    roster::add_new_player(
        &t.pool,
        season,
        player("Malik", "Washington"),
        entry(7, ClassYear::Fr, false, "QB"),
    )
    .await
    .unwrap();
    let r = roster::add_new_player(
        &t.pool,
        season,
        player("Roman", "Hemby"),
        entry(1, ClassYear::Jr, false, "HB"),
    )
    .await
    .unwrap();
    let (hemby, washington) = (&r.players[0], &r.players[1]);

    // A player added by mistake disappears completely.
    roster::remove_entry(&t.pool, hemby.id).await.unwrap();
    assert_eq!(
        players::list_for_dynasty(&t.pool, dynasty)
            .await
            .unwrap()
            .len(),
        1
    );

    // A player with statistics in this season's games stays on the roster.
    let byu = teams::find_by_name(&t.pool, dynasty, "BYU")
        .await
        .unwrap()
        .unwrap();
    let schedule = schedule::save(
        &t.pool,
        season,
        vec![ScheduleRowInput {
            week: 1,
            opponent_id: Some(byu.id),
            location: Location::Home,
            phase: None,
            name: None,
            team_rank: None,
            opponent_rank: None,
            team_score: Some(31),
            opponent_score: Some(28),
            simulated: false,
        }],
        None,
    )
    .await
    .unwrap();
    let game = schedule.weeks[1].game.as_ref().unwrap();
    sqlx::query("INSERT INTO player_game_passing (game_id, player_id, team_id) VALUES (?, ?, ?)")
        .bind(game.id)
        .bind(washington.player_id)
        .bind(schedule.team.as_ref().unwrap().id)
        .execute(&t.pool)
        .await
        .unwrap();
    let error = roster::remove_entry(&t.pool, washington.id)
        .await
        .unwrap_err();
    assert_eq!(
        error.to_string(),
        "Washington has statistics in 2026 games, so they stay on the 2026 roster."
    );
}

#[tokio::test]
async fn the_rankings_page_shows_the_coachs_team_ranks() {
    use dynastyiq_lib::database::polls;
    let t = common::open().await;
    let (dynasty, season) = start(&t.pool).await;

    let r = polls::season_rankings(&t.pool, season).await.unwrap();
    assert_eq!(r.team.as_ref().unwrap().school_name, "Maryland");
    assert_eq!(r.polls.len(), 1);
    assert!(r.team_ranks.is_empty() && r.releases.is_empty());

    let ts = schedule::coach_team_season_id(&t.pool, season, "rank")
        .await
        .unwrap();
    polls::save_team_rank(&t.pool, ts, Poll::Ap, RankMoment::Final, Some(9))
        .await
        .unwrap();
    let oregon = teams::find_by_name(&t.pool, dynasty, "Oregon")
        .await
        .unwrap()
        .unwrap();
    polls::save_release(
        &t.pool,
        season,
        Poll::Ap,
        Some(16),
        &[PollEntry {
            rank: 1,
            team_id: oregon.id,
            ..Default::default()
        }],
    )
    .await
    .unwrap();

    let r = polls::season_rankings(&t.pool, season).await.unwrap();
    assert_eq!(r.team_ranks.len(), 1);
    assert_eq!(r.team_ranks[0].rank, Some(9));
    assert_eq!(r.releases[0].week, Some(16));
    // The roster and the ranks share the team's season record.
    let again = schedule::coach_team_season_id(&t.pool, season, "roster")
        .await
        .unwrap();
    assert_eq!(again, ts);
}
