//! Polls: choosing them, team season ranks, and weekly and final Top 25s.

mod common;

use common::sample;
use dynastyiq_lib::database::{dynasties, polls, seasons};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::*;

fn tracked(poll: Poll, final_top_25: bool) -> TrackedPoll {
    TrackedPoll { poll, final_top_25 }
}

fn e(rank: i64, team_id: i64) -> PollEntry {
    PollEntry {
        rank,
        team_id,
        ..Default::default()
    }
}

#[tokio::test]
async fn new_dynasties_keep_the_ap_poll_and_can_choose_others_or_none() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    assert_eq!(
        polls::tracked(&t.pool, s.dynasty.id).await.unwrap(),
        [tracked(Poll::Ap, false)]
    );

    let chosen = polls::set_tracked(
        &t.pool,
        s.dynasty.id,
        &[
            tracked(Poll::Cfp, true),
            tracked(Poll::Ap, false),
            tracked(Poll::Coaches, false),
        ],
    )
    .await
    .unwrap();
    let order: Vec<Poll> = chosen.iter().map(|p| p.poll).collect();
    assert_eq!(order, [Poll::Ap, Poll::Coaches, Poll::Cfp]);

    assert!(
        polls::set_tracked(&t.pool, s.dynasty.id, &[])
            .await
            .unwrap()
            .is_empty()
    );
    let error = polls::set_tracked(
        &t.pool,
        s.dynasty.id,
        &[tracked(Poll::Ap, false), tracked(Poll::Ap, true)],
    )
    .await
    .unwrap_err();
    assert_eq!(error.to_string(), "The AP poll is listed twice.");

    // Deleting the dynasty removes its poll choices.
    dynasties::delete(&t.pool, s.dynasty.id).await.unwrap();
    assert_eq!(common::count(&t.pool, "dynasty_poll").await, 0);
}

#[tokio::test]
async fn a_team_can_be_ranked_unranked_or_not_recorded() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let ts = seasons::save_team_season(
        &t.pool,
        s.maryland.id,
        s.seasons[0].id,
        TeamSeasonInput::default(),
    )
    .await
    .unwrap();

    polls::save_team_rank(&t.pool, ts.id, Poll::Ap, RankMoment::Preseason, None)
        .await
        .unwrap();
    polls::save_team_rank(&t.pool, ts.id, Poll::Ap, RankMoment::Final, Some(7))
        .await
        .unwrap();
    // Saving again replaces the rank.
    polls::save_team_rank(&t.pool, ts.id, Poll::Ap, RankMoment::Final, Some(4))
        .await
        .unwrap();
    let ranks: Vec<(RankMoment, Option<i64>)> = polls::team_ranks(&t.pool, ts.id)
        .await
        .unwrap()
        .iter()
        .map(|r| (r.moment, r.rank))
        .collect();
    assert_eq!(
        ranks,
        [(RankMoment::Preseason, None), (RankMoment::Final, Some(4))]
    );

    polls::clear_team_rank(&t.pool, ts.id, Poll::Ap, RankMoment::Preseason)
        .await
        .unwrap();
    assert_eq!(polls::team_ranks(&t.pool, ts.id).await.unwrap().len(), 1);

    let error = polls::save_team_rank(&t.pool, ts.id, Poll::Ap, RankMoment::Final, Some(26))
        .await
        .unwrap_err();
    assert_eq!(error.to_string(), "The rank must be between 1 and 25.");
    let error = polls::save_team_rank(&t.pool, ts.id, Poll::Coaches, RankMoment::Final, Some(3))
        .await
        .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The Coaches poll is turned off for this dynasty."
    );
}

