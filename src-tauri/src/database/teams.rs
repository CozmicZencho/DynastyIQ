//! Teams and the other names the game uses for them.

use sqlx::{SqliteConnection, SqlitePool};

use super::{found, ownership};
use crate::error::{AppError, AppResult};
use crate::models::validate::required_text;
use crate::models::{
    ConferenceChange, ConferenceHistory, ConferenceMoveInput, CustomTeamInput, FCS_TEAM_NAME, Team,
    TeamAlias, TeamConference, TeamInput, find_fbs_team,
};

pub async fn create(pool: &SqlitePool, dynasty_id: i64, input: TeamInput) -> AppResult<Team> {
    let input = input.validated()?;
    ownership::dynasty(pool, dynasty_id).await?;
    sqlx::query_as(
        "INSERT INTO team (dynasty_id, school_name, nickname, abbreviation, conference)
         VALUES (?, ?, ?, ?, ?) RETURNING *",
    )
    .bind(dynasty_id)
    .bind(&input.school_name)
    .bind(&input.nickname)
    .bind(&input.abbreviation)
    .bind(&input.conference)
    .fetch_one(pool)
    .await
    .map_err(|e| duplicate_school(e, &input.school_name))
}

pub async fn get(pool: &SqlitePool, id: i64) -> AppResult<Team> {
    let team = sqlx::query_as("SELECT * FROM team WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?;
    found(team, format!("Team {id}"))
}

pub async fn list_for_dynasty(pool: &SqlitePool, dynasty_id: i64) -> AppResult<Vec<Team>> {
    Ok(sqlx::query_as(
        "SELECT * FROM team WHERE dynasty_id = ? ORDER BY school_name COLLATE NOCASE",
    )
    .bind(dynasty_id)
    .fetch_all(pool)
    .await?)
}

/// Changes a team's names and conference. A new conference counts from the
/// dynasty's latest season on (see `move_conference`); earlier seasons keep theirs.
/// The generic FCS opponent has no conference.
pub async fn update(pool: &SqlitePool, id: i64, input: TeamInput) -> AppResult<Team> {
    let input = input.validated()?;
    let current = get(pool, id).await?;
    if input.conference.is_some() && current.fcs {
        return Err(no_fcs_conference());
    }
    let team: Option<Team> = sqlx::query_as(
        "UPDATE team SET school_name = ?, nickname = ?, abbreviation = ? WHERE id = ? RETURNING *",
    )
    .bind(&input.school_name)
    .bind(&input.nickname)
    .bind(&input.abbreviation)
    .bind(id)
    .fetch_optional(pool)
    .await
    .map_err(|e| duplicate_school(e, &input.school_name))?;
    let team = found(team, format!("Team {id}"))?;
    if input.conference == team.conference {
        return Ok(team);
    }
    let from_year: i64 = sqlx::query_scalar(
        "SELECT COALESCE((SELECT max(year) FROM season WHERE dynasty_id = d.id), d.start_year)
         FROM dynasty d WHERE d.id = ?",
    )
    .bind(team.dynasty_id)
    .fetch_one(pool)
    .await?;
    move_conference(
        pool,
        id,
        ConferenceMoveInput {
            from_year,
            conference: input.conference,
        },
    )
    .await?;
    get(pool, id).await
}

/// Adds a school to a dynasty, in a conference from a season on (the
/// dynasty's start when `from_year` is None). Before that season it had no
/// FBS conference.
pub async fn add(
    pool: &SqlitePool,
    dynasty_id: i64,
    input: TeamInput,
    from_year: Option<i64>,
) -> AppResult<Team> {
    let input = input.validated()?;
    let start_year = start_year(pool, dynasty_id).await?;
    let from_year = from_year.unwrap_or(start_year);
    check_from_year(from_year, start_year)?;
    let mut tx = pool.begin().await?;
    let team: Team = sqlx::query_as(
        "INSERT INTO team (dynasty_id, school_name, nickname, abbreviation, conference)
         VALUES (?, ?, ?, ?, ?) RETURNING *",
    )
    .bind(dynasty_id)
    .bind(&input.school_name)
    .bind(&input.nickname)
    .bind(&input.abbreviation)
    .bind(&input.conference)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| duplicate_school(e, &input.school_name))?;
    if from_year > start_year {
        for (year, conference) in [(start_year, None), (from_year, input.conference.clone())] {
            sqlx::query(
                "INSERT INTO team_conference (team_id, from_year, conference) VALUES (?, ?, ?)",
            )
            .bind(team.id)
            .bind(year)
            .bind(conference)
            .execute(&mut *tx)
            .await?;
        }
    }
    tx.commit().await?;
    Ok(team)
}

