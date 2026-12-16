//! The College Football Playoff bracket: 12 seeds and the result of each game.
//!
//! Only seeds and winners are stored. Who plays in each game is worked out from
//! them (see `models::playoff`), so the bracket can never disagree with itself.

use std::collections::HashMap;

use sqlx::{AssertSqlSafe, SqlitePool};

use super::{ownership, same_dynasty};
use crate::error::{AppError, AppResult};
use crate::models::validate::in_range;
use crate::models::{
    BracketGame, BracketImport, BracketTeam, Feeder, Game, GamePhase, GameStatus, PLAYOFF_TEAMS,
    PlayoffResult, PlayoffResultInput, PlayoffRound, PlayoffSeed, feeders,
};

pub async fn seeds(pool: &SqlitePool, season_id: i64) -> AppResult<Vec<PlayoffSeed>> {
    ownership::season(pool, season_id).await?;
    Ok(
        sqlx::query_as("SELECT seed, team_id FROM playoff_seed WHERE season_id = ? ORDER BY seed")
            .bind(season_id)
            .fetch_all(pool)
            .await?,
    )
}

/// Seeds 1-12, each seed and team once, teams of this dynasty.
async fn check_seeds(pool: &SqlitePool, dynasty: i64, new_seeds: &[PlayoffSeed]) -> AppResult<()> {
    for (i, s) in new_seeds.iter().enumerate() {
        in_range("seed", "the seed", s.seed, 1, PLAYOFF_TEAMS)?;
        if new_seeds[..i].iter().any(|o| o.seed == s.seed) {
            return Err(AppError::validation(
                "seed",
                format!("Seed {} is filled in twice.", s.seed),
            ));
        }
        if new_seeds[..i].iter().any(|o| o.team_id == s.team_id) {
            return Err(AppError::validation(
                "teamId",
                format!("A team is seeded twice (at seed {}).", s.seed),
            ));
        }
        same_dynasty(
            dynasty,
            ownership::team(pool, s.team_id).await?,
            "teamId",
            "The team",
        )?;
    }
    Ok(())
}

