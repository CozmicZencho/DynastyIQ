//! Database backups.
//!
//! Backups are complete copies of the database (`VACUUM INTO`), stored in the
//! app's `backups` folder. Policy:
//!
//! | Kind | Taken | Kept |
//! | --- | --- | --- |
//! | Scheduled | every 6 hours, while the app is open and at start-up | newest 4 (a full day) |
//! | Pre-upgrade | before a new app version changes the database | newest 3 |
//! | Pre-restore | before a backup is restored over the current data | newest 3 |
//! | Manual | when the user clicks "Back up now" | until the user deletes them |

use std::path::{Path, PathBuf};

use jiff::civil::DateTime;
use jiff::tz::Offset;
use jiff::{SignedDuration, Timestamp};
use serde::Serialize;
use sqlx::migrate::Migrator;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, SqlitePool};

use crate::error::{AppError, AppResult};

pub const SCHEDULE_INTERVAL: SignedDuration = SignedDuration::from_hours(6);
pub const SCHEDULED_KEEP: usize = 4;
pub const PRE_UPGRADE_KEEP: usize = 3;
pub const PRE_RESTORE_KEEP: usize = 3;

/// UTC; the trailing `Z` is literal.
const TIMESTAMP_FORMAT: &str = "%Y%m%dT%H%M%SZ";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum BackupKind {
    Scheduled,
    Manual,
    PreUpgrade,
    PreRestore,
}

impl BackupKind {
    const ALL: [BackupKind; 4] = [
        Self::Scheduled,
        Self::Manual,
        Self::PreUpgrade,
        Self::PreRestore,
    ];

    fn prefix(self) -> &'static str {
        match self {
            Self::Scheduled => "scheduled",
            Self::Manual => "manual",
            Self::PreUpgrade => "pre-upgrade",
            Self::PreRestore => "pre-restore",
        }
    }

    /// How many backups of this kind are kept; `None` means all.
    pub fn keep(self) -> Option<usize> {
        match self {
            Self::Scheduled => Some(SCHEDULED_KEEP),
            Self::Manual => None,
            Self::PreUpgrade => Some(PRE_UPGRADE_KEEP),
            Self::PreRestore => Some(PRE_RESTORE_KEEP),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub file_name: String,
    pub kind: BackupKind,
    /// UTC, RFC 3339.
    pub created_at: String,
    pub size_bytes: u64,
}

impl BackupInfo {
    fn created(&self) -> Timestamp {
        self.created_at.parse().unwrap_or(Timestamp::UNIX_EPOCH)
    }
}

/// Reads a backup's kind and time from its file name, e.g. `scheduled-20261207T171500Z.db`.
pub fn parse_file_name(file_name: &str) -> Option<(BackupKind, Timestamp)> {
    let stem = file_name.strip_suffix(".db")?;
    BackupKind::ALL.into_iter().find_map(|kind| {
        let rest = stem.strip_prefix(kind.prefix())?.strip_prefix('-')?;
        let timestamp = rest.get(..16)?;
        let suffix = &rest[16..];
        if !(suffix.is_empty()
            || suffix
                .strip_prefix('-')
                .is_some_and(|n| n.chars().all(|c| c.is_ascii_digit()) && !n.is_empty()))
        {
            return None;
        }
        let civil = DateTime::strptime(TIMESTAMP_FORMAT, timestamp).ok()?;
        let time = Offset::UTC.to_timestamp(civil).ok()?;
        Some((kind, time))
    })
}

/// All backups, newest first.
pub fn list(dir: &Path) -> AppResult<Vec<BackupInfo>> {
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.into()),
    };
    let mut backups = Vec::new();
    for entry in entries {
        let entry = entry?;
        let file_name = entry.file_name().to_string_lossy().into_owned();
        let Some((kind, time)) = parse_file_name(&file_name) else {
            continue;
        };
        backups.push(BackupInfo {
            file_name,
            kind,
            created_at: rfc3339(time),
            size_bytes: entry.metadata().map(|m| m.len()).unwrap_or(0),
        });
    }
    backups.sort_by(|a, b| {
        b.created()
            .cmp(&a.created())
            .then_with(|| b.file_name.cmp(&a.file_name))
    });
    Ok(backups)
}

/// RFC 3339 in UTC, to the second, e.g. `2026-12-07T17:15:00Z`.
fn rfc3339(time: Timestamp) -> String {
    format!("{time:.0}")
}

/// Whether the regular six-hourly backup should be taken now.
pub fn scheduled_backup_due(backups: &[BackupInfo], now: Timestamp) -> bool {
    match backups
        .iter()
        .filter(|b| b.kind == BackupKind::Scheduled)
        .map(BackupInfo::created)
        .max()
    {
        None => true,
        // A backup "in the future" means the clock changed; take a fresh one.
        Some(last) => now - last >= SCHEDULE_INTERVAL || last > now + SignedDuration::from_mins(5),
    }
}

