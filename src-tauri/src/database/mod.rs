//! The local SQLite database.
//!
//! All data lives in one file, `dynastyiq.db`, in the app's data folder.
//! Schema changes ship as migrations (`src-tauri/migrations/`) and are
//! applied when the app starts; an existing database is backed up first.

pub mod all_americans;
pub mod backup;
pub mod career;
pub mod career_dashboard;
pub mod coaches;
pub mod csv_export;
pub mod dynasties;
pub mod game_moments;
pub mod game_page;
pub mod games;
pub mod imports;
pub mod national_ranks;
pub mod opponents;
pub mod overview;
pub mod player_awards;
pub mod player_profiles;
pub mod players;
pub mod playoffs;
pub mod polls;
pub mod records_book;
pub mod roster;
pub mod schedule;
pub mod scouting;
pub mod season_deletion;
pub mod season_players;
pub mod season_stats;
pub mod season_sums;
pub mod seasons;
pub mod situations;
pub mod stats;
pub mod stints;
pub mod team_efficiency;
pub mod team_trends;
pub mod teams;

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::str::FromStr;
use std::time::Duration;

use serde::Serialize;
use sqlx::SqlitePool;
use sqlx::migrate::Migrator;
use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous};
use tokio::sync::RwLock;

use crate::error::{AppError, AppResult};
use backup::{BackupInfo, BackupKind};

pub const DATABASE_FILE_NAME: &str = "dynastyiq.db";
pub const BACKUPS_FOLDER_NAME: &str = "backups";

/// Migrations are compiled into the app.
pub static MIGRATOR: Migrator = sqlx::migrate!("./migrations");

pub struct Database {
    path: PathBuf,
    backups_dir: PathBuf,
    /// Replaced when a backup is restored, so it sits behind a lock.
    pool: RwLock<SqlitePool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseStatus {
    pub path: String,
    pub size_bytes: u64,
    pub schema_version: i64,
    pub backups_dir: String,
    pub backups: Vec<BackupInfo>,
    pub last_backup_at: Option<String>,
}

impl Database {
    /// Opens (or creates) the database in the app's data folder.
    pub async fn open_in(data_dir: &Path) -> AppResult<Self> {
        Self::open(
            &data_dir.join(DATABASE_FILE_NAME),
            &data_dir.join(BACKUPS_FOLDER_NAME),
        )
        .await
    }

    pub async fn open(path: &Path, backups_dir: &Path) -> AppResult<Self> {
        if let Some(parent) = path.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }
        tokio::fs::create_dir_all(backups_dir).await?;
        let pool = connect(path).await?;
        upgrade(&pool, backups_dir).await?;
        log::info!("database ready at {}", path.display());
        Ok(Self {
            path: path.to_owned(),
            backups_dir: backups_dir.to_owned(),
            pool: RwLock::new(pool),
        })
    }

