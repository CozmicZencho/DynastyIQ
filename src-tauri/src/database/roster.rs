//! The coach's team's roster for a season. Players are added as they show up
//! in games; last season's players can be brought back with their next class.

use std::collections::HashSet;

use sqlx::SqlitePool;

use super::{ownership, same_dynasty};
use super::{players, schedule, seasons};
use crate::error::{AppError, AppResult};
use crate::models::{
    PlayerInput, ReturningPlayer, RosterEntryInput, RosterImportRow, SeasonRoster, Team,
    TeamRatings, next_season,
};

/// The roster of the coach's team in a season, and who could return from the year before.
pub async fn get(pool: &SqlitePool, season_id: i64) -> AppResult<SeasonRoster> {
    let season = seasons::get(pool, season_id).await?;
    let Some((team, _)) = schedule::team_for_season(pool, season_id).await? else {
        return Ok(SeasonRoster {
            season,
            team: None,
            players: Vec::new(),
            returning: Vec::new(),
            ratings: TeamRatings::default(),
        });
    };
    let team_season = seasons::get_team_season(pool, team.id, season_id).await?;
    let players = match &team_season {
        Some(ts) => players::roster(pool, ts.id).await?,
        None => Vec::new(),
    };
    let ratings = team_season
        .map(|ts| TeamRatings {
            overall: ts.overall_rating,
            offense: ts.offense_rating,
            defense: ts.defense_rating,
        })
        .unwrap_or_default();
    let returning = returning(pool, &team, season.dynasty_id, season.year, &players).await?;
    Ok(SeasonRoster {
        season,
        team: Some(team),
        players,
        returning,
        ratings,
    })
}

/// Sets the coach's team's overall, offense and defense ratings for a season, as typed:
/// a rating left empty is cleared.
pub async fn save_ratings(
    pool: &SqlitePool,
    season_id: i64,
    ratings: TeamRatings,
) -> AppResult<SeasonRoster> {
    ratings.validate()?;
    let team_season_id = schedule::coach_team_season_id(pool, season_id, "team rating").await?;
    sqlx::query(
        "UPDATE team_season SET overall_rating = ?, offense_rating = ?, defense_rating = ? WHERE id = ?",
    )
    .bind(ratings.overall)
    .bind(ratings.offense)
    .bind(ratings.defense)
    .bind(team_season_id)
    .execute(pool)
    .await?;
    get(pool, season_id).await
}

async fn returning(
    pool: &SqlitePool,
    team: &Team,
    dynasty_id: i64,
    year: i64,
    current: &[crate::models::RosterEntry],
) -> AppResult<Vec<ReturningPlayer>> {
    let last_season: Option<i64> =
        sqlx::query_scalar("SELECT id FROM season WHERE dynasty_id = ? AND year = ?")
            .bind(dynasty_id)
            .bind(year - 1)
            .fetch_optional(pool)
            .await?;
    let Some(last_season) = last_season else {
        return Ok(Vec::new());
    };
    let Some(ts) = seasons::get_team_season(pool, team.id, last_season).await? else {
        return Ok(Vec::new());
    };
    let here: HashSet<i64> = current.iter().map(|e| e.player_id).collect();
    Ok(players::roster(pool, ts.id)
        .await?
        .into_iter()
        .filter(|e| !here.contains(&e.player_id))
        .filter_map(|last_season| {
            next_season(&last_season).map(|suggested| ReturningPlayer {
                last_season,
                suggested,
            })
        })
        .collect())
}

/// Adds a player who is new to the dynasty to the coach's team's roster.
pub async fn add_new_player(
    pool: &SqlitePool,
    season_id: i64,
    player: PlayerInput,
    entry: RosterEntryInput,
) -> AppResult<SeasonRoster> {
    let player = player.validated()?;
    let entry = entry.validated()?;
    let team_season_id = schedule::coach_team_season_id(pool, season_id, "roster").await?;
    let dynasty_id = seasons::get(pool, season_id).await?.dynasty_id;
    let player = players::create(
        pool,
        dynasty_id,
        PlayerInput {
            position: entry.position.clone().or(player.position),
            ..player
        },
    )
    .await?;
    if let Err(error) = players::save_roster_entry(pool, player.id, team_season_id, entry).await {
        players::delete(pool, player.id).await?;
        return Err(error);
    }
    get(pool, season_id).await
}

/// Puts a player already in the dynasty on the roster (a returning player), or
/// changes their entry. The entry must fit the player's other seasons.
pub async fn save_entry(
    pool: &SqlitePool,
    season_id: i64,
    player_id: i64,
    entry: RosterEntryInput,
) -> AppResult<SeasonRoster> {
    let team_season_id = schedule::coach_team_season_id(pool, season_id, "roster").await?;
    players::save_roster_entry(pool, player_id, team_season_id, entry).await?;
    get(pool, season_id).await
}