#[tokio::test]
async fn weekly_top_25s_are_ticked_on_and_can_have_empty_spots() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let season = s.seasons[0].id;

    // Only the teams the user wants to remember.
    polls::save_release(
        &t.pool,
        season,
        Poll::Ap,
        Some(5),
        &[e(3, s.oregon.id), e(14, s.maryland.id)],
    )
    .await
    .unwrap();
    polls::save_release(&t.pool, season, Poll::Ap, Some(1), &[e(20, s.maryland.id)])
        .await
        .unwrap();
    // Saving the same week again replaces it.
    let week5 = polls::save_release(&t.pool, season, Poll::Ap, Some(5), &[e(9, s.maryland.id)])
        .await
        .unwrap();
    assert_eq!(week5.entries, [e(9, s.maryland.id)]);

    let weeks: Vec<Option<i64>> = polls::list_releases(&t.pool, season)
        .await
        .unwrap()
        .iter()
        .map(|r| r.week)
        .collect();
    assert_eq!(weeks, [Some(1), Some(5)]);

    // Unticking the week removes it.
    polls::delete_release(&t.pool, season, Poll::Ap, Some(1))
        .await
        .unwrap();
    assert!(
        polls::get_release(&t.pool, season, Poll::Ap, Some(1))
            .await
            .unwrap()
            .is_none()
    );

    let error = polls::save_release(
        &t.pool,
        season,
        Poll::Ap,
        Some(6),
        &[e(1, s.oregon.id), e(1, s.byu.id)],
    )
    .await
    .unwrap_err();
    assert_eq!(error.to_string(), "Rank 1 is filled in twice.");
    let error = polls::save_release(&t.pool, season, Poll::Ap, Some(21), &[])
        .await
        .unwrap_err();
    assert_eq!(error.to_string(), "The week must be between 0 and 20.");
    let other = sample(&t.pool).await;
    let error = polls::save_release(&t.pool, season, Poll::Ap, Some(6), &[e(1, other.oregon.id)])
        .await
        .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The team belongs to a different dynasty."
    );
}

#[tokio::test]
async fn the_final_top_25_is_optional_and_agrees_with_team_ranks() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let season = s.seasons[0].id;
    let ts = seasons::save_team_season(&t.pool, s.maryland.id, season, TeamSeasonInput::default())
        .await
        .unwrap();

    // Turned off by default.
    let error = polls::save_release(&t.pool, season, Poll::Ap, None, &[e(1, s.oregon.id)])
        .await
        .unwrap_err();
    assert_eq!(
        error.to_string(),
        "Recording the final Top 25 is turned off for the AP poll."
    );
    polls::set_tracked(&t.pool, s.dynasty.id, &[tracked(Poll::Ap, true)])
        .await
        .unwrap();

    polls::save_team_rank(&t.pool, ts.id, Poll::Ap, RankMoment::Final, Some(4))
        .await
        .unwrap();
    assert_eq!(
        conflict(
            polls::save_release(&t.pool, season, Poll::Ap, None, &[e(5, s.maryland.id)]).await
        ),
        "Maryland's final AP poll rank is 4, but the final Top 25 lists Maryland at 5."
    );
    assert_eq!(
        conflict(polls::save_release(&t.pool, season, Poll::Ap, None, &[e(4, s.oregon.id)]).await),
        "Maryland's final AP poll rank is 4, but the final Top 25 lists Oregon at 4."
    );
    let release = polls::save_release(
        &t.pool,
        season,
        Poll::Ap,
        None,
        &[e(1, s.oregon.id), e(4, s.maryland.id)],
    )
    .await
    .unwrap();
    assert_eq!(release.week, None);

    // Changing the team's rank must also agree with the recorded Top 25.
    assert_eq!(
        conflict(polls::save_team_rank(&t.pool, ts.id, Poll::Ap, RankMoment::Final, None).await),
        "Maryland is recorded as unranked in the final AP poll, but the final Top 25 lists Maryland at 4."
    );
    assert_eq!(
        conflict(polls::save_team_rank(&t.pool, ts.id, Poll::Ap, RankMoment::Final, Some(1)).await),
        "Maryland's final AP poll rank is 1, but the final Top 25 lists Maryland at 4."
    );

    // Weekly polls are not checked against the final rank.
    polls::save_release(&t.pool, season, Poll::Ap, Some(10), &[e(1, s.maryland.id)])
        .await
        .unwrap();
}

fn conflict<T: std::fmt::Debug>(result: Result<T, AppError>) -> String {
    match result {
        Err(AppError::Conflict(message)) => message,
        other => panic!("expected a conflict, got {other:?}"),
    }
}