    /// A connection pool for queries. Cheap to call; the pool is shared.
    pub async fn pool(&self) -> SqlitePool {
        self.pool.read().await.clone()
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    pub fn backups_dir(&self) -> &Path {
        &self.backups_dir
    }

    pub async fn status(&self) -> AppResult<DatabaseStatus> {
        let pool = self.pool().await;
        let backups = backup::list(&self.backups_dir)?;
        let last_backup_at = backups.first().map(|b| b.created_at.clone());
        Ok(DatabaseStatus {
            path: self.path.display().to_string(),
            size_bytes: file_size(&self.path) + file_size(&wal_path(&self.path)),
            schema_version: schema_version(&pool).await?,
            backups_dir: self.backups_dir.display().to_string(),
            backups,
            last_backup_at,
        })
    }

    pub async fn backup(&self, kind: BackupKind) -> AppResult<BackupInfo> {
        let pool = self.pool().await;
        backup::create(&pool, &self.backups_dir, kind, jiff::Timestamp::now()).await
    }

    /// Takes the regular backup if the last one is old enough. Returns it if one was taken.
    pub async fn backup_if_due(&self) -> AppResult<Option<BackupInfo>> {
        let now = jiff::Timestamp::now();
        if !backup::scheduled_backup_due(&backup::list(&self.backups_dir)?, now) {
            return Ok(None);
        }
        let pool = self.pool().await;
        backup::create(&pool, &self.backups_dir, BackupKind::Scheduled, now)
            .await
            .map(Some)
    }

    /// Replaces the current data with a backup. The current data is backed up first.
    pub async fn restore(&self, file_name: &str) -> AppResult<()> {
        let source = backup::find(&self.backups_dir, file_name)?;
        backup::validate_backup(&source, &MIGRATOR).await?;

        // Hold the lock for the whole swap so nothing reads a half-restored database.
        let mut pool = self.pool.write().await;
        let safety = backup::create(
            &pool,
            &self.backups_dir,
            BackupKind::PreRestore,
            jiff::Timestamp::now(),
        )
        .await?;
        pool.close().await;

        if let Err(error) = replace_database_file(&source, &self.path).await {
            log::error!("restore failed while copying {}: {error}", source.display());
            *pool = connect(&self.path).await?;
            return Err(AppError::Backup(
                "The backup could not be restored. Your data was not changed.".into(),
            ));
        }

        match connect_and_upgrade(&self.path, &self.backups_dir).await {
            Ok(restored) => {
                *pool = restored;
                log::info!("restored database from {file_name}");
                Ok(())
            }
            Err(error) => {
                log::error!(
                    "restored database could not be opened: {error}; putting the previous data back"
                );
                let safety_path = self.backups_dir.join(&safety.file_name);
                replace_database_file(&safety_path, &self.path).await?;
                *pool = connect(&self.path).await?;
                Err(AppError::Backup(
                    "The backup could not be opened. Your previous data was put back.".into(),
                ))
            }
        }
    }

    pub async fn close(&self) {
        self.pool.read().await.close().await;
    }
}

async fn connect(path: &Path) -> AppResult<SqlitePool> {
    let options = SqliteConnectOptions::from_str("sqlite://")
        .map_err(AppError::from)?
        .filename(path)
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal)
        .synchronous(SqliteSynchronous::Normal)
        .busy_timeout(Duration::from_secs(5));
    Ok(SqlitePoolOptions::new()
        .max_connections(4)
        .connect_with(options)
        .await?)
}

async fn connect_and_upgrade(path: &Path, backups_dir: &Path) -> AppResult<SqlitePool> {
    let pool = connect(path).await?;
    if let Err(error) = upgrade(&pool, backups_dir).await {
        pool.close().await;
        return Err(error);
    }
    Ok(pool)
}

/// Applies pending migrations, backing up an existing database first.
async fn upgrade(pool: &SqlitePool, backups_dir: &Path) -> AppResult<()> {
    let applied = applied_versions(pool).await?;
    let pending: Vec<i64> = MIGRATOR
        .iter()
        .map(|m| m.version)
        .filter(|v| !applied.contains(v))
        .collect();
    if pending.is_empty() {
        // Still run the migrator: it reports a database from a newer app version.
        MIGRATOR.run(pool).await?;
        return Ok(());
    }
    if has_tables(pool).await? {
        let info = backup::create(
            pool,
            backups_dir,
            BackupKind::PreUpgrade,
            jiff::Timestamp::now(),
        )
        .await?;
        log::info!(
            "backed up the database to {} before upgrading",
            info.file_name
        );
    }
    MIGRATOR.run(pool).await?;
    log::info!(
        "database upgraded to version {}",
        pending.iter().max().copied().unwrap_or_default()
    );
    Ok(())
}

async fn applied_versions(pool: &SqlitePool) -> AppResult<HashSet<i64>> {
    let exists: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '_sqlx_migrations')",
    )
    .fetch_one(pool)
    .await?;
    if !exists {
        return Ok(HashSet::new());
    }
    let versions: Vec<i64> =
        sqlx::query_scalar("SELECT version FROM _sqlx_migrations WHERE success = 1")
            .fetch_all(pool)
            .await?;
    Ok(versions.into_iter().collect())
}

