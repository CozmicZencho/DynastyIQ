//! Screenshot recognition: the bundled Python engine.

use std::path::PathBuf;

use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager, Runtime, State};

use super::database::DatabaseState;
use crate::database::imports;
use crate::error::{AppError, AppResult};
use crate::models::ScreenshotImportInput;
use crate::models::recognized::{RecognizedGame, Upload, parse_engine_output, parse_upload};
use crate::models::recognized_all_americans::RecognizedAllAmericans;
use crate::models::recognized_rankings::RecognizedRankings;
use crate::models::recognized_roster::RecognizedRoster;
use crate::models::recognized_schedule::RecognizedSchedule;
use crate::models::recognized_scouting::RecognizedScouting;
use crate::models::recognized_season::RecognizedSeasonTotals;
use crate::recognition::{
    self, ENGINE_ENV, EngineLocation, EngineStatus, RECOGNIZE_TIMEOUT, SELFTEST_TIMEOUT,
};

fn locate<R: Runtime>(app: &AppHandle<R>) -> Option<EngineLocation> {
    let override_path = std::env::var_os(ENGINE_ENV).map(PathBuf::from);
    let resource_dir = app.path().resource_dir().ok();
    recognition::locate(
        override_path.as_deref(),
        resource_dir.as_deref(),
        recognition::development_checkout().as_deref(),
    )
}

/// Finds the engine and runs its self-test. Never fails: a missing or broken
/// engine is reported in the status, so the Settings page can show it.
#[tauri::command]
pub async fn get_recognition_status<R: Runtime>(app: AppHandle<R>) -> EngineStatus {
    let location = locate(&app);
    match &location {
        Some(found) => log::info!("recognition engine: {found:?}"),
        None => log::warn!("recognition engine not found"),
    }
    recognition::check(location.as_ref(), SELFTEST_TIMEOUT).await
}

/// The screenshots in a raw request body (see `parse_upload`).
fn upload(request: &Request<'_>) -> AppResult<Upload> {
    let InvokeBody::Raw(body) = request.body() else {
        return Err(AppError::validation(
            "screenshots",
            "The screenshots could not be sent to the reader.",
        ));
    };
    parse_upload(body)
}

/// Runs the engine on the uploaded screenshots.
async fn run_engine<R: Runtime>(
    app: &AppHandle<R>,
    upload: Upload,
) -> AppResult<crate::models::recognized::EngineOutput> {
    let location = locate(app).ok_or_else(|| {
        AppError::Unavailable(
            "The recognition engine is not installed. Reinstall DynastyIQ to restore it.".into(),
        )
    })?;
    let json = recognition::run_with_input(
        &location,
        &["recognize", "--stdin"],
        Some(upload.engine_input),
        RECOGNIZE_TIMEOUT,
    )
    .await
    .map_err(|error| {
        log::error!("{error}");
        AppError::Unavailable(format!("{}.", recognition::capitalize(&error.to_string())))
    })?;
    parse_engine_output(json)
}

fn missing(what: &str) -> AppError {
    AppError::validation(
        "screenshots",
        format!("The screenshots could not be sent to the reader (no {what})."),
    )
}

/// Reads screenshots for a game and returns the values to fill its forms
/// with. Saves nothing. The body is raw bytes (see `parse_upload`), so the
/// images go to the engine in memory and are never written to disk.
#[tauri::command]
pub async fn read_screenshots<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, DatabaseState>,
    request: Request<'_>,
) -> AppResult<RecognizedGame> {
    let upload = upload(&request)?;
    let game_id = upload.game_id.ok_or_else(|| missing("game"))?;
    let pool = state.get()?.pool().await;
    // Fail early, before the slow part, if the game has no page.
    crate::database::game_page::get(&pool, game_id).await?;
    log::info!(
        "reading {} screenshot(s) for game {game_id}",
        upload.images.len()
    );
    let output = run_engine(&app, upload).await?;
    imports::recognized_for_game(&pool, game_id, output).await
}

/// Reads schedule screenshots for a season and returns rows to fill the
/// schedule grid with. Saves nothing. The body is raw bytes, like `read_screenshots`.
#[tauri::command]
pub async fn read_schedule_screenshots<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, DatabaseState>,
    request: Request<'_>,
) -> AppResult<RecognizedSchedule> {
    let upload = upload(&request)?;
    let season_id = upload.season_id.ok_or_else(|| missing("season"))?;
    let pool = state.get()?.pool().await;
    // Fail early, before the slow part, if the season has no schedule.
    crate::database::schedule::get(&pool, season_id).await?;
    log::info!(
        "reading {} schedule screenshot(s) for season {season_id}",
        upload.images.len()
    );
    let output = run_engine(&app, upload).await?;
    imports::recognized_for_season(&pool, season_id, output).await
}

