//! Top 25s and the playoff bracket read from screenshots: matching schools,
//! saving a poll with its points, and replacing the bracket at once.

mod common;

use PlayoffRound::*;
use common::{game_input, sample};
use dynastyiq_lib::database::{games, imports, playoffs, polls, stints, teams};
use dynastyiq_lib::models::recognized::parse_engine_output;
use dynastyiq_lib::models::*;
use serde_json::json;

const ENGINE_SCHEMA: u64 = dynastyiq_lib::models::recognized::ENGINE_SCHEMA_VERSION;

async fn team(pool: &sqlx::SqlitePool, dynasty_id: i64, name: &str) -> Team {
    teams::create(
        pool,
        dynasty_id,
        TeamInput {
            school_name: name.into(),
            nickname: None,
            abbreviation: None,
            conference: None,
        },
    )
    .await
    .unwrap()
}

async fn coach_maryland(pool: &sqlx::SqlitePool, s: &common::Sample) {
    stints::create(
        pool,
        s.coach.id,
        NewCoachingStint {
            team_id: s.maryland.id,
            role: CoachRole::HeadCoach,
            start_season_id: s.seasons[0].id,
            start_week: 0,
        },
    )
    .await
    .unwrap();
}

fn entry(rank: i64, team_id: i64, points: Option<i64>) -> PollEntry {
    PollEntry {
        rank,
        team_id,
        points,
        first_place_votes: None,
    }
}

#[tokio::test]
async fn names_on_the_top_25_screens_are_matched_to_teams() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let app = teams::create(
        &t.pool,
        s.dynasty.id,
        TeamInput {
            school_name: "Appalachian State".into(),
            nickname: None,
            abbreviation: Some("APP".into()),
            conference: None,
        },
    )
    .await
    .unwrap();
    let output = parse_engine_output(json!({
        "schema_version": ENGINE_SCHEMA,
        "screens": [
            {"file": "media.png", "sha256": null, "screen_type": "poll", "data": {}},
            {"file": "box.png", "sha256": null, "screen_type": "box_score", "data": {}},
            {"file": "bracket.png", "sha256": null, "screen_type": "cfp_bracket",
             "data": {"season": 2027, "champion": "MARYLAND",
                      "seeds": [{"seed": 1, "name": "MARYLAND", "rank": 1, "automatic": true},
                                {"seed": 2, "name": "WAKANDA", "rank": 3, "automatic": false}],
                      "games": []},
             "confidence": {"seeds": [{"seed": 1.0}, {"seed": 0.95}], "games": []}}
        ],
        "box_score": null,
        "polls": [{"poll": "ap", "layout": "table", "final": null, "season": null,
                   "entries": [{"rank": 1, "name": "Maryland (65)", "first_place_votes": null, "points": 1625,
                                "last_week": 3, "record": "16-0"},
                               {"rank": 2, "name": "APP ST.", "first_place_votes": null, "points": 900,
                                "last_week": null, "record": "10-4"},
                               {"rank": 3, "name": "BYU", "first_place_votes": null, "points": 800,
                                "last_week": null, "record": "10-3"}]}]
    }))
    .unwrap();
    let read = imports::recognized_rankings(&t.pool, s.seasons[0].id, output)
        .await
        .unwrap();

    let teams: Vec<Option<i64>> = read.polls[0].entries.iter().map(|e| e.team_id).collect();
    // "Maryland (65)" would have had its votes split off by the engine; here it is not a name.
    assert_eq!(teams, [None, Some(app.id), Some(s.byu.id)]);
    let bracket = read.bracket.unwrap();
    assert_eq!(bracket.champion_team_id, Some(s.maryland.id));
    assert_eq!(bracket.seeds[1].team_id, None);
    assert!(
        bracket
            .issues
            .iter()
            .any(|i| i == "These screens are from 2027, but you are recording 2026.")
    );
    assert_eq!(read.screens[0].problem, None);
    assert_eq!(
        read.screens[1].problem.as_deref(),
        Some("Not a Top 25 or playoff bracket screen.")
    );
}

