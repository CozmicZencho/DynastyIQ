//! Individual awards: the awards the coach's players won, saved per season.

mod common;

use dynastyiq_lib::database::{dynasties, player_awards, roster, seasons};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::player_awards::PlayerAwardInput;
use dynastyiq_lib::models::*;
use sqlx::SqlitePool;

/// A dynasty at `school`; returns its first season's id.
async fn first_season(pool: &SqlitePool, school: &str) -> i64 {
    let summary = dynasties::start(
        pool,
        StartDynastyInput {
            name: school.into(),
            game_title: None,
            start_year: 2026,
            coach: CoachInput {
                first_name: "Cam".into(),
                last_name: "Cosmic".into(),
                archetype: None,
                notes: None,
            },
            school_name: school.into(),
            role: CoachRole::HeadCoach,
            custom_team: None,
        },
    )
    .await
    .unwrap();
    seasons::list_for_dynasty(pool, summary.dynasty.id)
        .await
        .unwrap()[0]
        .id
}

async fn add_player(pool: &SqlitePool, season: i64, last: &str, position: &str) -> i64 {
    let r = roster::add_new_player(
        pool,
        season,
        PlayerInput {
            first_name: Some("Alex".into()),
            last_name: last.into(),
            position: None,
        },
        RosterEntryInput {
            position: Some(position.into()),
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

fn won(award: &str, player_id: i64) -> PlayerAwardInput {
    PlayerAwardInput {
        award: award.into(),
        player_id,
    }
}

#[tokio::test]
async fn awards_are_empty_until_saved_and_replaced_when_saved_again() {
    let t = common::open().await;
    let season = first_season(&t.pool, "Maryland").await;
    let qb = add_player(&t.pool, season, "Lopez", "QB").await;
    let lb = add_player(&t.pool, season, "Hill", "MIKE").await;

    let empty = player_awards::get(&t.pool, season).await.unwrap();
    assert_eq!(empty.team.unwrap().school_name, "Maryland");
    assert!(empty.awards.is_empty());

    // Saved in any order, listed Heisman first; one player can win several.
    let saved = player_awards::save(
        &t.pool,
        season,
        vec![
            won("butkus", lb),
            won("davey_obrien", qb),
            won("heisman", qb),
        ],
    )
    .await
    .unwrap();
    let listed: Vec<_> = saved
        .awards
        .iter()
        .map(|a| {
            (
                a.award.as_str(),
                a.last_name.as_str(),
                a.position.as_deref(),
            )
        })
        .collect();
    assert_eq!(
        listed,
        [
            ("heisman", "Lopez", Some("QB")),
            ("davey_obrien", "Lopez", Some("QB")),
            ("butkus", "Hill", Some("MIKE")),
        ]
    );
    assert_eq!(saved.awards[0].first_name.as_deref(), Some("Alex"));

    let again = player_awards::save(&t.pool, season, vec![won("heisman", lb)])
        .await
        .unwrap();
    assert_eq!(again.awards.len(), 1);
    assert_eq!(again.awards[0].player_id, lb);
    assert_eq!(player_awards::get(&t.pool, season).await.unwrap(), again);

    let cleared = player_awards::save(&t.pool, season, vec![]).await.unwrap();
    assert!(cleared.awards.is_empty());
}

#[tokio::test]
async fn bad_awards_save_nothing() {
    let t = common::open().await;
    let season = first_season(&t.pool, "Maryland").await;
    let qb = add_player(&t.pool, season, "Lopez", "QB").await;
    player_awards::save(&t.pool, season, vec![won("heisman", qb)])
        .await
        .unwrap();

    let field = |err: AppError| match err {
        AppError::Validation { field, .. } => field,
        other => panic!("not a validation error: {other}"),
    };
    let err = player_awards::save(&t.pool, season, vec![won("maxwell", qb), won("trophy", qb)])
        .await
        .unwrap_err();
    assert_eq!(field(err), "awards.1.award");
    let err = player_awards::save(
        &t.pool,
        season,
        vec![won("maxwell", qb), won("maxwell", qb)],
    )
    .await
    .unwrap_err();
    assert_eq!(field(err), "awards.1.award");

    // A player from another dynasty can't win one of this team's awards.
    let other_season = first_season(&t.pool, "Virginia Tech").await;
    let stranger = add_player(&t.pool, other_season, "Smith", "WR").await;
    let err = player_awards::save(&t.pool, season, vec![won("biletnikoff", stranger)])
        .await
        .unwrap_err();
    assert_eq!(
        err.to_string(),
        "Choose a player on the 2026 roster. Add them to the roster first."
    );
    assert_eq!(field(err), "awards.0.playerId");

    let kept = player_awards::get(&t.pool, season).await.unwrap();
    assert_eq!(kept.awards.len(), 1);
    assert_eq!(kept.awards[0].award, "heisman");
}
