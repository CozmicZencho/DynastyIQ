//! CSV export.

use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use super::database::DatabaseState;
use crate::database::csv_export::{self, ExportResult};
use crate::error::{AppError, AppResult};
use crate::models::csv_export::{ExportTable, validated_tables};

/// Asks where to save, then writes the picked tables as CSV files into a new
/// folder there. `None` when the user closes the folder window. The window
/// itself is opened from Rust, so the webview is granted no file access.
#[tauri::command]
pub async fn export_csv(
    app: AppHandle,
    state: State<'_, DatabaseState>,
    dynasty_id: i64,
    season_id: Option<i64>,
    tables: Vec<ExportTable>,
) -> AppResult<Option<ExportResult>> {
    // Check the choices before asking for a folder.
    validated_tables(&tables)?;
    let pool = state.get()?.pool().await;

    let (tx, rx) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title("Choose where to save the CSV files")
        .pick_folder(move |folder| {
            let _ = tx.send(folder);
        });
    let Some(folder) = rx.await.ok().flatten() else {
        return Ok(None);
    };
    let folder = folder.into_path().map_err(|_| {
        AppError::validation(
            "folder",
            "That folder can't be used. Pick a folder on this computer.",
        )
    })?;

    let date = jiff::Timestamp::now().strftime("%Y-%m-%d").to_string();
    let result = csv_export::write(&pool, dynasty_id, season_id, &tables, &folder, &date).await?;
    log::info!("exported {} CSV files", result.files.len());
    Ok(Some(result))
}