#[tokio::test]
async fn a_poll_read_from_screenshots_keeps_points_and_turns_the_poll_on() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    coach_maryland(&t.pool, &s).await;
    let season = s.seasons[0].id;
    let mut entries = vec![PollEntry {
        rank: 1,
        team_id: s.oregon.id,
        points: Some(1525),
        first_place_votes: Some(61),
    }];
    entries.push(entry(2, s.maryland.id, Some(1206)));

    // The Coaches poll isn't kept yet; reading it turns it on, with its final Top 25.
    polls::import_release(&t.pool, season, Poll::Coaches, None, &entries, true)
        .await
        .unwrap();
    let tracked = polls::tracked(&t.pool, s.dynasty.id).await.unwrap();
    assert!(tracked.contains(&TrackedPoll {
        poll: Poll::Coaches,
        final_top_25: true
    }));
    let rankings = polls::season_rankings(&t.pool, season).await.unwrap();
    assert_eq!(rankings.releases[0].entries, entries);
    // The final poll records Maryland's final rank.
    let final_rank = rankings
        .team_ranks
        .iter()
        .find(|r| r.poll == Poll::Coaches && r.moment == RankMoment::Final)
        .unwrap();
    assert_eq!(final_rank.rank, Some(2));

    let error = polls::import_release(
        &t.pool,
        season,
        Poll::Ap,
        Some(3),
        &[PollEntry {
            points: Some(-1),
            ..entry(1, s.byu.id, None)
        }],
        false,
    )
    .await
    .unwrap_err();
    assert_eq!(error.to_string(), "The points cannot be negative.");
}

#[tokio::test]
async fn a_final_top_25_without_your_team_makes_it_unranked() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    coach_maryland(&t.pool, &s).await;
    let mut entries = Vec::new();
    for rank in 1..=25 {
        let other = team(&t.pool, s.dynasty.id, &format!("School {rank}")).await;
        entries.push(entry(rank, other.id, None));
    }
    polls::import_release(&t.pool, s.seasons[0].id, Poll::Ap, None, &entries, false)
        .await
        .unwrap();
    let rankings = polls::season_rankings(&t.pool, s.seasons[0].id)
        .await
        .unwrap();
    assert_eq!(rankings.team_ranks.len(), 1);
    assert_eq!(rankings.team_ranks[0].rank, None);
}

#[tokio::test]
async fn a_weekly_poll_fills_the_ranks_of_that_weeks_game_when_none_are_entered() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let season = s.seasons[0].id;
    let week5 = games::create(&t.pool, season, game_input(5, s.maryland.id, s.byu.id))
        .await
        .unwrap();
    let mut ranked = game_input(6, s.oregon.id, s.maryland.id);
    ranked.home_rank = Some(9);
    let week6 = games::create(&t.pool, season, ranked).await.unwrap();

    let entries = [entry(4, s.byu.id, None), entry(9, s.oregon.id, None)];
    let set = polls::import_release(&t.pool, season, Poll::Ap, Some(5), &entries, true)
        .await
        .unwrap();
    assert_eq!(set, [week5.id]);
    let game = games::get(&t.pool, week5.id).await.unwrap();
    assert_eq!((game.home_rank, game.away_rank), (None, Some(4)));

    // A game with ranks entered keeps them.
    let set = polls::import_release(&t.pool, season, Poll::Ap, Some(6), &entries, true)
        .await
        .unwrap();
    assert!(set.is_empty());
    let game = games::get(&t.pool, week6.id).await.unwrap();
    assert_eq!((game.home_rank, game.away_rank), (Some(9), None));
}

