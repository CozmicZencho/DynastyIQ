//! Database status, backups, and restore.

use std::sync::Arc;

use tauri::State;

use crate::database::backup::{self, BackupInfo, BackupKind};
use crate::database::{Database, DatabaseStatus};
use crate::error::{AppError, AppResult};

/// The database, or why it could not be opened. The app still starts when
/// the database fails, so the user can see the problem on the Settings page.
pub enum DatabaseState {
    Ready(Arc<Database>),
    Failed(String),
}

impl DatabaseState {
    pub fn get(&self) -> AppResult<Arc<Database>> {
        match self {
            Self::Ready(db) => Ok(db.clone()),
            Self::Failed(message) => Err(AppError::Database(message.clone())),
        }
    }
}

#[tauri::command]
pub async fn get_database_status(state: State<'_, DatabaseState>) -> AppResult<DatabaseStatus> {
    state.get()?.status().await
}

#[tauri::command]
pub async fn create_backup(state: State<'_, DatabaseState>) -> AppResult<BackupInfo> {
    state.get()?.backup(BackupKind::Manual).await
}

#[tauri::command]
pub async fn restore_backup(
    state: State<'_, DatabaseState>,
    file_name: String,
) -> AppResult<DatabaseStatus> {
    let db = state.get()?;
    db.restore(&file_name).await?;
    db.status().await
}

#[tauri::command]
pub async fn delete_backup(state: State<'_, DatabaseState>, file_name: String) -> AppResult<()> {
    let db = state.get()?;
    backup::delete(db.backups_dir(), &file_name).await
}