async fn has_tables(pool: &SqlitePool) -> AppResult<bool> {
    Ok(
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table')")
            .fetch_one(pool)
            .await?,
    )
}

pub async fn schema_version(pool: &SqlitePool) -> AppResult<i64> {
    Ok(applied_versions(pool).await?.into_iter().max().unwrap_or(0))
}

async fn replace_database_file(source: &Path, target: &Path) -> std::io::Result<()> {
    let staging = target.with_extension("db.restoring");
    tokio::fs::copy(source, &staging).await?;
    for extra in [wal_path(target), shm_path(target)] {
        match tokio::fs::remove_file(&extra).await {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e),
            _ => {}
        }
    }
    tokio::fs::rename(&staging, target).await
}

fn wal_path(path: &Path) -> PathBuf {
    PathBuf::from(format!("{}-wal", path.display()))
}

fn shm_path(path: &Path) -> PathBuf {
    PathBuf::from(format!("{}-shm", path.display()))
}

fn file_size(path: &Path) -> u64 {
    std::fs::metadata(path).map(|m| m.len()).unwrap_or(0)
}

/// Turns "no rows" into a not-found error naming the record.
pub(crate) fn found<T>(record: Option<T>, what: impl Into<String>) -> AppResult<T> {
    record.ok_or_else(|| AppError::not_found(what))
}

/// Which dynasty a record belongs to. Used to keep records from different
/// dynasties from being linked together.
pub(crate) mod ownership {
    use sqlx::SqlitePool;

    use super::found;
    use crate::error::AppResult;

    async fn dynasty_of(
        pool: &SqlitePool,
        sql: &'static str,
        id: i64,
        what: &str,
    ) -> AppResult<i64> {
        let dynasty: Option<i64> = sqlx::query_scalar(sql)
            .bind(id)
            .fetch_optional(pool)
            .await?;
        found(dynasty, format!("{what} {id}"))
    }

    pub async fn dynasty(pool: &SqlitePool, id: i64) -> AppResult<i64> {
        dynasty_of(pool, "SELECT id FROM dynasty WHERE id = ?", id, "Dynasty").await
    }
    pub async fn coach(pool: &SqlitePool, id: i64) -> AppResult<i64> {
        dynasty_of(
            pool,
            "SELECT dynasty_id FROM coach WHERE id = ?",
            id,
            "Coach",
        )
        .await
    }
    pub async fn team(pool: &SqlitePool, id: i64) -> AppResult<i64> {
        dynasty_of(pool, "SELECT dynasty_id FROM team WHERE id = ?", id, "Team").await
    }
    pub async fn season(pool: &SqlitePool, id: i64) -> AppResult<i64> {
        dynasty_of(
            pool,
            "SELECT dynasty_id FROM season WHERE id = ?",
            id,
            "Season",
        )
        .await
    }
    pub async fn player(pool: &SqlitePool, id: i64) -> AppResult<i64> {
        dynasty_of(
            pool,
            "SELECT dynasty_id FROM player WHERE id = ?",
            id,
            "Player",
        )
        .await
    }
    pub async fn game(pool: &SqlitePool, id: i64) -> AppResult<i64> {
        dynasty_of(
            pool,
            "SELECT s.dynasty_id FROM game g JOIN season s ON s.id = g.season_id WHERE g.id = ?",
            id,
            "Game",
        )
        .await
    }
    pub async fn team_season(pool: &SqlitePool, id: i64) -> AppResult<i64> {
        dynasty_of(
            pool,
            "SELECT t.dynasty_id FROM team_season ts JOIN team t ON t.id = ts.team_id WHERE ts.id = ?",
            id,
            "Team season",
        )
        .await
    }
}

/// Fails unless every record belongs to the same dynasty.
pub(crate) fn same_dynasty(expected: i64, actual: i64, field: &str, what: &str) -> AppResult<()> {
    if expected != actual {
        return Err(AppError::validation(
            field,
            format!("{what} belongs to a different dynasty."),
        ));
    }
    Ok(())
}