/// Every team's conference history in a dynasty.
pub async fn conference_history(
    pool: &SqlitePool,
    dynasty_id: i64,
) -> AppResult<ConferenceHistory> {
    let rows: Vec<ConferenceChange> = sqlx::query_as(
        "SELECT c.* FROM team_conference c JOIN team t ON t.id = c.team_id
         WHERE t.dynasty_id = ? ORDER BY c.team_id, c.from_year",
    )
    .bind(dynasty_id)
    .fetch_all(pool)
    .await?;
    Ok(ConferenceHistory::new(rows))
}

/// A team as it was in a season: with that season's conference.
pub async fn get_in_year(pool: &SqlitePool, id: i64, year: i64) -> AppResult<Team> {
    let mut team = get(pool, id).await?;
    conference_history(pool, team.dynasty_id)
        .await?
        .apply(&mut team, year);
    Ok(team)
}

/// A dynasty's teams, each with its conference in a season.
pub async fn list_in_year(pool: &SqlitePool, dynasty_id: i64, year: i64) -> AppResult<Vec<Team>> {
    let history = conference_history(pool, dynasty_id).await?;
    let mut teams = list_for_dynasty(pool, dynasty_id).await?;
    for team in &mut teams {
        history.apply(team, year);
    }
    Ok(teams)
}

/// Every team's conference in a season, and which teams moved going into it.
pub async fn list_conferences(
    pool: &SqlitePool,
    dynasty_id: i64,
    year: i64,
) -> AppResult<Vec<TeamConference>> {
    ownership::dynasty(pool, dynasty_id).await?;
    let history = conference_history(pool, dynasty_id).await?;
    Ok(list_for_dynasty(pool, dynasty_id)
        .await?
        .iter()
        .map(|team| history.in_year(team, year))
        .collect())
}

/// Moves a team to a conference (or out of every FBS conference) from a
/// season on. Later changes already recorded still apply from their seasons;
/// seasons before keep their conference. Returns every team's conference in
/// that season.
pub async fn move_conference(
    pool: &SqlitePool,
    team_id: i64,
    input: ConferenceMoveInput,
) -> AppResult<Vec<TeamConference>> {
    let input = input.validated()?;
    let team = get(pool, team_id).await?;
    if team.fcs {
        return Err(no_fcs_conference());
    }
    let start_year = start_year(pool, team.dynasty_id).await?;
    check_from_year(input.from_year, start_year)?;

    let mut tx = pool.begin().await?;
    // A team without history has been in its conference since the dynasty began.
    sqlx::query(
        "INSERT INTO team_conference (team_id, from_year, conference)
         SELECT id, ?, conference FROM team
         WHERE id = ? AND NOT EXISTS (SELECT 1 FROM team_conference WHERE team_id = team.id)",
    )
    .bind(start_year)
    .bind(team_id)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "INSERT INTO team_conference (team_id, from_year, conference) VALUES (?, ?, ?)
         ON CONFLICT (team_id, from_year) DO UPDATE SET conference = excluded.conference",
    )
    .bind(team_id)
    .bind(input.from_year)
    .bind(&input.conference)
    .execute(&mut *tx)
    .await?;

    // Drop rows that change nothing, so moving a team back undoes the move.
    let rows: Vec<ConferenceChange> =
        sqlx::query_as("SELECT * FROM team_conference WHERE team_id = ? ORDER BY from_year")
            .bind(team_id)
            .fetch_all(&mut *tx)
            .await?;
    let mut kept: Vec<ConferenceChange> = Vec::new();
    for row in rows {
        if kept
            .last()
            .is_some_and(|last| last.conference == row.conference)
        {
            sqlx::query("DELETE FROM team_conference WHERE team_id = ? AND from_year = ?")
                .bind(team_id)
                .bind(row.from_year)
                .execute(&mut *tx)
                .await?;
        } else {
            kept.push(row);
        }
    }
    let now = kept.last().and_then(|row| row.conference.clone());
    sqlx::query("UPDATE team SET conference = ? WHERE id = ?")
        .bind(&now)
        .bind(team_id)
        .execute(&mut *tx)
        .await?;

    // Seasons already recorded for the team keep their conference in step.
    let history = ConferenceHistory::new(kept);
    let seasons: Vec<(i64, i64)> = sqlx::query_as(
        "SELECT ts.id, s.year FROM team_season ts JOIN season s ON s.id = ts.season_id
         WHERE ts.team_id = ?",
    )
    .bind(team_id)
    .fetch_all(&mut *tx)
    .await?;
    for (team_season_id, year) in seasons {
        sqlx::query("UPDATE team_season SET conference = ? WHERE id = ?")
            .bind(history.conference(&team, year))
            .bind(team_season_id)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    list_conferences(pool, team.dynasty_id, input.from_year).await
}