/// Sets the seeds, replacing earlier ones. Seeds can be filled in a few at a
/// time; they cannot change once a result has been recorded.
pub async fn save_seeds(
    pool: &SqlitePool,
    season_id: i64,
    new_seeds: &[PlayoffSeed],
) -> AppResult<Vec<PlayoffSeed>> {
    let dynasty = ownership::season(pool, season_id).await?;
    check_seeds(pool, dynasty, new_seeds).await?;

    let mut sorted = new_seeds.to_vec();
    sorted.sort_by_key(|s| s.seed);
    if sorted != seeds(pool, season_id).await? && !results(pool, season_id).await?.is_empty() {
        return Err(AppError::Conflict(
            "Clear the playoff results before changing the seeds.".into(),
        ));
    }

    let mut tx = pool.begin().await?;
    sqlx::query("DELETE FROM playoff_seed WHERE season_id = ?")
        .bind(season_id)
        .execute(&mut *tx)
        .await?;
    for s in &sorted {
        sqlx::query("INSERT INTO playoff_seed (season_id, seed, team_id) VALUES (?, ?, ?)")
            .bind(season_id)
            .bind(s.seed)
            .bind(s.team_id)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(sorted)
}

async fn results(pool: &SqlitePool, season_id: i64) -> AppResult<Vec<PlayoffResult>> {
    Ok(
        sqlx::query_as("SELECT * FROM playoff_result WHERE season_id = ?")
            .bind(season_id)
            .fetch_all(pool)
            .await?,
    )
}

/// The whole bracket, all 11 games in order, with the teams known so far.
pub async fn bracket(pool: &SqlitePool, season_id: i64) -> AppResult<Vec<BracketGame>> {
    let seeds = seeds(pool, season_id).await?;
    Ok(build_bracket(&seeds, results(pool, season_id).await?))
}

/// The 11 games from the seeds and results: who plays comes from the seeds and earlier winners.
fn build_bracket(seeds: &[PlayoffSeed], results: Vec<PlayoffResult>) -> Vec<BracketGame> {
    let seeds: HashMap<i64, i64> = seeds.iter().map(|s| (s.seed, s.team_id)).collect();
    let mut results: HashMap<(PlayoffRound, i64), PlayoffResult> = results
        .into_iter()
        .map(|r| ((r.round, r.slot), r))
        .collect();

    let mut games: Vec<BracketGame> = Vec::new();
    for round in PlayoffRound::ALL {
        for slot in 1..=round.games() {
            let sides = feeders(round, slot).expect("every slot in range has feeders");
            let teams = sides.map(|feeder| match feeder {
                Feeder::Seed(seed) => seeds
                    .get(&seed)
                    .map(|&team_id| BracketTeam { team_id, seed }),
                Feeder::WinnerOf(r, s) => {
                    let earlier = games.iter().find(|g| g.round == r && g.slot == s)?;
                    let winner = earlier.result.as_ref()?.winner_team_id;
                    earlier
                        .teams
                        .iter()
                        .flatten()
                        .find(|t| t.team_id == winner)
                        .copied()
                }
            });
            games.push(BracketGame {
                round,
                slot,
                teams,
                result: results.remove(&(round, slot)),
            });
        }
    }
    games
}

/// The game a winner moves on to.
fn next_game(round: PlayoffRound, slot: i64) -> Option<(PlayoffRound, i64)> {
    match round {
        PlayoffRound::FirstRound => Some((PlayoffRound::Quarterfinal, slot)),
        PlayoffRound::Quarterfinal => Some((PlayoffRound::Semifinal, (slot + 1) / 2)),
        PlayoffRound::Semifinal => Some((PlayoffRound::Championship, 1)),
        PlayoffRound::Championship => None,
    }
}

fn find(games: &[BracketGame], round: PlayoffRound, slot: i64) -> AppResult<&BracketGame> {
    games
        .iter()
        .find(|g| g.round == round && g.slot == slot)
        .ok_or_else(|| {
            AppError::validation(
                "slot",
                format!("The {} has games 1 to {}.", round.label(), round.games()),
            )
        })
}

/// Records who won a bracket game. Both teams must be known (seeded, or winners
/// of the earlier games). A linked game must be the user's playoff game between
/// the same two teams, and must agree with the result if it has been played.
pub async fn save_result(
    pool: &SqlitePool,
    season_id: i64,
    round: PlayoffRound,
    slot: i64,
    input: PlayoffResultInput,
) -> AppResult<PlayoffResult> {
    let input = input.validated()?;
    let games = bracket(pool, season_id).await?;
    let game = find(&games, round, slot)?;
    let [Some(a), Some(b)] = game.teams else {
        return Err(AppError::validation(
            "winnerTeamId",
            "Both teams in this game must be known before its result is recorded.",
        ));
    };
    let loser = if input.winner_team_id == a.team_id {
        b
    } else if input.winner_team_id == b.team_id {
        a
    } else {
        return Err(AppError::validation(
            "winnerTeamId",
            "The winner must be one of the two teams in this game.",
        ));
    };

    if let Some(game_id) = input.game_id {
        check_linked_game(
            pool,
            season_id,
            game_id,
            input.winner_team_id,
            loser.team_id,
            &input,
        )
        .await?;
    }

    // Changing the winner would change who plays in the next game.
    if let Some(old) = &game.result
        && old.winner_team_id != input.winner_team_id
        && let Some((next_round, next_slot)) = next_game(round, slot)
        && find(&games, next_round, next_slot)?.result.is_some()
    {
        return Err(AppError::Conflict(format!(
            "Clear the {} result first; it depends on this game's winner.",
            next_round.label()
        )));
    }

    Ok(sqlx::query_as(
        "INSERT INTO playoff_result (season_id, round, slot, winner_team_id, winner_score, loser_score, bowl_name, game_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (season_id, round, slot) DO UPDATE SET
             winner_team_id = excluded.winner_team_id, winner_score = excluded.winner_score,
             loser_score = excluded.loser_score, bowl_name = excluded.bowl_name, game_id = excluded.game_id
         RETURNING *",
    )
    .bind(season_id)
    .bind(round)
    .bind(slot)
    .bind(input.winner_team_id)
    .bind(input.winner_score)
    .bind(input.loser_score)
    .bind(&input.bowl_name)
    .bind(input.game_id)
    .fetch_one(pool)
    .await?)
}

async fn check_linked_game(
    pool: &SqlitePool,
    season_id: i64,
    game_id: i64,
    winner: i64,
    loser: i64,
    input: &PlayoffResultInput,
) -> AppResult<()> {
    let game = super::games::get(pool, game_id).await?;
    let wrong = |message: &str| Err(AppError::validation("gameId", message));
    if game.season_id != season_id || game.phase != GamePhase::Playoff {
        return wrong("The linked game must be a playoff game in this season.");
    }
    let mut teams = [game.home_team_id, game.away_team_id];
    teams.sort();
    let mut expected = [winner, loser];
    expected.sort();
    if teams != expected {
        return wrong("The linked game must be between the same two teams.");
    }
    if game.status == GameStatus::Final {
        let (home, away) = (game.home_score.unwrap_or(0), game.away_score.unwrap_or(0));
        let (w, l) = if game.home_team_id == winner {
            (home, away)
        } else {
            (away, home)
        };
        if w <= l {
            return wrong("The linked game's final score has the other team winning.");
        }
        if input.winner_score.is_some_and(|s| s != w) || input.loser_score.is_some_and(|s| s != l) {
            return wrong("The score does not match the linked game's final score.");
        }
    }
    Ok(())
}

/// Removes a result. A result the next round depends on must be cleared first.
pub async fn clear_result(
    pool: &SqlitePool,
    season_id: i64,
    round: PlayoffRound,
    slot: i64,
) -> AppResult<()> {
    let games = bracket(pool, season_id).await?;
    find(&games, round, slot)?;
    if let Some((next_round, next_slot)) = next_game(round, slot)
        && find(&games, next_round, next_slot)?.result.is_some()
    {
        return Err(AppError::Conflict(format!(
            "Clear the {} result first; it depends on this game's winner.",
            next_round.label()
        )));
    }
    sqlx::query("DELETE FROM playoff_result WHERE season_id = ? AND round = ? AND slot = ?")
        .bind(season_id)
        .bind(round)
        .bind(slot)
        .execute(pool)
        .await?;
    Ok(())
}

/// Removes the whole bracket for a season: seeds and results.
pub async fn clear(pool: &SqlitePool, season_id: i64) -> AppResult<()> {
    let mut tx = pool.begin().await?;
    for table in ["playoff_result", "playoff_seed"] {
        sqlx::query(AssertSqlSafe(format!(
            "DELETE FROM {table} WHERE season_id = ?"
        )))
        .bind(season_id)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(())
}

/// Replaces a season's bracket with one read from the game's CFP Bracket screen
/// and reviewed by the user: seeds and every result at once, or nothing.
///
/// A result keeps the bowl name and linked game it had when its winner is
/// unchanged. Otherwise the coach's own playoff game between the same two teams
/// is linked when there is exactly one, and its scores agree. A linked game with
/// no ranks entered takes both teams' CFP ranks from `ranks`.
pub async fn import(
    pool: &SqlitePool,
    season_id: i64,
    input: BracketImport,
) -> AppResult<Vec<BracketGame>> {
    let dynasty = ownership::season(pool, season_id).await?;
    check_seeds(pool, dynasty, &input.seeds).await?;
    for r in &input.ranks {
        in_range("rank", "the rank", r.rank, 1, 25)?;
    }
    let mut seeds = input.seeds.clone();
    seeds.sort_by_key(|s| s.seed);
    let old: HashMap<(PlayoffRound, i64), PlayoffResult> = results(pool, season_id)
        .await?
        .into_iter()
        .map(|r| ((r.round, r.slot), r))
        .collect();
    let playoff_games: Vec<Game> = super::games::list_for_season(pool, season_id)
        .await?
        .into_iter()
        .filter(|g| g.phase == GamePhase::Playoff)
        .collect();

    // Each result in bracket order, checked against the teams the earlier ones put there.
    let mut wanted = input.results.clone();
    wanted.sort_by_key(|r| (r.round, r.slot));
    let mut saved: Vec<PlayoffResult> = Vec::new();
    for r in wanted {
        let games = build_bracket(&seeds, saved.clone());
        let game = find(&games, r.round, r.slot)?;
        if game.result.is_some() {
            return Err(AppError::validation(
                "results",
                format!("The {} game {} is listed twice.", r.round.label(), r.slot),
            ));
        }
        let field = format!("{}.{}.winnerTeamId", r.round.label(), r.slot);
        let [Some(a), Some(b)] = game.teams else {
            return Err(AppError::validation(
                field,
                format!(
                    "Both teams in the {} game {} must be known before its result is recorded.",
                    r.round.label(),
                    r.slot
                ),
            ));
        };
        let loser = match r.winner_team_id {
            id if id == a.team_id => b.team_id,
            id if id == b.team_id => a.team_id,
            _ => {
                return Err(AppError::validation(
                    field,
                    format!(
                        "The winner of the {} game {} must be one of its two teams.",
                        r.round.label(),
                        r.slot
                    ),
                ));
            }
        };
        let mut result = PlayoffResultInput {
            winner_team_id: r.winner_team_id,
            winner_score: r.winner_score,
            loser_score: r.loser_score,
            ..Default::default()
        }
        .validated()?;
        match old.get(&(r.round, r.slot)) {
            Some(before) if before.winner_team_id == r.winner_team_id => {
                result.bowl_name = before.bowl_name.clone();
                result.game_id = before.game_id;
            }
            _ => {
                let mut between = playoff_games.iter().filter(|g| {
                    let mut teams = [g.home_team_id, g.away_team_id];
                    teams.sort();
                    let mut pair = [r.winner_team_id, loser];
                    pair.sort();
                    teams == pair
                });
                if let (Some(only), None) = (between.next(), between.next()) {
                    let fits = check_linked_game(
                        pool,
                        season_id,
                        only.id,
                        r.winner_team_id,
                        loser,
                        &PlayoffResultInput {
                            game_id: Some(only.id),
                            ..result.clone()
                        },
                    )
                    .await
                    .is_ok();
                    if fits {
                        result.game_id = Some(only.id);
                    }
                }
            }
        }
        saved.push(PlayoffResult {
            season_id,
            round: r.round,
            slot: r.slot,
            winner_team_id: result.winner_team_id,
            winner_score: result.winner_score,
            loser_score: result.loser_score,
            bowl_name: result.bowl_name,
            game_id: result.game_id,
        });
    }

    let rank_of = |team_id: i64| {
        input
            .ranks
            .iter()
            .find(|r| r.team_id == team_id)
            .map(|r| r.rank)
    };
    let mut tx = pool.begin().await?;
    for table in ["playoff_result", "playoff_seed"] {
        sqlx::query(AssertSqlSafe(format!(
            "DELETE FROM {table} WHERE season_id = ?"
        )))
        .bind(season_id)
        .execute(&mut *tx)
        .await?;
    }
    for s in &seeds {
        sqlx::query("INSERT INTO playoff_seed (season_id, seed, team_id) VALUES (?, ?, ?)")
            .bind(season_id)
            .bind(s.seed)
            .bind(s.team_id)
            .execute(&mut *tx)
            .await?;
    }
    for r in &saved {
        sqlx::query(
            "INSERT INTO playoff_result (season_id, round, slot, winner_team_id, winner_score, loser_score, bowl_name, game_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        )
        .bind(season_id)
        .bind(r.round)
        .bind(r.slot)
        .bind(r.winner_team_id)
        .bind(r.winner_score)
        .bind(r.loser_score)
        .bind(&r.bowl_name)
        .bind(r.game_id)
        .execute(&mut *tx)
        .await?;
        if let Some(game) = playoff_games.iter().find(|g| Some(g.id) == r.game_id)
            && game.home_rank.is_none()
            && game.away_rank.is_none()
        {
            sqlx::query("UPDATE game SET home_rank = ?, away_rank = ? WHERE id = ?")
                .bind(rank_of(game.home_team_id))
                .bind(rank_of(game.away_team_id))
                .bind(game.id)
                .execute(&mut *tx)
                .await?;
        }
    }
    tx.commit().await?;
    bracket(pool, season_id).await
}