/// Twelve teams seeded 1-12 (Maryland is the 3 seed) and the read bracket of sample 9.
async fn bracket_import(pool: &sqlx::SqlitePool, s: &common::Sample) -> (Vec<i64>, BracketImport) {
    let mut ids = Vec::new();
    for seed in 1..=12 {
        ids.push(match seed {
            3 => s.maryland.id,
            8 => s.byu.id,
            _ => team(pool, s.dynasty.id, &format!("Seed {seed}")).await.id,
        });
    }
    let id = |seed: usize| ids[seed - 1];
    let result = |round, slot, winner: usize, scores: (i64, i64)| BracketImportResult {
        round,
        slot,
        winner_team_id: id(winner),
        winner_score: Some(scores.0),
        loser_score: Some(scores.1),
    };
    let input = BracketImport {
        seeds: (1..=12)
            .map(|seed| PlayoffSeed {
                seed,
                team_id: id(seed as usize),
            })
            .collect(),
        // Listed out of order on purpose: the final first.
        results: vec![
            result(Championship, 1, 3, (49, 21)),
            result(FirstRound, 1, 8, (35, 23)),
            result(FirstRound, 2, 5, (30, 28)),
            result(FirstRound, 3, 6, (38, 35)),
            result(FirstRound, 4, 7, (51, 32)),
            result(Quarterfinal, 1, 8, (28, 13)),
            result(Quarterfinal, 2, 5, (38, 30)),
            result(Quarterfinal, 3, 3, (77, 21)),
            result(Quarterfinal, 4, 2, (21, 13)),
            result(Semifinal, 1, 8, (31, 24)),
            result(Semifinal, 2, 3, (72, 21)),
        ],
        ranks: (1..=12)
            .map(|seed| TeamRank {
                team_id: id(seed),
                rank: if seed == 12 { 14 } else { seed as i64 },
            })
            .collect(),
    };
    (ids, input)
}

#[tokio::test]
async fn a_read_bracket_replaces_the_old_one_and_links_your_playoff_game() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let season = s.seasons[0].id;
    let (ids, input) = bracket_import(&t.pool, &s).await;

    // An old, different bracket is replaced.
    playoffs::save_seeds(
        &t.pool,
        season,
        &[PlayoffSeed {
            seed: 1,
            team_id: s.oregon.id,
        }],
    )
    .await
    .unwrap();
    // Maryland's national championship against BYU, already on the schedule, not yet scored.
    let mut final_game = game_input(20, s.maryland.id, s.byu.id);
    final_game.phase = GamePhase::Playoff;
    final_game.neutral_site = true;
    let final_game = games::create(&t.pool, season, final_game).await.unwrap();

    let bracket = playoffs::import(&t.pool, season, input).await.unwrap();
    assert_eq!(bracket.iter().filter(|g| g.result.is_some()).count(), 11);
    let champion = bracket.last().unwrap().result.as_ref().unwrap();
    assert_eq!(champion.winner_team_id, ids[2]);
    assert_eq!(champion.game_id, Some(final_game.id));
    // The linked game had no ranks, so it takes the CFP ranks.
    let game = games::get(&t.pool, final_game.id).await.unwrap();
    assert_eq!((game.home_rank, game.away_rank), (Some(3), Some(8)));
    assert_eq!(playoffs::seeds(&t.pool, season).await.unwrap().len(), 12);
}

#[tokio::test]
async fn a_read_bracket_that_does_not_hold_together_saves_nothing() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let season = s.seasons[0].id;
    let (ids, mut input) = bracket_import(&t.pool, &s).await;
    // The 1 seed can't win the semifinal it never reached.
    input.results[9].winner_team_id = ids[0];
    let error = playoffs::import(&t.pool, season, input).await.unwrap_err();
    assert_eq!(
        error.to_string(),
        "The winner of the semifinal game 1 must be one of its two teams."
    );
    assert_eq!(common::count(&t.pool, "playoff_seed").await, 0);
    assert_eq!(common::count(&t.pool, "playoff_result").await, 0);
}
