//! Fingerprints of imported screenshots, used to detect duplicate imports,
//! and what the recognition engine read, turned to one game's page or a
//! season's schedule.

use sqlx::SqlitePool;

use std::collections::HashMap;

use super::{game_page, games, roster, schedule, season_players, seasons, teams};
use crate::error::{AppError, AppResult};
use crate::models::national_ranks::NationalStat;
use crate::models::player_names::NameCandidate;
use crate::models::recognized::{self, EngineOutput, RecognizedGame};
use crate::models::recognized_all_americans::{self, RecognizedAllAmericans};
use crate::models::recognized_leaders::{self, KnownPlayer, RecognizedNationalRanks};
use crate::models::recognized_rankings::{self, RecognizedRankings};
use crate::models::recognized_roster::{self, RecognizedRoster};
use crate::models::recognized_schedule::{self, RecognizedSchedule};
use crate::models::recognized_season::{self, RecognizedSeasonTotals};
use crate::models::{ScreenType, ScreenshotImport, ScreenshotImportInput, SeasonRoster};

pub async fn record(
    pool: &SqlitePool,
    game_id: i64,
    input: ScreenshotImportInput,
) -> AppResult<ScreenshotImport> {
    let input = input.validated()?;
    games::get(pool, game_id).await?;
    sqlx::query_as(
        "INSERT INTO screenshot_import (game_id, image_hash, screen_type, team_shown) VALUES (?, ?, ?, ?) RETURNING *",
    )
    .bind(game_id)
    .bind(&input.image_hash)
    .bind(input.screen_type)
    .bind(&input.team_shown)
    .fetch_one(pool)
    .await
    .map_err(|e| match AppError::from(e) {
        AppError::Duplicate(_) => AppError::Duplicate("This screenshot was already imported into this game.".into()),
        other => other,
    })
}

/// Earlier imports of the same image, in any game.
pub async fn find_by_hash(pool: &SqlitePool, image_hash: &str) -> AppResult<Vec<ScreenshotImport>> {
    Ok(sqlx::query_as(
        "SELECT * FROM screenshot_import WHERE image_hash = ? ORDER BY imported_at, id",
    )
    .bind(image_hash.trim().to_ascii_lowercase())
    .fetch_all(pool)
    .await?)
}

pub async fn list_for_game(pool: &SqlitePool, game_id: i64) -> AppResult<Vec<ScreenshotImport>> {
    Ok(
        sqlx::query_as(
            "SELECT * FROM screenshot_import WHERE game_id = ? ORDER BY imported_at, id",
        )
        .bind(game_id)
        .fetch_all(pool)
        .await?,
    )
}

/// Records the fingerprints of screenshots whose values were saved into a game.
/// A screenshot already recorded for the game is left as it is.
pub async fn record_all(
    pool: &SqlitePool,
    game_id: i64,
    inputs: Vec<ScreenshotImportInput>,
) -> AppResult<()> {
    let inputs = inputs
        .into_iter()
        .map(ScreenshotImportInput::validated)
        .collect::<AppResult<Vec<_>>>()?;
    games::get(pool, game_id).await?;
    let mut tx = pool.begin().await?;
    for input in &inputs {
        sqlx::query(
            "INSERT INTO screenshot_import (game_id, image_hash, screen_type, team_shown) VALUES (?, ?, ?, ?)
             ON CONFLICT (game_id, image_hash) DO NOTHING",
        )
        .bind(game_id)
        .bind(&input.image_hash)
        .bind(input.screen_type)
        .bind(&input.team_shown)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(())
}

/// Games in the dynasty the screenshot was already read into, oldest import first.
pub async fn games_with_image(
    pool: &SqlitePool,
    dynasty_id: i64,
    image_hash: &str,
) -> AppResult<Vec<i64>> {
    let rows: Vec<(i64,)> = sqlx::query_as(
        "SELECT i.game_id FROM screenshot_import i
         JOIN game g ON g.id = i.game_id JOIN season s ON s.id = g.season_id
         WHERE i.image_hash = ? AND s.dynasty_id = ?
         GROUP BY i.game_id ORDER BY min(i.imported_at), min(i.id)",
    )
    .bind(image_hash.trim().to_ascii_lowercase())
    .bind(dynasty_id)
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(|(id,)| id).collect())
}