async fn start_year(pool: &SqlitePool, dynasty_id: i64) -> AppResult<i64> {
    let year = sqlx::query_scalar("SELECT start_year FROM dynasty WHERE id = ?")
        .bind(dynasty_id)
        .fetch_optional(pool)
        .await?;
    found(year, format!("Dynasty {dynasty_id}"))
}

fn check_from_year(from_year: i64, start_year: i64) -> AppResult<()> {
    if from_year < start_year {
        return Err(AppError::validation(
            "fromYear",
            format!(
                "The dynasty starts in {start_year}, so a conference change can't come before it."
            ),
        ));
    }
    Ok(())
}

fn no_fcs_conference() -> AppError {
    AppError::validation(
        "conference",
        "The FCS opponent does not have an FBS conference.",
    )
}

/// Puts a custom team (made in the game's Team Builder) in the place of a
/// school, as the game does: the school's team row takes the custom team's
/// names, so it keeps its conference history and any coaching job there, and
/// the school's other names are dropped so its screens no longer match. Only a
/// school with nothing recorded can be replaced. Replacing a custom team again
/// keeps the name of the school first replaced.
pub async fn replace_with_custom(
    pool: &SqlitePool,
    id: i64,
    input: CustomTeamInput,
) -> AppResult<Team> {
    let input = input.validated()?;
    let mut tx = pool.begin().await?;
    let team = replace_in(&mut tx, id, &input).await?;
    tx.commit().await?;
    Ok(team)
}

/// `replace_with_custom` inside a transaction (also used when a dynasty starts).
pub(crate) async fn replace_in(
    conn: &mut SqliteConnection,
    id: i64,
    input: &CustomTeamInput,
) -> AppResult<Team> {
    let team = get_in(conn, id).await?;
    if team.fcs {
        return Err(AppError::validation(
            "customSchoolName",
            "The FCS opponent can't be replaced by a custom team.",
        ));
    }
    check_nothing_recorded(conn, &team, "replaced").await?;
    let replaced: Option<Team> = sqlx::query_as(
        "UPDATE team SET school_name = ?, nickname = ?, abbreviation = ?,
             replaced_school = COALESCE(replaced_school, school_name)
         WHERE id = ? RETURNING *",
    )
    .bind(&input.school_name)
    .bind(&input.nickname)
    .bind(&input.abbreviation)
    .bind(id)
    .fetch_optional(&mut *conn)
    .await
    .map_err(|e| duplicate_school(e, &input.school_name))?;
    let replaced = found(replaced, format!("Team {id}"))?;
    sqlx::query("DELETE FROM team_alias WHERE team_id = ?")
        .bind(id)
        .execute(&mut *conn)
        .await?;
    Ok(replaced)
}