/// Copies the database into a new backup file, then removes old backups of the same kind.
pub async fn create(
    pool: &SqlitePool,
    dir: &Path,
    kind: BackupKind,
    now: Timestamp,
) -> AppResult<BackupInfo> {
    tokio::fs::create_dir_all(dir).await?;
    let base = format!("{}-{}", kind.prefix(), now.strftime(TIMESTAMP_FORMAT));
    let mut file_name = format!("{base}.db");
    let mut n = 2;
    while dir.join(&file_name).exists() {
        file_name = format!("{base}-{n}.db");
        n += 1;
    }
    let target = dir.join(&file_name);
    let staging = dir.join(format!("{file_name}.partial"));
    let _ = tokio::fs::remove_file(&staging).await;

    // VACUUM INTO writes a consistent, compacted copy even while the app is using the database.
    if let Err(error) = sqlx::query("VACUUM INTO ?")
        .bind(staging.to_string_lossy().as_ref())
        .execute(pool)
        .await
    {
        log::error!("backup failed: {error}");
        let _ = tokio::fs::remove_file(&staging).await;
        return Err(AppError::Backup("The backup could not be created.".into()));
    }
    tokio::fs::rename(&staging, &target).await?;

    prune(dir, kind)?;
    let info = BackupInfo {
        file_name,
        kind,
        created_at: rfc3339(now),
        size_bytes: std::fs::metadata(&target).map(|m| m.len()).unwrap_or(0),
    };
    log::info!("created {} backup {}", kind.prefix(), info.file_name);
    Ok(info)
}

/// Deletes the oldest backups of a kind beyond the number kept.
pub fn prune(dir: &Path, kind: BackupKind) -> AppResult<Vec<String>> {
    let Some(keep) = kind.keep() else {
        return Ok(Vec::new());
    };
    let mut removed = Vec::new();
    for old in list(dir)?.into_iter().filter(|b| b.kind == kind).skip(keep) {
        std::fs::remove_file(dir.join(&old.file_name))?;
        removed.push(old.file_name);
    }
    Ok(removed)
}

/// Finds a backup by file name. Only plain backup file names in the backups folder are accepted.
pub fn find(dir: &Path, file_name: &str) -> AppResult<PathBuf> {
    if parse_file_name(file_name).is_none() || file_name.contains(['/', '\\']) {
        return Err(AppError::not_found(format!("Backup \"{file_name}\"")));
    }
    let path = dir.join(file_name);
    if !path.is_file() {
        return Err(AppError::not_found(format!("Backup \"{file_name}\"")));
    }
    Ok(path)
}

pub async fn delete(dir: &Path, file_name: &str) -> AppResult<()> {
    let path = find(dir, file_name)?;
    tokio::fs::remove_file(path).await?;
    Ok(())
}

/// Checks that a file is an intact DynastyIQ database this version can open.
pub async fn validate_backup(path: &Path, migrator: &Migrator) -> AppResult<()> {
    let invalid = || AppError::Backup("This file is not a valid DynastyIQ backup.".into());
    let mut conn = SqliteConnectOptions::new()
        .filename(path)
        .read_only(true)
        .connect()
        .await
        .map_err(|_| invalid())?;

    let integrity: String = sqlx::query_scalar("PRAGMA integrity_check")
        .fetch_one(&mut conn)
        .await
        .map_err(|_| invalid())?;
    if integrity != "ok" {
        return Err(AppError::Backup(
            "This backup is damaged and cannot be restored.".into(),
        ));
    }
    let versions: Vec<i64> =
        sqlx::query_scalar("SELECT version FROM _sqlx_migrations WHERE success = 1")
            .fetch_all(&mut conn)
            .await
            .map_err(|_| invalid())?;
    let known: Vec<i64> = migrator.iter().map(|m| m.version).collect();
    if versions.iter().any(|v| !known.contains(v)) {
        return Err(AppError::Backup(
            "This backup was made by a newer version of DynastyIQ. Update DynastyIQ to restore it."
                .into(),
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(text: &str) -> Timestamp {
        text.parse().unwrap()
    }

    fn info(kind: BackupKind, created_at: &str) -> BackupInfo {
        BackupInfo {
            file_name: String::new(),
            kind,
            created_at: created_at.into(),
            size_bytes: 0,
        }
    }

    #[test]
    fn file_names_round_trip() {
        assert_eq!(
            parse_file_name("scheduled-20261207T171500Z.db"),
            Some((BackupKind::Scheduled, at("2026-12-07T17:15:00Z")))
        );
        assert_eq!(
            parse_file_name("pre-upgrade-20261207T171500Z-2.db"),
            Some((BackupKind::PreUpgrade, at("2026-12-07T17:15:00Z")))
        );
        for bad in [
            "dynastyiq.db",
            "scheduled-2026.db",
            "manual-20261207T171500Z.db.partial",
            "../manual-20261207T171500Z.db",
            "manual-20261207T171500Zx.db",
        ] {
            assert_eq!(parse_file_name(bad), None, "{bad}");
        }
    }

    #[test]
    fn a_backup_is_due_every_six_hours() {
        let now = at("2026-12-07T18:00:00Z");
        assert!(scheduled_backup_due(&[], now));
        assert!(!scheduled_backup_due(
            &[info(BackupKind::Scheduled, "2026-12-07T12:00:01Z")],
            now
        ));
        assert!(scheduled_backup_due(
            &[info(BackupKind::Scheduled, "2026-12-07T12:00:00Z")],
            now
        ));
        // Other kinds do not count toward the schedule.
        assert!(scheduled_backup_due(
            &[info(BackupKind::Manual, "2026-12-07T17:59:00Z")],
            now
        ));
        // A clock that went backwards.
        assert!(scheduled_backup_due(
            &[info(BackupKind::Scheduled, "2026-12-08T09:00:00Z")],
            now
        ));
    }
}
