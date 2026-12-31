//! Other teams' rosters for a season (the Scouting page), kept apart from the
//! coach's roster: players in `scouted_player`, the team's ratings on its
//! `team_season`. See `models/scouting.rs`.

use std::collections::HashMap;

use sqlx::SqlitePool;

use super::schedule::team_for_season;
use super::{ownership, same_dynasty, seasons, teams};
use crate::error::{AppError, AppResult};
use crate::models::recognized::EngineOutput;
use crate::models::recognized_scouting::{self, RecognizedScouting};
use crate::models::scouting::{
    ScoutedPlayer, ScoutedRoster, ScoutedRosterInput, ScoutedRosterSummary, TeamRatings,
    sort_players,
};
use crate::models::{Team, TeamSeason};

/// The coach's team this season, if any.
async fn coach_team(pool: &SqlitePool, season_id: i64) -> AppResult<Option<Team>> {
    Ok(team_for_season(pool, season_id)
        .await?
        .map(|(team, _)| team))
}

fn ratings_of(team_season: &TeamSeason) -> TeamRatings {
    TeamRatings {
        overall: team_season.overall_rating,
        offense: team_season.offense_rating,
        defense: team_season.defense_rating,
    }
}

/// The teams with a roster or ratings saved for a season, other than the coach's, by name.
pub async fn list(pool: &SqlitePool, season_id: i64) -> AppResult<Vec<ScoutedRosterSummary>> {
    seasons::get(pool, season_id).await?;
    let coach = coach_team(pool, season_id).await?;
    let rows: Vec<(i64, i64)> = sqlx::query_as(
        "SELECT ts.team_id, (SELECT count(*) FROM scouted_player p WHERE p.team_season_id = ts.id)
         FROM team_season ts JOIN team t ON t.id = ts.team_id
         WHERE ts.season_id = ?
           AND (EXISTS (SELECT 1 FROM scouted_player p WHERE p.team_season_id = ts.id)
                OR ts.overall_rating IS NOT NULL OR ts.offense_rating IS NOT NULL
                OR ts.defense_rating IS NOT NULL)
         ORDER BY t.school_name COLLATE NOCASE",
    )
    .bind(season_id)
    .fetch_all(pool)
    .await?;
    let mut summaries = Vec::with_capacity(rows.len());
    for (team_id, players) in rows {
        if coach.as_ref().is_some_and(|c| c.id == team_id) {
            continue;
        }
        let team = teams::get(pool, team_id).await?;
        let Some(team_season) = seasons::get_team_season(pool, team_id, season_id).await? else {
            continue;
        };
        summaries.push(ScoutedRosterSummary {
            team,
            ratings: ratings_of(&team_season),
            players,
        });
    }
    Ok(summaries)
}

/// A team's roster for a season; empty when nothing is saved.
pub async fn get(pool: &SqlitePool, season_id: i64, team_id: i64) -> AppResult<ScoutedRoster> {
    let dynasty = ownership::season(pool, season_id).await?;
    same_dynasty(
        dynasty,
        ownership::team(pool, team_id).await?,
        "teamId",
        "The team",
    )?;
    let team = teams::get(pool, team_id).await?;
    let mut roster = ScoutedRoster {
        season_id,
        team,
        ratings: TeamRatings::default(),
        players: Vec::new(),
    };
    if let Some(team_season) = seasons::get_team_season(pool, team_id, season_id).await? {
        roster.ratings = ratings_of(&team_season);
        roster.players = sqlx::query_as(
            "SELECT name, class_year, redshirted, redshirting, position, overall
             FROM scouted_player WHERE team_season_id = ?",
        )
        .bind(team_season.id)
        .fetch_all(pool)
        .await?;
        sort_players(&mut roster.players);
    }
    Ok(roster)
}

