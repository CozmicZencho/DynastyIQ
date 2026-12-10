//! Screenshot recognition: the bundled Python engine.

use std::path::PathBuf;

use tauri::{AppHandle, Manager, Runtime};

use crate::recognition::{self, ENGINE_ENV, EngineStatus, SELFTEST_TIMEOUT};

/// Finds the engine and runs its self-test. Never fails: a missing or broken
/// engine is reported in the status, so the Settings page can show it.
#[tauri::command]
pub async fn get_recognition_status<R: Runtime>(app: AppHandle<R>) -> EngineStatus {
    let override_path = std::env::var_os(ENGINE_ENV).map(PathBuf::from);
    let resource_dir = app.path().resource_dir().ok();
    let location = recognition::locate(
        override_path.as_deref(),
        resource_dir.as_deref(),
        recognition::development_checkout().as_deref(),
    );
    match &location {
        Some(found) => log::info!("recognition engine: {found:?}"),
        None => log::warn!("recognition engine not found"),
    }
    recognition::check(location.as_ref(), SELFTEST_TIMEOUT).await
}
