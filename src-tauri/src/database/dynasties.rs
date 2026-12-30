//! Dynasties. Deleting a dynasty deletes everything in it.

use sqlx::SqlitePool;

use super::{coaches, found, seasons, stints};
use crate::error::{AppError, AppResult};
use crate::models::{
    Coach, CurrentJob, Dynasty, DynastyInput, DynastySummary, FBS_TEAMS, FCS_TEAM_NAME,
    StartDynastyInput,
};

/// Starts a dynasty the way the app does: the dynasty with all 138 FBS teams,
/// the generic FCS opponent, its first season, the coach, and the coach's first job from Week 0.
/// Nothing is saved unless all of it is.
pub async fn start(pool: &SqlitePool, input: StartDynastyInput) -> AppResult<DynastySummary> {
    let input = input.validated()?;
    let mut tx = pool.begin().await?;

    let dynasty: Dynasty = sqlx::query_as(
        "INSERT INTO dynasty (name, game_title, start_year) VALUES (?, ?, ?) RETURNING *",
    )
    .bind(&input.name)
    .bind(&input.game_title)
    .bind(input.start_year)
    .fetch_one(&mut *tx)
    .await?;

    let mut team_id = None;
    for team in FBS_TEAMS {
        let id: i64 = sqlx::query_scalar(
            "INSERT INTO team (dynasty_id, school_name, nickname, abbreviation, conference)
             VALUES (?, ?, ?, ?, ?) RETURNING id",
        )
        .bind(dynasty.id)
        .bind(team.school_name)
        .bind(team.nickname)
        .bind(team.abbreviation)
        .bind(team.conference)
        .fetch_one(&mut *tx)
        .await?;
        if team.school_name == input.school_name {
            team_id = Some(id);
        }
    }
    let team_id = found(team_id, input.school_name.clone())?;
    if let Some(custom) = &input.custom_team {
        super::teams::replace_in(&mut tx, team_id, custom).await?;
    }
    sqlx::query("INSERT INTO team (dynasty_id, school_name, fcs) VALUES (?, ?, 1)")
        .bind(dynasty.id)
        .bind(FCS_TEAM_NAME)
        .execute(&mut *tx)
        .await?;

    let season_id: i64 =
        sqlx::query_scalar("INSERT INTO season (dynasty_id, year) VALUES (?, ?) RETURNING id")
            .bind(dynasty.id)
            .bind(input.start_year)
            .fetch_one(&mut *tx)
            .await?;

    let coach: Coach = sqlx::query_as(
        "INSERT INTO coach (dynasty_id, first_name, last_name, archetype, notes)
         VALUES (?, ?, ?, ?, ?) RETURNING *",
    )
    .bind(dynasty.id)
    .bind(&input.coach.first_name)
    .bind(&input.coach.last_name)
    .bind(&input.coach.archetype)
    .bind(&input.coach.notes)
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query(
        "INSERT INTO coaching_stint (coach_id, team_id, role, start_season_id, start_week)
         VALUES (?, ?, ?, ?, 0)",
    )
    .bind(coach.id)
    .bind(team_id)
    .bind(input.role)
    .bind(season_id)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    log::info!("started dynasty {}", dynasty.id);
    summary(pool, dynasty).await
}

/// What the dynasty list shows about a dynasty.
pub async fn summary(pool: &SqlitePool, dynasty: Dynasty) -> AppResult<DynastySummary> {
    let coach = coaches::list_for_dynasty(pool, dynasty.id)
        .await?
        .into_iter()
        .next();
    let current_job = match &coach {
        Some(coach) => match stints::current(pool, coach.id).await? {
            Some(stint) => Some(CurrentJob {
                team: super::teams::get(pool, stint.team_id).await?,
                role: stint.role,
                since_year: stint.start_year,
            }),
            None => None,
        },
        None => None,
    };
    let seasons = seasons::list_for_dynasty(pool, dynasty.id).await?;
    let record = match &coach {
        Some(coach) => super::career::career(pool, coach.id).await?.record,
        None => Default::default(),
    };
    Ok(DynastySummary {
        record,
        coach,
        current_job,
        season_count: seasons.len() as i64,
        latest_season_year: seasons.last().map(|s| s.year),
        dynasty,
    })
}

/// Summaries of every dynasty, most recently used first.
pub async fn list_summaries(pool: &SqlitePool) -> AppResult<Vec<DynastySummary>> {
    let mut summaries = Vec::new();
    for dynasty in list(pool).await? {
        summaries.push(summary(pool, dynasty).await?);
    }
    Ok(summaries)
}

pub async fn create(pool: &SqlitePool, input: DynastyInput) -> AppResult<Dynasty> {
    let input = input.validated()?;
    Ok(sqlx::query_as(
        "INSERT INTO dynasty (name, game_title, start_year) VALUES (?, ?, ?) RETURNING *",
    )
    .bind(&input.name)
    .bind(&input.game_title)
    .bind(input.start_year)
    .fetch_one(pool)
    .await?)
}

pub async fn get(pool: &SqlitePool, id: i64) -> AppResult<Dynasty> {
    let dynasty = sqlx::query_as("SELECT * FROM dynasty WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?;
    found(dynasty, format!("Dynasty {id}"))
}

/// Most recently changed first.
pub async fn list(pool: &SqlitePool) -> AppResult<Vec<Dynasty>> {
    Ok(
        sqlx::query_as("SELECT * FROM dynasty ORDER BY updated_at DESC, id DESC")
            .fetch_all(pool)
            .await?,
    )
}

pub async fn update(pool: &SqlitePool, id: i64, input: DynastyInput) -> AppResult<Dynasty> {
    let input = input.validated()?;
    let earliest: Option<i64> =
        sqlx::query_scalar("SELECT min(year) FROM season WHERE dynasty_id = ?")
            .bind(id)
            .fetch_one(pool)
            .await?;
    if let Some(year) = earliest.filter(|&y| y < input.start_year) {
        return Err(AppError::validation(
            "startYear",
            format!("The dynasty already has a {year} season, so it cannot start after {year}."),
        ));
    }
    let dynasty = sqlx::query_as(
        "UPDATE dynasty SET name = ?, game_title = ?, start_year = ?,
             updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
         WHERE id = ? RETURNING *",
    )
    .bind(&input.name)
    .bind(&input.game_title)
    .bind(input.start_year)
    .bind(id)
    .fetch_optional(pool)
    .await?;
    found(dynasty, format!("Dynasty {id}"))
}

/// Marks a dynasty as changed, so recently used dynasties list first.
pub async fn touch(pool: &SqlitePool, id: i64) -> AppResult<()> {
    sqlx::query(
        "UPDATE dynasty SET updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?",
    )
    .bind(id)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn delete(pool: &SqlitePool, id: i64) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM dynasty WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found(format!("Dynasty {id}")));
    }
    Ok(())
}