/// Checks that a team's roster can be kept for scouting: same dynasty, not the
/// coach's own team (its roster is on the Roster page), not the FCS opponent.
async fn check_team(pool: &SqlitePool, season_id: i64, team_id: i64) -> AppResult<Team> {
    let dynasty = ownership::season(pool, season_id).await?;
    same_dynasty(
        dynasty,
        ownership::team(pool, team_id).await?,
        "teamId",
        "The team",
    )?;
    let year = seasons::get(pool, season_id).await?.year;
    // With the conference it was in that season.
    let team = teams::get_in_year(pool, team_id, year).await?;
    if team.fcs {
        return Err(AppError::validation(
            "teamId",
            "The FCS opponent stands for every FCS school, so it has no roster to keep.",
        ));
    }
    if coach_team(pool, season_id)
        .await?
        .is_some_and(|c| c.id == team_id)
    {
        return Err(AppError::validation(
            "teamId",
            format!(
                "{} is your team this season. Its roster is on the Roster page.",
                team.school_name
            ),
        ));
    }
    Ok(team)
}

/// Saves a team's roster for a season, replacing the one saved before, with
/// the team's ratings. Every player is checked first (`players.N.field`).
pub async fn save(
    pool: &SqlitePool,
    season_id: i64,
    team_id: i64,
    input: ScoutedRosterInput,
) -> AppResult<ScoutedRoster> {
    let input = input.validated()?;
    let team = check_team(pool, season_id, team_id).await?;

    let mut tx = pool.begin().await?;
    let team_season_id: i64 = sqlx::query_scalar(
        "INSERT INTO team_season (team_id, season_id, conference, overall_rating, offense_rating, defense_rating)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (team_id, season_id) DO UPDATE SET
             overall_rating = excluded.overall_rating, offense_rating = excluded.offense_rating,
             defense_rating = excluded.defense_rating
         RETURNING id",
    )
    .bind(team_id)
    .bind(season_id)
    .bind(&team.conference)
    .bind(input.ratings.overall)
    .bind(input.ratings.offense)
    .bind(input.ratings.defense)
    .fetch_one(&mut *tx)
    .await?;
    sqlx::query("DELETE FROM scouted_player WHERE team_season_id = ?")
        .bind(team_season_id)
        .execute(&mut *tx)
        .await?;
    for player in &input.players {
        insert_player(&mut tx, team_season_id, player).await?;
    }
    tx.commit().await?;
    get(pool, season_id, team_id).await
}

async fn insert_player(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    team_season_id: i64,
    player: &ScoutedPlayer,
) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO scouted_player (team_season_id, name, class_year, redshirted, redshirting, position, overall)
         VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(team_season_id)
    .bind(&player.name)
    .bind(player.class_year)
    .bind(player.redshirted)
    .bind(player.redshirting)
    .bind(&player.position)
    .bind(player.overall)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

/// Removes a team's roster and ratings for a season.
pub async fn delete(pool: &SqlitePool, season_id: i64, team_id: i64) -> AppResult<()> {
    check_team(pool, season_id, team_id).await?;
    let Some(team_season) = seasons::get_team_season(pool, team_id, season_id).await? else {
        return Ok(());
    };
    let mut tx = pool.begin().await?;
    sqlx::query("DELETE FROM scouted_player WHERE team_season_id = ?")
        .bind(team_season.id)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "UPDATE team_season SET overall_rating = NULL, offense_rating = NULL, defense_rating = NULL
         WHERE id = ?",
    )
    .bind(team_season.id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}

/// Roster screenshots of other teams, grouped by team and matched to the
/// dynasty's teams, for the Scouting page to review. Saves nothing.
pub async fn recognized(
    pool: &SqlitePool,
    season_id: i64,
    output: EngineOutput,
) -> AppResult<RecognizedScouting> {
    let season = seasons::get(pool, season_id).await?;
    let coach = coach_team(pool, season_id).await?;
    let mut teams_by_name = HashMap::new();
    for screen in &output.screens {
        if let Some(name) = screen.team_shown()
            && !teams_by_name.contains_key(name)
        {
            let found = teams::find_read_name(pool, season.dynasty_id, name)
                .await?
                .filter(|t| !t.fcs);
            teams_by_name.insert(name.to_owned(), found);
        }
    }
    Ok(recognized_scouting::scouting_rosters(
        &output.screens,
        coach.as_ref(),
        &teams_by_name,
    ))
}
