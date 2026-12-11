//! Screenshot recognition: the bundled Python engine.

use std::path::PathBuf;

use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager, Runtime, State};

use super::database::DatabaseState;
use crate::database::imports;
use crate::error::{AppError, AppResult};
use crate::models::ScreenshotImportInput;
use crate::models::recognized::{RecognizedGame, parse_engine_output, parse_upload};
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

/// Reads screenshots for a game and returns the values to fill its forms
/// with. Saves nothing. The body is raw bytes (see `parse_upload`), so the
/// images go to the engine in memory and are never written to disk.
#[tauri::command]
pub async fn read_screenshots<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, DatabaseState>,
    request: Request<'_>,
) -> AppResult<RecognizedGame> {
    let InvokeBody::Raw(body) = request.body() else {
        return Err(AppError::validation(
            "screenshots",
            "The screenshots could not be sent to the reader.",
        ));
    };
    let upload = parse_upload(body)?;
    let pool = state.get()?.pool().await;
    // Fail early, before the slow part, if the game has no page.
    crate::database::game_page::get(&pool, upload.game_id).await?;

    let location = locate(&app).ok_or_else(|| {
        AppError::Unavailable(
            "The recognition engine is not installed. Reinstall DynastyIQ to restore it.".into(),
        )
    })?;
    log::info!(
        "reading {} screenshot(s) for game {}",
        upload.images.len(),
        upload.game_id
    );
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
    let output = parse_engine_output(json)?;
    imports::recognized_for_game(&pool, upload.game_id, output).await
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
