//! Opening, creating, and upgrading the database.

mod common;

use dynastyiq_lib::database::backup::{self, BackupKind};
use dynastyiq_lib::database::{self, Database, MIGRATOR};
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{ConnectOptions, Connection};

#[tokio::test]
async fn a_new_database_is_created_with_the_full_schema() {
    let t = common::open().await;
    assert!(t.db.path().exists());

    let latest = MIGRATOR.iter().map(|m| m.version).max().unwrap();
    assert_eq!(database::schema_version(&t.pool).await.unwrap(), latest);

    let tables: Vec<String> = sqlx::query_scalar(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%' ORDER BY name",
    )
    .fetch_all(&t.pool)
    .await
    .unwrap();
    assert_eq!(
        tables,
        [
            "coach",
            "coaching_stint",
            "dynasty",
            "game",
            "game_period_score",
            "game_team_stats",
            "player",
            "player_game_passing",
            "player_game_receiving",
            "player_game_rushing",
            "player_season",
            "screenshot_import",
            "season",
            "team",
            "team_alias",
            "team_season",
        ]
    );
    // A brand-new database has nothing to back up before its first upgrade.
    assert!(backup::list(t.db.backups_dir()).unwrap().is_empty());
}

#[tokio::test]
async fn foreign_keys_are_enforced() {
    let t = common::open().await;
    let enabled: i64 = sqlx::query_scalar("PRAGMA foreign_keys")
        .fetch_one(&t.pool)
        .await
        .unwrap();
    assert_eq!(enabled, 1);
    let error =
        sqlx::query("INSERT INTO coach (dynasty_id, first_name, last_name) VALUES (999, 'A', 'B')")
            .execute(&t.pool)
            .await
            .unwrap_err();
    assert!(error.to_string().contains("FOREIGN KEY"));
}

#[tokio::test]
async fn reopening_keeps_data_and_takes_no_upgrade_backup() {
    let t = common::open().await;
    let sample = common::sample(&t.pool).await;
    t.db.close().await;

    let reopened = Database::open_in(t.dir.path()).await.unwrap();
    let pool = reopened.pool().await;
    let dynasty = database::dynasties::get(&pool, sample.dynasty.id)
        .await
        .unwrap();
    assert_eq!(dynasty.name, "Terps Dynasty");
    assert!(backup::list(reopened.backups_dir()).unwrap().is_empty());
}

#[tokio::test]
async fn an_existing_database_is_backed_up_before_upgrading() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join(database::DATABASE_FILE_NAME);
    // An older database: it has data but none of the current migrations.
    {
        let mut conn = SqliteConnectOptions::new()
            .filename(&path)
            .create_if_missing(true)
            .connect()
            .await
            .unwrap();
        sqlx::query("CREATE TABLE notes (text TEXT)")
            .execute(&mut conn)
            .await
            .unwrap();
        conn.close().await.unwrap();
    }

    let db = Database::open_in(dir.path()).await.unwrap();

    let backups = backup::list(db.backups_dir()).unwrap();
    assert_eq!(backups.len(), 1);
    assert_eq!(backups[0].kind, BackupKind::PreUpgrade);
    assert_eq!(common::count(&db.pool().await, "notes").await, 0);
}

#[tokio::test]
async fn a_database_from_a_newer_version_is_refused() {
    let t = common::open().await;
    sqlx::query(
        "INSERT INTO _sqlx_migrations (version, description, success, checksum, execution_time)
         VALUES (99990101000000, 'from the future', 1, x'00', 0)",
    )
    .execute(&t.pool)
    .await
    .unwrap();
    t.db.close().await;

    let error = Database::open_in(t.dir.path())
        .await
        .err()
        .expect("should refuse");
    assert_eq!(
        error.to_string(),
        "This database was created by a newer version of DynastyIQ. Update DynastyIQ to open it."
    );
}
