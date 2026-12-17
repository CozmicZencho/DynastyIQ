//! Rosters across seasons: one team per year, classes, and redshirts.

mod common;

use ClassYear::*;
use common::sample;
use dynastyiq_lib::database::{players, seasons};
use dynastyiq_lib::models::*;

fn entry(class: ClassYear, redshirting: bool, redshirted: bool) -> RosterEntryInput {
    RosterEntryInput {
        class_year: Some(class),
        redshirting,
        redshirted,
        ..Default::default()
    }
}

#[tokio::test]
async fn a_redshirt_freshman_keeps_the_class_the_next_year() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let player = players::create(
        &t.pool,
        s.dynasty.id,
        PlayerInput {
            first_name: Some("R".into()),
            last_name: "Phenix".into(),
            position: Some("QB".into()),
        },
    )
    .await
    .unwrap();
    let mut team_seasons = Vec::new();
    for season in &s.seasons {
        team_seasons.push(
            seasons::save_team_season(
                &t.pool,
                s.maryland.id,
                season.id,
                TeamSeasonInput::default(),
            )
            .await
            .unwrap()
            .id,
        );
    }

    // 2026: freshman, redshirting.
    let first =
        players::save_roster_entry(&t.pool, player.id, team_seasons[0], entry(Fr, true, false))
            .await
            .unwrap();
    assert_eq!(first.class_label().as_deref(), Some("FR"));

    // 2027: a freshman again, now shown as FR (RS). Forgetting the (RS) is caught.
    let error =
        players::save_roster_entry(&t.pool, player.id, team_seasons[1], entry(Fr, false, false))
            .await
            .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The player redshirted in 2026, so in 2027 the class should show (RS)."
    );
    let error =
        players::save_roster_entry(&t.pool, player.id, team_seasons[1], entry(So, false, true))
            .await
            .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The player was FR in 2026, so in 2027 the class should be FR (RS)."
    );
    let second =
        players::save_roster_entry(&t.pool, player.id, team_seasons[1], entry(Fr, false, true))
            .await
            .unwrap();
    assert_eq!(second.class_label().as_deref(), Some("FR (RS)"));

    // 2028: sophomore (RS).
    let error =
        players::save_roster_entry(&t.pool, player.id, team_seasons[2], entry(So, true, false))
            .await
            .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The player already redshirted in 2026. A player can redshirt only once."
    );
    let third =
        players::save_roster_entry(&t.pool, player.id, team_seasons[2], entry(So, false, true))
            .await
            .unwrap();
    assert_eq!(third.class_label().as_deref(), Some("SO (RS)"));

    // Changing an earlier season is checked against the later ones too.
    let error =
        players::save_roster_entry(&t.pool, player.id, team_seasons[0], entry(So, false, false))
            .await
            .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The player was SO in 2026, so in 2027 the class should be SO (RS)."
    );
    // 2026 not marked as the redshirt year is fine: the game can grant a redshirt
    // at the end of a season, so "(RS)" in 2027 is enough.
    players::save_roster_entry(&t.pool, player.id, team_seasons[0], entry(Fr, false, false))
        .await
        .unwrap();

    // Redshirting and already redshirted cannot both be ticked.
    let error =
        players::save_roster_entry(&t.pool, player.id, team_seasons[2], entry(So, true, true))
            .await
            .unwrap_err();
    assert_eq!(
        error.to_string(),
        "A player who has already redshirted cannot redshirt again."
    );
}

#[tokio::test]
async fn a_player_is_on_one_team_per_season() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let player = players::create(
        &t.pool,
        s.dynasty.id,
        PlayerInput {
            first_name: None,
            last_name: "Transfer".into(),
            position: None,
        },
    )
    .await
    .unwrap();
    let maryland = seasons::save_team_season(
        &t.pool,
        s.maryland.id,
        s.seasons[0].id,
        TeamSeasonInput::default(),
    )
    .await
    .unwrap();
    let oregon_same_year = seasons::save_team_season(
        &t.pool,
        s.oregon.id,
        s.seasons[0].id,
        TeamSeasonInput::default(),
    )
    .await
    .unwrap();
    let oregon_next_year = seasons::save_team_season(
        &t.pool,
        s.oregon.id,
        s.seasons[1].id,
        TeamSeasonInput::default(),
    )
    .await
    .unwrap();

    players::save_roster_entry(&t.pool, player.id, maryland.id, entry(So, false, false))
        .await
        .unwrap();
    let error = players::save_roster_entry(
        &t.pool,
        player.id,
        oregon_same_year.id,
        entry(So, false, false),
    )
    .await
    .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The player is already on Maryland's 2026 roster."
    );

    // A transfer the next year keeps counting classes.
    let moved = players::save_roster_entry(
        &t.pool,
        player.id,
        oregon_next_year.id,
        entry(Jr, false, false),
    )
    .await
    .unwrap();
    assert_eq!(moved.class_label().as_deref(), Some("JR"));
}