/// Reads the season team tables (Offense, Defense, Turnovers) for a season and
/// returns your team's totals to fill the Season stats form with. Saves nothing.
/// The body is raw bytes, like `read_screenshots`, with `seasonId` in the header.
#[tauri::command]
pub async fn read_season_screenshots<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, DatabaseState>,
    request: Request<'_>,
) -> AppResult<RecognizedSeasonTotals> {
    let upload = upload(&request)?;
    let season_id = upload.season_id.ok_or_else(|| missing("season"))?;
    let pool = state.get()?.pool().await;
    crate::database::seasons::get(&pool, season_id).await?;
    log::info!(
        "reading {} season table screenshot(s) for season {season_id}",
        upload.images.len()
    );
    let output = run_engine(&app, upload).await?;
    imports::recognized_season_totals(&pool, season_id, output).await
}

/// Reads roster screenshots for a season and returns the rows to review on the
/// Roster page. Saves nothing. The body is raw bytes, like `read_screenshots`,
/// with `seasonId` in the header.
#[tauri::command]
pub async fn read_roster_screenshots<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, DatabaseState>,
    request: Request<'_>,
) -> AppResult<RecognizedRoster> {
    let upload = upload(&request)?;
    let season_id = upload.season_id.ok_or_else(|| missing("season"))?;
    let pool = state.get()?.pool().await;
    crate::database::seasons::get(&pool, season_id).await?;
    log::info!(
        "reading {} roster screenshot(s) for season {season_id}",
        upload.images.len()
    );
    let output = run_engine(&app, upload).await?;
    imports::recognized_roster(&pool, season_id, output).await
}

/// Reads roster screenshots of other teams (the game's Rosters screen) for a
/// season and returns them grouped by team for the Scouting page to review.
/// Saves nothing. The body is raw bytes, like `read_screenshots`, with
/// `seasonId` in the header.
#[tauri::command]
pub async fn read_scouting_screenshots<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, DatabaseState>,
    request: Request<'_>,
) -> AppResult<RecognizedScouting> {
    let upload = upload(&request)?;
    let season_id = upload.season_id.ok_or_else(|| missing("season"))?;
    let pool = state.get()?.pool().await;
    crate::database::seasons::get(&pool, season_id).await?;
    log::info!(
        "reading {} scouting roster screenshot(s) for season {season_id}",
        upload.images.len()
    );
    let output = run_engine(&app, upload).await?;
    crate::database::scouting::recognized(&pool, season_id, output).await
}

/// Reads Top 25 (poll tables, the Top 25 grid) and playoff bracket screenshots
/// for a season and returns what they show, matched to the dynasty's teams, for
/// the Rankings page to review. Saves nothing. The body is raw bytes, like
/// `read_screenshots`, with `seasonId` in the header.
#[tauri::command]
pub async fn read_rankings_screenshots<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, DatabaseState>,
    request: Request<'_>,
) -> AppResult<RecognizedRankings> {
    let upload = upload(&request)?;
    let season_id = upload.season_id.ok_or_else(|| missing("season"))?;
    let pool = state.get()?.pool().await;
    crate::database::seasons::get(&pool, season_id).await?;
    log::info!(
        "reading {} Top 25 screenshot(s) for season {season_id}",
        upload.images.len()
    );
    let output = run_engine(&app, upload).await?;
    imports::recognized_rankings(&pool, season_id, output).await
}

/// Records the fingerprints of screenshots whose values were saved, so the
/// same screenshot is recognized if it is read again.
#[tauri::command]
pub async fn record_screenshot_imports(
    state: State<'_, DatabaseState>,
    game_id: i64,
    imports: Vec<ScreenshotImportInput>,
) -> AppResult<()> {
    imports::record_all(&state.get()?.pool().await, game_id, imports).await
}

/// Reads All-Americans screenshots for a season and returns the lists to review
/// on the Awards page. Saves nothing. The body is raw bytes, like
/// `read_screenshots`, with `seasonId` in the header.
#[tauri::command]
pub async fn read_all_american_screenshots<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, DatabaseState>,
    request: Request<'_>,
) -> AppResult<RecognizedAllAmericans> {
    let upload = upload(&request)?;
    let season_id = upload.season_id.ok_or_else(|| missing("season"))?;
    let pool = state.get()?.pool().await;
    crate::database::seasons::get(&pool, season_id).await?;
    log::info!(
        "reading {} All-Americans screenshot(s) for season {season_id}",
        upload.images.len()
    );
    let output = run_engine(&app, upload).await?;
    imports::recognized_all_americans(&pool, season_id, output).await
}

/// Reads national player leader tables for a season and returns the coach's
/// players' national ranks for the National leaders tab to review. Saves
/// nothing. The body is raw bytes, like `read_screenshots`, with `seasonId` in
/// the header.
#[tauri::command]
pub async fn read_national_rank_screenshots<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, DatabaseState>,
    request: Request<'_>,
) -> AppResult<crate::models::recognized_leaders::RecognizedNationalRanks> {
    let upload = upload(&request)?;
    let season_id = upload.season_id.ok_or_else(|| missing("season"))?;
    let pool = state.get()?.pool().await;
    crate::database::seasons::get(&pool, season_id).await?;
    log::info!(
        "reading {} national leader screenshot(s) for season {season_id}",
        upload.images.len()
    );
    let output = run_engine(&app, upload).await?;
    imports::recognized_national_ranks(&pool, season_id, output).await
}
