//! Application logging.
//!
//! Rust and frontend messages share one log. They are written to the
//! terminal during development and to `DynastyIQ.log` in the app's log
//! folder (shown on the Settings page), which rotates at 5 MB.

use tauri::Runtime;
use tauri::plugin::TauriPlugin;
use tauri_plugin_log::{RotationStrategy, Target, TargetKind};

const LOG_FILE_NAME: &str = "DynastyIQ";
const MAX_LOG_FILE_BYTES: u128 = 5 * 1024 * 1024;

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    let level = if cfg!(debug_assertions) {
        log::LevelFilter::Debug
    } else {
        log::LevelFilter::Info
    };

    tauri_plugin_log::Builder::new()
        .clear_targets()
        .targets([
            Target::new(TargetKind::Stdout),
            Target::new(TargetKind::LogDir {
                file_name: Some(LOG_FILE_NAME.into()),
            }),
        ])
        .level(level)
        // Dependencies are noisy at debug level.
        .level_for("tao", log::LevelFilter::Info)
        .level_for("wry", log::LevelFilter::Info)
        .max_file_size(MAX_LOG_FILE_BYTES)
        .rotation_strategy(RotationStrategy::KeepSome(5))
        .build()
}