/// Who a player screen's names can be: the season's roster, then last season's players.
fn name_candidates(season_roster: &SeasonRoster) -> Vec<NameCandidate<'_>> {
    season_roster
        .players
        .iter()
        .map(|p| (p, false))
        .chain(
            season_roster
                .returning
                .iter()
                .map(|r| (&r.last_season, true)),
        )
        .map(|(p, returning)| NameCandidate {
            player_id: p.player_id,
            first_name: p.first_name.as_deref(),
            last_name: &p.last_name,
            returning,
        })
        .collect()
}

/// Turns what the engine read into values for the game's page, from the
/// coach's side, and marks screenshots read before. Saves nothing.
pub async fn recognized_for_game(
    pool: &SqlitePool,
    game_id: i64,
    output: EngineOutput,
) -> AppResult<RecognizedGame> {
    let (game, team, _) = game_page::coach_game(pool, game_id).await?;
    let opponent_id = game_page::opponent_id(&game, &team);
    let dynasty_id = team.dynasty_id;

    let mut screens = Vec::with_capacity(output.screens.len());
    // Player screens of your team; v1.0 records no opponent player statistics.
    let mut player_screens = Vec::new();
    for screen in &output.screens {
        let mut entry = recognized::screen_entry(screen);
        if let Some(hash) = &entry.image_hash {
            let games = games_with_image(pool, dynasty_id, hash).await?;
            entry.read_before = games.contains(&game.id);
            entry.earlier_game_ids = games.into_iter().filter(|&id| id != game.id).collect();
        }
        if let Some(screen_type) = entry.screen_type.filter(|t| *t != ScreenType::BoxScore)
            && entry.problem.is_none()
        {
            let shown = match screen.team_shown() {
                Some(name) => teams::find_read_name(pool, dynasty_id, name).await?,
                None => None,
            };
            if shown.as_ref().is_some_and(|t| t.id == opponent_id) {
                entry.problem = Some(format!(
                    "Shows {}'s players. Only your team's player statistics are recorded.",
                    shown.map(|t| t.school_name).unwrap_or_default()
                ));
            } else {
                player_screens.push((screen_type, screen));
            }
        }
        screens.push(entry);
    }

    let mut result = RecognizedGame {
        screens,
        box_score: None,
        issues: Vec::new(),
        side_note: None,
        players: Default::default(),
    };
    if let Some(box_score) = &output.box_score {
        let mut matched = [None, None];
        for (column, slot) in matched.iter_mut().enumerate() {
            let Some(screen_team) = box_score.data.teams.get(column) else {
                continue;
            };
            // Every name as shown first, then the same names read more loosely.
            for name in screen_team.names() {
                if let Some(found) = teams::find_by_name(pool, dynasty_id, name).await? {
                    *slot = Some(found.id);
                    break;
                }
            }
            if slot.is_none() {
                for name in screen_team.names() {
                    if let Some(found) = teams::find_read_name(pool, dynasty_id, name).await? {
                        *slot = Some(found.id);
                        break;
                    }
                }
            }
        }
        let coach_is_home = game.home_team_id == team.id;
        let (column, note) = recognized::coach_column(matched, team.id, opponent_id, coach_is_home);
        let (values, issues) =
            recognized::box_score_for_game(box_score, column, game.id, team.id, opponent_id);
        result.box_score = Some(values);
        result.issues = issues;
        result.side_note = note;
    }
    if !player_screens.is_empty() {
        let season_roster = roster::get(pool, game.season_id).await?;
        let candidates = name_candidates(&season_roster);
        let (players, issues) = recognized::player_lines(&player_screens, &candidates);
        result.players = players;
        result.issues.extend(issues);
    }
    Ok(result)
}

