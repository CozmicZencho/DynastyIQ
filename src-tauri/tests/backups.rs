//! Backups: taking them, keeping the right number, restoring, and refusing bad files.

mod common;

use common::{count, sample};
use dynastyiq_lib::database::backup::{self, BackupKind, SCHEDULED_KEEP};
use dynastyiq_lib::database::{MIGRATOR, dynasties};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::DynastyInput;
use jiff::{SignedDuration, Timestamp};

fn kinds(dir: &std::path::Path) -> Vec<BackupKind> {
    backup::list(dir).unwrap().iter().map(|b| b.kind).collect()
}

#[tokio::test]
async fn a_manual_backup_is_a_complete_copy() {
    let t = common::open().await;
    sample(&t.pool).await;
    let info = t.db.backup(BackupKind::Manual).await.unwrap();

    assert!(info.file_name.starts_with("manual-") && info.file_name.ends_with(".db"));
    assert!(info.size_bytes > 0);
    backup::validate_backup(&t.db.backups_dir().join(&info.file_name), &MIGRATOR)
        .await
        .unwrap();

    let status = t.db.status().await.unwrap();
    assert_eq!(status.backups, vec![info.clone()]);
    assert_eq!(status.last_backup_at, Some(info.created_at));
    let latest = dynastyiq_lib::database::MIGRATOR
        .iter()
        .map(|m| m.version)
        .max();
    assert_eq!(Some(status.schema_version), latest);
    assert!(status.size_bytes > 0);
}

#[tokio::test]
async fn four_scheduled_backups_are_kept_and_manual_ones_are_never_removed() {
    let t = common::open().await;
    let dir = t.db.backups_dir();
    let start: Timestamp = "2026-12-07T00:00:00Z".parse().unwrap();
    backup::create(&t.pool, dir, BackupKind::Manual, start)
        .await
        .unwrap();
    // Two days of backups every six hours.
    for i in 0..8 {
        backup::create(
            &t.pool,
            dir,
            BackupKind::Scheduled,
            start + SignedDuration::from_hours(6 * i),
        )
        .await
        .unwrap();
    }

    let scheduled: Vec<String> = backup::list(dir)
        .unwrap()
        .into_iter()
        .filter(|b| b.kind == BackupKind::Scheduled)
        .map(|b| b.file_name)
        .collect();
    assert_eq!(SCHEDULED_KEEP, 4);
    assert_eq!(
        scheduled,
        [
            "scheduled-20261208T180000Z.db",
            "scheduled-20261208T120000Z.db",
            "scheduled-20261208T060000Z.db",
            "scheduled-20261208T000000Z.db",
        ]
    );
    assert_eq!(
        kinds(dir)
            .iter()
            .filter(|k| **k == BackupKind::Manual)
            .count(),
        1
    );
}

#[tokio::test]
async fn a_scheduled_backup_is_taken_only_when_due() {
    let t = common::open().await;
    let first = t.db.backup_if_due().await.unwrap();
    assert_eq!(
        first.map(|b| b.kind),
        Some(BackupKind::Scheduled),
        "no backups yet, so one is due"
    );
    assert!(
        t.db.backup_if_due().await.unwrap().is_none(),
        "the next one is six hours away"
    );

    // A manual backup does not reset the schedule.
    let t = common::open().await;
    t.db.backup(BackupKind::Manual).await.unwrap();
    assert!(t.db.backup_if_due().await.unwrap().is_some());
}

#[tokio::test]
async fn restoring_brings_back_the_old_data_and_keeps_a_safety_copy() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let saved = t.db.backup(BackupKind::Manual).await.unwrap();

    // Changes made after the backup.
    dynasties::delete(&t.pool, s.dynasty.id).await.unwrap();
    dynasties::create(
        &t.pool,
        DynastyInput {
            name: "Ducks".into(),
            game_title: None,
            start_year: 2030,
        },
    )
    .await
    .unwrap();

    t.db.restore(&saved.file_name).await.unwrap();
    let pool = t.db.pool().await;
    let names: Vec<String> = dynasties::list(&pool)
        .await
        .unwrap()
        .into_iter()
        .map(|d| d.name)
        .collect();
    assert_eq!(names, ["Terps Dynasty"]);
    assert_eq!(count(&pool, "team").await, 3);

    // The data from before the restore is in a pre-restore backup, so the restore can be undone.
    let safety = backup::list(t.db.backups_dir())
        .unwrap()
        .into_iter()
        .find(|b| b.kind == BackupKind::PreRestore)
        .expect("a pre-restore backup");
    t.db.restore(&safety.file_name).await.unwrap();
    let pool = t.db.pool().await;
    let names: Vec<String> = dynasties::list(&pool)
        .await
        .unwrap()
        .into_iter()
        .map(|d| d.name)
        .collect();
    assert_eq!(names, ["Ducks"]);
}

#[tokio::test]
async fn files_that_are_not_backups_are_refused() {
    let t = common::open().await;
    sample(&t.pool).await;
    let dir = t.db.backups_dir();

    for name in [
        "../dynastyiq.db",
        "manual-20261207T000000Z.db/../x",
        "notes.txt",
        "manual-yesterday.db",
    ] {
        assert!(
            matches!(t.db.restore(name).await, Err(AppError::NotFound(_))),
            "{name}"
        );
    }
    assert!(matches!(
        t.db.restore("manual-20261207T000000Z.db").await,
        Err(AppError::NotFound(_))
    ));

    std::fs::write(dir.join("manual-20261207T000000Z.db"), b"not a database").unwrap();
    let error =
        t.db.restore("manual-20261207T000000Z.db")
            .await
            .unwrap_err();
    assert_eq!(
        error.to_string(),
        "This file is not a valid DynastyIQ backup."
    );
    assert_eq!(
        count(&t.db.pool().await, "team").await,
        3,
        "the current data is untouched"
    );
    assert!(
        !kinds(dir).contains(&BackupKind::PreRestore),
        "nothing is restored, so no safety copy"
    );
}

#[tokio::test]
async fn backups_from_a_newer_version_are_refused() {
    let t = common::open().await;
    let info = t.db.backup(BackupKind::Manual).await.unwrap();
    let path = t.db.backups_dir().join(&info.file_name);
    let newer = sqlx::SqlitePool::connect(&format!("sqlite://{}", path.display()))
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time) \
         VALUES (99990101000000, 'future', 1, x'00', 0)",
    )
    .execute(&newer)
    .await
    .unwrap();
    newer.close().await;

    let error = t.db.restore(&info.file_name).await.unwrap_err();
    assert_eq!(
        error.to_string(),
        "This backup was made by a newer version of DynastyIQ. Update DynastyIQ to restore it."
    );
}

#[tokio::test]
async fn deleting_a_backup() {
    let t = common::open().await;
    let info = t.db.backup(BackupKind::Manual).await.unwrap();
    backup::delete(t.db.backups_dir(), &info.file_name)
        .await
        .unwrap();
    assert!(backup::list(t.db.backups_dir()).unwrap().is_empty());
    assert!(matches!(
        backup::delete(t.db.backups_dir(), &info.file_name).await,
        Err(AppError::NotFound(_))
    ));
}