/// Brings back the school a custom team replaced, with its own names (as the
/// app's FBS list has them). Only while the custom team has nothing recorded.
pub async fn restore_replaced(pool: &SqlitePool, id: i64) -> AppResult<Team> {
    let mut tx = pool.begin().await?;
    let team = get_in(&mut tx, id).await?;
    let Some(school) = team.replaced_school.clone() else {
        return Err(AppError::Conflict(format!(
            "{} is not a custom team.",
            team.school_name
        )));
    };
    check_nothing_recorded(&mut tx, &team, "changed back").await?;
    let fbs = find_fbs_team(&school);
    let restored: Option<Team> = sqlx::query_as(
        "UPDATE team SET school_name = ?, nickname = ?, abbreviation = ?, replaced_school = NULL
         WHERE id = ? RETURNING *",
    )
    .bind(fbs.map_or(school.as_str(), |t| t.school_name))
    .bind(fbs.map(|t| t.nickname))
    .bind(fbs.map(|t| t.abbreviation))
    .bind(id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(|e| duplicate_school(e, &school))?;
    let restored = found(restored, format!("Team {id}"))?;
    sqlx::query("DELETE FROM team_alias WHERE team_id = ?")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(restored)
}

async fn get_in(conn: &mut SqliteConnection, id: i64) -> AppResult<Team> {
    let team = sqlx::query_as("SELECT * FROM team WHERE id = ?")
        .bind(id)
        .fetch_optional(&mut *conn)
        .await?;
    found(team, format!("Team {id}"))
}

/// Turns away swapping a school for a custom team (or back) once anything is
/// recorded for it: games, polls, the playoff, All-Americans, or anything kept
/// for one of its seasons (ratings, titles, rosters). A coaching job there is
/// fine; it moves with the team.
async fn check_nothing_recorded(
    conn: &mut SqliteConnection,
    team: &Team,
    action: &str,
) -> AppResult<()> {
    let recorded: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM game WHERE home_team_id = ?1 OR away_team_id = ?1)
             OR EXISTS (SELECT 1 FROM team_season WHERE team_id = ?1)
             OR EXISTS (SELECT 1 FROM poll_entry WHERE team_id = ?1)
             OR EXISTS (SELECT 1 FROM playoff_seed WHERE team_id = ?1)
             OR EXISTS (SELECT 1 FROM playoff_result WHERE winner_team_id = ?1)
             OR EXISTS (SELECT 1 FROM all_american WHERE school_id = ?1)",
    )
    .bind(team.id)
    .fetch_one(&mut *conn)
    .await?;
    if recorded {
        return Err(AppError::Conflict(format!(
            "{} already has games, polls, or other seasons recorded, so it can't be {action}. \
             In the game, a custom team takes a school's place when the dynasty starts.",
            team.school_name
        )));
    }
    Ok(())
}

pub async fn delete(pool: &SqlitePool, id: i64) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM team WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found(format!("Team {id}")));
    }
    Ok(())
}

/// Adds another name for a team, such as "TERPS". A name can only belong to one team in a dynasty.
pub async fn add_alias(pool: &SqlitePool, team_id: i64, alias: &str) -> AppResult<TeamAlias> {
    let alias = required_text("alias", "a name", alias, 60)?;
    let dynasty_id = ownership::team(pool, team_id).await?;
    if let Some(other) = find_by_name(pool, dynasty_id, &alias).await?
        && other.id != team_id
    {
        return Err(AppError::Conflict(format!(
            "\"{alias}\" is already used for {}.",
            other.school_name
        )));
    }
    sqlx::query_as("INSERT INTO team_alias (team_id, alias) VALUES (?, ?) RETURNING *")
        .bind(team_id)
        .bind(&alias)
        .fetch_one(pool)
        .await
        .map_err(|e| match AppError::from(e) {
            AppError::Duplicate(_) => {
                AppError::Duplicate(format!("\"{alias}\" is already listed for this team."))
            }
            other => other,
        })
}