/// Turns what the engine read from schedule screenshots into rows for the
/// season's schedule grid, from the coach's side. Saves nothing.
///
/// Schedule screenshots are not fingerprinted: reading one again only fills
/// the grid again, and the user saves the grid as usual.
pub async fn recognized_for_season(
    pool: &SqlitePool,
    season_id: i64,
    output: EngineOutput,
) -> AppResult<RecognizedSchedule> {
    let Some((team, _)) = schedule::team_for_season(pool, season_id).await? else {
        return Err(AppError::Conflict(
            "Your coach has no team this season, so there is no schedule to fill in.".into(),
        ));
    };
    let screens: Vec<_> = output
        .screens
        .iter()
        .map(|screen| {
            let mut entry = recognized::screen_entry(screen);
            if screen.screen_type.as_deref() == Some("schedule") {
                entry.problem = None;
            } else if entry.problem.is_none() {
                entry.problem = Some("A game screen. Read it on that game's page.".into());
            }
            entry
        })
        .collect();
    let mut result = RecognizedSchedule {
        screens,
        weeks: Vec::new(),
        issues: Vec::new(),
        team_note: None,
        has_week_15: None,
        summary: None,
    };
    let Some(read) = &output.schedule else {
        return Ok(result);
    };
    let mut teams_by_name = HashMap::new();
    for name in recognized_schedule::names_to_match(read) {
        let found = teams::find_read_name(pool, team.dynasty_id, &name).await?;
        teams_by_name.insert(name, found);
    }
    let (weeks, issues, team_note) =
        recognized_schedule::schedule_for_season(read, &team, &teams_by_name);
    result.weeks = weeks;
    result.issues = issues;
    result.team_note = team_note;
    result.has_week_15 = recognized_schedule::week_15_shown(&result.weeks);
    result.summary = read.summary.filter(|s| s.values > 0);
    Ok(result)
}

/// Picks the coach's team's row from the season team tables (Offense, Defense,
/// Turnovers) and turns it into season totals. Saves nothing. Like schedule
/// screenshots, these are not fingerprinted.
pub async fn recognized_season_totals(
    pool: &SqlitePool,
    season_id: i64,
    output: EngineOutput,
) -> AppResult<RecognizedSeasonTotals> {
    let Some((team, _)) = schedule::team_for_season(pool, season_id).await? else {
        return Err(AppError::Conflict(
            "Your coach has no team this season, so there are no season totals to fill in.".into(),
        ));
    };
    let tables: Vec<_> = output
        .screens
        .iter()
        .filter(|s| {
            s.screen_type.as_deref().is_some_and(|t| {
                recognized_season::TEAM_TABLES.contains(&t) || recognized_season::is_player_table(t)
            })
        })
        .collect();
    let mut teams_by_name = HashMap::new();
    for name in recognized_season::names_to_match(&tables) {
        let found = teams::find_read_name(pool, team.dynasty_id, &name).await?;
        teams_by_name.insert(name, found);
    }
    let season_roster = roster::get(pool, season_id).await?;
    Ok(recognized_season::totals_for_team(
        &output.screens,
        &team,
        &teams_by_name,
        &name_candidates(&season_roster),
    ))
}

/// Turns national leader tables into national ranks for the coach's players,
/// matched to this season's roster and checked against their saved season
/// totals (or, without those, what their recorded games add up to). Saves nothing.
pub async fn recognized_national_ranks(
    pool: &SqlitePool,
    season_id: i64,
    output: EngineOutput,
) -> AppResult<RecognizedNationalRanks> {
    let Some((team, _)) = schedule::team_for_season(pool, season_id).await? else {
        return Err(AppError::Conflict(
            "Your coach has no team this season, so there are no national ranks to fill in.".into(),
        ));
    };
    let season_roster = roster::get(pool, season_id).await?;
    let mut known: HashMap<i64, KnownPlayer> = season_roster
        .players
        .iter()
        .map(|p| {
            let known = KnownPlayer {
                position: p.position.clone(),
                ..Default::default()
            };
            (p.player_id, known)
        })
        .collect();
    let game_totals = season_players::game_totals(pool, season_id, team.id, None).await?;
    let saved = match seasons::get_team_season(pool, team.id, season_id).await? {
        Some(team_season) => season_players::lines(pool, team_season.id).await?,
        None => Default::default(),
    };
    // Season totals first; game lines only where no season line was saved.
    for lines in [&game_totals, &saved] {
        for stat in NationalStat::ALL {
            for line in lines.category(recognized_leaders::category_of(stat)) {
                if let Some(player) = known.get_mut(&line.player_id)
                    && let Some(value) = recognized_leaders::line_value(stat, &line.values)
                {
                    player.values.insert(stat, value);
                }
            }
        }
    }
    let candidates: Vec<NameCandidate> = name_candidates(&season_roster)
        .into_iter()
        .filter(|c| !c.returning)
        .collect();
    Ok(recognized_leaders::national_ranks(
        &output.screens,
        &candidates,
        &known,
    ))
}