/// Saves the rows of a roster read from screenshots: new players are added to
/// the dynasty, and players already in it get this season's entry (added, or
/// updated if they are on the roster). Every row is checked first; if any is
/// wrong, nothing is saved and the error names the row (`rows.3.overall`).
/// Saves reviewed rows read from roster screenshots, and the team ratings read with them:
/// a rating that wasn't read (None) keeps what was saved.
pub async fn save_import(
    pool: &SqlitePool,
    season_id: i64,
    rows: Vec<RosterImportRow>,
    ratings: TeamRatings,
) -> AppResult<SeasonRoster> {
    ratings.validate()?;
    let team_season_id = schedule::coach_team_season_id(pool, season_id, "roster").await?;
    let dynasty_id = seasons::get(pool, season_id).await?.dynasty_id;

    let mut checked = Vec::with_capacity(rows.len());
    let mut seen = HashSet::new();
    for (index, row) in rows.into_iter().enumerate() {
        let in_row = |error: AppError, who: &str| match error {
            AppError::Validation { field, message } => {
                AppError::validation(format!("rows.{index}.{field}"), format!("{who}: {message}"))
            }
            AppError::Conflict(message) => {
                AppError::validation(format!("rows.{index}"), format!("{who}: {message}"))
            }
            other => other,
        };
        let entry = row.entry.validated();
        match (row.player_id, row.player) {
            (Some(player_id), _) => {
                let player = players::get(pool, player_id).await?;
                let who = player.last_name.clone();
                let entry = entry.map_err(|e| in_row(e, &who))?;
                same_dynasty(
                    dynasty_id,
                    ownership::player(pool, player_id).await?,
                    "playerId",
                    "The player",
                )?;
                if !seen.insert(player_id) {
                    return Err(in_row(
                        AppError::Conflict("This player is on the list twice.".into()),
                        &who,
                    ));
                }
                players::check_fits_career(pool, player_id, team_season_id, &entry)
                    .await
                    .map_err(|e| in_row(e, &who))?;
                checked.push((Some(player_id), None, entry));
            }
            (None, Some(player)) => {
                let who = player.last_name.trim().to_owned();
                let player = player.validated().map_err(|e| in_row(e, &who))?;
                let entry = entry.map_err(|e| in_row(e, &who))?;
                let player = PlayerInput {
                    position: entry.position.clone().or(player.position),
                    ..player
                };
                checked.push((None, Some(player), entry));
            }
            (None, None) => {
                return Err(AppError::validation(
                    format!("rows.{index}.playerId"),
                    "Choose the player, or add them as a new player.",
                ));
            }
        }
    }

    let mut tx = pool.begin().await?;
    for (player_id, player, entry) in checked {
        let player_id = match (player_id, player) {
            (Some(id), _) => id,
            (None, Some(player)) => {
                sqlx::query_scalar(
                    "INSERT INTO player (dynasty_id, first_name, last_name, position) VALUES (?, ?, ?, ?)
                     RETURNING id",
                )
                .bind(dynasty_id)
                .bind(&player.first_name)
                .bind(&player.last_name)
                .bind(&player.position)
                .fetch_one(&mut *tx)
                .await?
            }
            (None, None) => unreachable!("checked above"),
        };
        players::write_roster_entry(&mut *tx, player_id, team_season_id, &entry).await?;
    }
    if !ratings.is_empty() {
        sqlx::query(
            "UPDATE team_season SET overall_rating = COALESCE(?, overall_rating),
                 offense_rating = COALESCE(?, offense_rating), defense_rating = COALESCE(?, defense_rating)
             WHERE id = ?",
        )
        .bind(ratings.overall)
        .bind(ratings.offense)
        .bind(ratings.defense)
        .bind(team_season_id)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    get(pool, season_id).await
}

/// Changes a player's name.
pub async fn rename_player(
    pool: &SqlitePool,
    season_id: i64,
    player_id: i64,
    input: PlayerInput,
) -> AppResult<SeasonRoster> {
    let current = players::get(pool, player_id).await?;
    players::update(
        pool,
        player_id,
        PlayerInput {
            position: input.position.or(current.position),
            ..input
        },
    )
    .await?;
    get(pool, season_id).await
}

/// Takes a player off a season's roster. A player left with no seasons and no
/// statistics is removed from the dynasty, since nothing else refers to them.
pub async fn remove_entry(pool: &SqlitePool, entry_id: i64) -> AppResult<()> {
    let entry = players::get_roster_entry(pool, entry_id).await?;
    let (season_id, year): (i64, i64) = sqlx::query_as(
        "SELECT s.id, s.year FROM team_season ts JOIN season s ON s.id = ts.season_id WHERE ts.id = ?",
    )
    .bind(entry.team_season_id)
    .fetch_one(pool)
    .await?;
    // Statistics in this season's games are matched to the player through this roster.
    if stat_seasons(pool, entry.player_id)
        .await?
        .contains(&season_id)
    {
        return Err(AppError::Conflict(format!(
            "{} has statistics in {year} games, so they stay on the {year} roster.",
            entry.last_name
        )));
    }
    let has_stats = !stat_seasons(pool, entry.player_id).await?.is_empty();
    let mut tx = pool.begin().await?;
    sqlx::query("DELETE FROM player_season WHERE id = ?")
        .bind(entry_id)
        .execute(&mut *tx)
        .await?;
    if !has_stats {
        sqlx::query(
            "DELETE FROM player WHERE id = ?
             AND NOT EXISTS (SELECT 1 FROM player_season WHERE player_id = player.id)",
        )
        .bind(entry.player_id)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(())
}

/// The seasons in which a player has game statistics.
async fn stat_seasons(pool: &SqlitePool, player_id: i64) -> AppResult<Vec<i64>> {
    Ok(sqlx::query_scalar(
        "SELECT DISTINCT g.season_id FROM game g WHERE g.id IN (
             SELECT game_id FROM player_game_passing WHERE player_id = ?1
             UNION SELECT game_id FROM player_game_rushing WHERE player_id = ?1
             UNION SELECT game_id FROM player_game_receiving WHERE player_id = ?1)",
    )
    .bind(player_id)
    .fetch_all(pool)
    .await?)
}