pub async fn list_aliases(pool: &SqlitePool, team_id: i64) -> AppResult<Vec<TeamAlias>> {
    Ok(
        sqlx::query_as("SELECT * FROM team_alias WHERE team_id = ? ORDER BY alias COLLATE NOCASE")
            .bind(team_id)
            .fetch_all(pool)
            .await?,
    )
}

/// Every other name in a dynasty, for every team.
pub async fn list_aliases_for_dynasty(
    pool: &SqlitePool,
    dynasty_id: i64,
) -> AppResult<Vec<TeamAlias>> {
    Ok(sqlx::query_as(
        "SELECT a.* FROM team_alias a JOIN team t ON t.id = a.team_id
         WHERE t.dynasty_id = ? ORDER BY a.alias COLLATE NOCASE",
    )
    .bind(dynasty_id)
    .fetch_all(pool)
    .await?)
}

pub async fn remove_alias(pool: &SqlitePool, alias_id: i64) -> AppResult<()> {
    let result = sqlx::query("DELETE FROM team_alias WHERE id = ?")
        .bind(alias_id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found(format!("Team name {alias_id}")));
    }
    Ok(())
}

/// Finds a team by school name, nickname (if no other team has it), abbreviation, or alias,
/// ignoring case. The game names its stand-in FCS schools by region ("FCS East",
/// "FCS Northwest"); any name that starts with the word FCS is the generic FCS opponent.
/// Used to match the names shown on game screens.
pub async fn find_by_name(
    pool: &SqlitePool,
    dynasty_id: i64,
    name: &str,
) -> AppResult<Option<Team>> {
    let name = name.trim();
    let name = if is_fcs_name(name) {
        FCS_TEAM_NAME
    } else {
        name
    };
    Ok(sqlx::query_as(
        "SELECT t.* FROM team t
         WHERE t.dynasty_id = ?1 AND (
             t.school_name = ?2 COLLATE NOCASE OR
             -- Many teams share a nickname (Tigers, Bulldogs); only a unique one identifies a team.
             (t.nickname = ?2 COLLATE NOCASE AND (SELECT count(*) FROM team o
                 WHERE o.dynasty_id = ?1 AND o.nickname = ?2 COLLATE NOCASE) = 1) OR
             t.abbreviation = ?2 COLLATE NOCASE OR
             EXISTS (SELECT 1 FROM team_alias a WHERE a.team_id = t.id AND a.alias = ?2 COLLATE NOCASE))
         ORDER BY (t.school_name = ?2 COLLATE NOCASE) DESC, t.id
         LIMIT 1",
    )
    .bind(dynasty_id)
    .bind(name)
    .fetch_optional(pool)
    .await?)
}

/// Finds the team a name read off a screenshot stands for: `find_by_name`, then, when that
/// finds nothing, the name with look-alike letters folded together ("lowa" is Iowa) and
/// without a logo read in front of it ("Uela 16 UCLA", "TCU TCU"). See `models::team_names`.
pub async fn find_read_name(
    pool: &SqlitePool,
    dynasty_id: i64,
    name: &str,
) -> AppResult<Option<Team>> {
    if let Some(team) = find_by_name(pool, dynasty_id, name).await? {
        return Ok(Some(team));
    }
    let teams = list_for_dynasty(pool, dynasty_id).await?;
    let aliases = list_aliases_for_dynasty(pool, dynasty_id).await?;
    Ok(crate::models::team_names::match_read_name(name, &teams, &aliases).cloned())
}

/// Whether a name shown on a game screen stands for an FCS school: "FCS" on its own
/// or followed by a region, such as "FCS East".
pub fn is_fcs_name(name: &str) -> bool {
    let mut words = name.split_whitespace();
    words
        .next()
        .is_some_and(|first| first.eq_ignore_ascii_case(FCS_TEAM_NAME))
}

fn duplicate_school(error: sqlx::Error, school: &str) -> AppError {
    match AppError::from(error) {
        AppError::Duplicate(_) => {
            AppError::Duplicate(format!("{school} is already in this dynasty."))
        }
        other => other,
    }
}