/// Turns roster screenshots into rows for the coach's team's roster in a
/// season, matched to this season's roster and last season's returning players.
/// Saves nothing.
pub async fn recognized_roster(
    pool: &SqlitePool,
    season_id: i64,
    output: EngineOutput,
) -> AppResult<RecognizedRoster> {
    let season_roster = roster::get(pool, season_id).await?;
    let Some(team) = &season_roster.team else {
        return Err(AppError::Conflict(
            "Your coach has no team this season, so there is no roster to fill in.".into(),
        ));
    };
    let mut teams_by_name = HashMap::new();
    for screen in &output.screens {
        if let Some(name) = screen.team_shown()
            && !teams_by_name.contains_key(name)
        {
            let found = teams::find_read_name(pool, team.dynasty_id, name).await?;
            teams_by_name.insert(name.to_owned(), found);
        }
    }
    Ok(recognized_roster::roster_rows(
        &output.screens,
        team,
        &teams_by_name,
        &name_candidates(&season_roster),
    ))
}

/// The Top 25 and playoff bracket screenshots, with each school matched to the
/// dynasty's teams, for the Rankings page to review. Saves nothing.
pub async fn recognized_rankings(
    pool: &SqlitePool,
    season_id: i64,
    output: EngineOutput,
) -> AppResult<RecognizedRankings> {
    let season = super::seasons::get(pool, season_id).await?;
    let bracket = recognized_rankings::bracket_screen(&output.screens);
    let mut matched = HashMap::new();
    for name in recognized_rankings::names_to_match(&output.polls, bracket.as_ref().map(|b| &b.0)) {
        let team = find_ranked_team(pool, season.dynasty_id, &name).await?;
        matched.insert(name, team.map(|t| t.id));
    }
    Ok(recognized_rankings::rankings(
        &output.screens,
        output.polls,
        bracket,
        season.year,
        &matched,
    ))
}

/// A school as the Top 25 screens show it. They shorten "State" to "St." ("OHIO ST.",
/// "APP ST."), so when the name itself isn't known, "Ohio State" is tried, then the
/// part before "St." on its own ("APP", Appalachian State's abbreviation).
async fn find_ranked_team(
    pool: &SqlitePool,
    dynasty_id: i64,
    name: &str,
) -> AppResult<Option<crate::models::Team>> {
    if let Some(team) = teams::find_read_name(pool, dynasty_id, name).await? {
        return Ok(Some(team));
    }
    let trimmed = name.trim().trim_end_matches('.');
    let upper = trimmed.to_ascii_uppercase();
    match upper.strip_suffix(" ST") {
        Some(_) => {
            let base = &trimmed[..trimmed.len() - 3];
            match teams::find_read_name(pool, dynasty_id, &format!("{base} State")).await? {
                Some(team) => Ok(Some(team)),
                None => teams::find_read_name(pool, dynasty_id, base).await,
            }
        }
        None => Ok(None),
    }
}
/// All-Americans screenshots turned into lists of the coach's players to
/// review; each school is matched to the dynasty's teams to tell them apart.
pub async fn recognized_all_americans(
    pool: &SqlitePool,
    season_id: i64,
    output: EngineOutput,
) -> AppResult<RecognizedAllAmericans> {
    let season = super::seasons::get(pool, season_id).await?;
    let Some((team, _)) = schedule::team_for_season(pool, season_id).await? else {
        return Err(AppError::Conflict(format!(
            "The coach had no team in {}, so there are no All-Americans to record.",
            season.year
        )));
    };
    let mut schools = HashMap::new();
    for name in recognized_all_americans::school_names(&output.screens) {
        let mut found = teams::find_read_name(pool, season.dynasty_id, &name).await?;
        // A logo read into the name ("Pt Pittsburgh"): try without its first word.
        if found.is_none()
            && let Some((_, rest)) = name.split_once(' ')
        {
            found = teams::find_read_name(pool, season.dynasty_id, rest).await?;
        }
        schools.insert(name, found);
    }
    Ok(recognized_all_americans::all_american_lists(
        &output.screens,
        &schools,
        &team,
    ))
}
