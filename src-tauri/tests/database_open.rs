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
            "all_american",
            "coach",
            "coaching_stint",
            "dynasty",
            "dynasty_poll",
            "game",
            "game_period_score",
            "game_team_stats",
            "player",
            "player_award",
            "player_game_passing",
            "player_game_receiving",
            "player_game_rushing",
            "player_national_rank",
            "player_season",
            "player_season_defense",
            "player_season_passing",
            "player_season_receiving",
            "player_season_rushing",
            "playoff_result",
            "playoff_seed",
            "poll_entry",
            "poll_release",
            "scouted_player",
            "screenshot_import",
            "season",
            "team",
            "team_alias",
            "team_conference",
            "team_season",
            "team_season_rank",
            "team_season_stats",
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

/// A database from v0.2 (schema version 1) upgrades to the current schema
/// without losing data: ranks become AP poll ranks and redshirts carry over.
#[tokio::test]
async fn a_v0_2_database_upgrades_and_keeps_its_data() {
    let dir = tempfile::tempdir().unwrap();
    let pool = database_at_version(dir.path(), 1).await;
    for sql in [
        "INSERT INTO dynasty (id, name, start_year) VALUES (1, 'Terps', 2026)",
        "INSERT INTO team (id, dynasty_id, school_name) VALUES (1, 1, 'Maryland')",
        "INSERT INTO season (id, dynasty_id, year) VALUES (1, 1, 2026)",
        "INSERT INTO team_season (id, team_id, season_id, conference, preseason_rank, final_rank)
         VALUES (1, 1, 1, 'Big Ten', 18, 4)",
        "INSERT INTO player (id, dynasty_id, last_name) VALUES (1, 1, 'Phenix')",
        "INSERT INTO player_season (player_id, team_season_id, class_year, redshirt) VALUES (1, 1, 'SO', 1)",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;

    assert_eq!(database::schema_version(&pool).await.unwrap(), LATEST);
    let backups = backup::list(db.backups_dir()).unwrap();
    assert_eq!(backups.len(), 1);
    assert_eq!(backups[0].kind, BackupKind::PreUpgrade);

    use dynastyiq_lib::database::{players, polls, seasons};
    use dynastyiq_lib::models::{Poll, RankMoment};
    let ranks: Vec<(Poll, RankMoment, Option<i64>)> = polls::team_ranks(&pool, 1)
        .await
        .unwrap()
        .iter()
        .map(|r| (r.poll, r.moment, r.rank))
        .collect();
    assert_eq!(
        ranks,
        [
            (Poll::Ap, RankMoment::Preseason, Some(18)),
            (Poll::Ap, RankMoment::Final, Some(4))
        ]
    );
    let polls = polls::tracked(&pool, 1).await.unwrap();
    assert_eq!(polls.iter().map(|p| p.poll).collect::<Vec<_>>(), [Poll::Ap]);
    let ts = seasons::get_team_season(&pool, 1, 1)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(ts.conference.as_deref(), Some("Big Ten"));
    let roster = players::roster(&pool, 1).await.unwrap();
    assert_eq!((roster[0].redshirted, roster[0].redshirting), (true, false));
    assert_eq!(roster[0].class_label().as_deref(), Some("SO (RS)"));
}

/// A database from v0.2.1 (schema version 2) upgrades: its teams get an empty conference.
#[tokio::test]
async fn a_v0_2_1_database_upgrades_and_keeps_its_teams() {
    let dir = tempfile::tempdir().unwrap();
    let pool = database_at_version(dir.path(), 2).await;
    for sql in [
        "INSERT INTO dynasty (id, name, start_year) VALUES (1, 'Terps', 2026)",
        "INSERT INTO team (id, dynasty_id, school_name, nickname) VALUES (1, 1, 'Maryland', 'Terrapins')",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;
    assert_eq!(database::schema_version(&pool).await.unwrap(), LATEST);
    let team = dynastyiq_lib::database::teams::get(&pool, 1).await.unwrap();
    assert_eq!(team.school_name, "Maryland");
    assert_eq!(team.nickname.as_deref(), Some("Terrapins"));
    assert_eq!(team.conference, None);
    assert!(!team.fcs);
    // Each existing dynasty gets the generic FCS opponent.
    let fcs = dynastyiq_lib::database::teams::find_by_name(&pool, 1, "FCS")
        .await
        .unwrap()
        .unwrap();
    assert!(fcs.fcs);
}

/// A database from v0.5.5 (schema version 4) upgrades: it gets an empty season totals table.
#[tokio::test]
async fn a_v0_5_5_database_upgrades_and_gets_season_totals() {
    let dir = tempfile::tempdir().unwrap();
    let pool = database_at_version(dir.path(), 4).await;
    for sql in [
        "INSERT INTO dynasty (id, name, start_year) VALUES (1, 'Terps', 2026)",
        "INSERT INTO team (id, dynasty_id, school_name) VALUES (1, 1, 'Maryland')",
        "INSERT INTO season (id, dynasty_id, year) VALUES (1, 1, 2026)",
        "INSERT INTO team_season (id, team_id, season_id) VALUES (1, 1, 1)",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;
    assert_eq!(database::schema_version(&pool).await.unwrap(), LATEST);
    let (count,): (i64,) = sqlx::query_as("SELECT count(*) FROM team_season_stats")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(count, 0);
    let team = dynastyiq_lib::database::teams::get(&pool, 1).await.unwrap();
    assert_eq!(team.school_name, "Maryland");
}

/// A database from v0.5.6 (schema version 5) upgrades: it gets empty player season tables and keeps its totals.
#[tokio::test]
async fn a_v0_5_6_database_upgrades_and_gets_player_season_totals() {
    let dir = tempfile::tempdir().unwrap();
    let pool = database_at_version(dir.path(), 5).await;
    for sql in [
        "INSERT INTO dynasty (id, name, start_year) VALUES (1, 'Terps', 2026)",
        "INSERT INTO team (id, dynasty_id, school_name) VALUES (1, 1, 'Maryland')",
        "INSERT INTO season (id, dynasty_id, year) VALUES (1, 1, 2026)",
        "INSERT INTO team_season (id, team_id, season_id) VALUES (1, 1, 1)",
        "INSERT INTO team_season_stats (team_season_id, games, points) VALUES (1, 11, 739)",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;
    assert_eq!(database::schema_version(&pool).await.unwrap(), LATEST);
    for table in [
        "player_season_passing",
        "player_season_rushing",
        "player_season_receiving",
        "player_season_defense",
    ] {
        let count: i64 =
            sqlx::query_scalar(sqlx::AssertSqlSafe(format!("SELECT count(*) FROM {table}")))
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(count, 0, "{table}");
    }
    let (points,): (i64,) =
        sqlx::query_as("SELECT points FROM team_season_stats WHERE team_season_id = 1")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(points, 739);
}

/// A database from v0.5.8 (schema version 6) upgrades: roster entries keep their values and get an empty
/// NIL and dev trait.
#[tokio::test]
async fn a_v0_5_8_database_upgrades_and_keeps_its_roster() {
    let dir = tempfile::tempdir().unwrap();
    let pool = database_at_version(dir.path(), 6).await;
    for sql in [
        "INSERT INTO dynasty (id, name, start_year) VALUES (1, 'Terps', 2026)",
        "INSERT INTO team (id, dynasty_id, school_name) VALUES (1, 1, 'Maryland')",
        "INSERT INTO season (id, dynasty_id, year) VALUES (1, 1, 2026)",
        "INSERT INTO team_season (id, team_id, season_id) VALUES (1, 1, 1)",
        "INSERT INTO player (id, dynasty_id, last_name) VALUES (1, 1, 'Phenix')",
        "INSERT INTO player_season (player_id, team_season_id, class_year, redshirted, position, overall)
         VALUES (1, 1, 'SO', 1, 'QB', 81)",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;
    assert_eq!(database::schema_version(&pool).await.unwrap(), LATEST);
    let row: (String, bool, i64, Option<i64>, Option<String>) = sqlx::query_as(
        "SELECT class_year, redshirted, overall, nil, dev_trait FROM player_season WHERE player_id = 1",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(row, ("SO".into(), true, 81, None, None));
}

/// A database from v0.5.9 (schema version 7) upgrades: its seasons keep their year and have a Week 15.
#[tokio::test]
async fn a_v0_5_9_database_upgrades_and_its_seasons_keep_week_15() {
    let dir = tempfile::tempdir().unwrap();
    let pool = database_at_version(dir.path(), 7).await;
    for sql in [
        "INSERT INTO dynasty (id, name, start_year) VALUES (1, 'Terps', 2026)",
        "INSERT INTO season (id, dynasty_id, year) VALUES (1, 1, 2027)",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;
    assert_eq!(database::schema_version(&pool).await.unwrap(), LATEST);
    let row: (i64, bool) = sqlx::query_as("SELECT year, has_week_15 FROM season WHERE id = 1")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(row, (2027, true));
}

/// A database from v0.5.10 (schema version 8) upgrades: its seasons keep their data and get empty
/// All-American lists.
#[tokio::test]
async fn a_v0_5_10_database_upgrades_and_gets_all_americans() {
    let dir = tempfile::tempdir().unwrap();
    let pool = database_at_version(dir.path(), 8).await;
    for sql in [
        "INSERT INTO dynasty (id, name, start_year) VALUES (1, 'Terps', 2026)",
        "INSERT INTO team (id, dynasty_id, school_name) VALUES (1, 1, 'Maryland')",
        "INSERT INTO season (id, dynasty_id, year, has_week_15) VALUES (1, 1, 2027, 0)",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;
    assert_eq!(database::schema_version(&pool).await.unwrap(), LATEST);
    let row: (i64, bool) = sqlx::query_as("SELECT year, has_week_15 FROM season WHERE id = 1")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(row, (2027, false));
    sqlx::query(
        "INSERT INTO all_american (season_id, scope, team, slot, position, name, school_id)
         VALUES (1, 'National', 'first', 0, 'QB', 'Alex Lopez', 1)",
    )
    .execute(&pool)
    .await
    .unwrap();
}

/// A database from v0.6.3 (schema version 9) upgrades: its recorded Top 25s keep their teams,
/// with no points or first-place votes.
#[tokio::test]
async fn a_v0_6_3_database_upgrades_and_keeps_its_top_25s() {
    let dir = tempfile::tempdir().unwrap();
    let pool = database_at_version(dir.path(), 9).await;
    for sql in [
        "INSERT INTO dynasty (id, name, start_year) VALUES (1, 'Terps', 2026)",
        "INSERT INTO season (id, dynasty_id, year) VALUES (1, 1, 2027)",
        "INSERT INTO team (id, dynasty_id, school_name) VALUES (1, 1, 'Maryland')",
        "INSERT INTO poll_release (id, season_id, poll, week) VALUES (1, 1, 'ap', 5)",
        "INSERT INTO poll_entry (poll_release_id, rank, team_id) VALUES (1, 3, 1)",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;
    assert_eq!(database::schema_version(&pool).await.unwrap(), LATEST);
    let row: (i64, i64, Option<i64>, Option<i64>) =
        sqlx::query_as("SELECT rank, team_id, points, first_place_votes FROM poll_entry")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(row, (3, 1, None, None));
}

/// A database from v0.6.60 (schema version 10) upgrades: its roster keeps its players, who can
/// then be given national ranks.
#[tokio::test]
async fn a_v0_6_60_database_upgrades_and_gets_national_ranks() {
    let dir = tempfile::tempdir().unwrap();
    let pool = database_at_version(dir.path(), 10).await;
    for sql in [
        "INSERT INTO dynasty (id, name, start_year) VALUES (1, 'Terps', 2026)",
        "INSERT INTO season (id, dynasty_id, year) VALUES (1, 1, 2027)",
        "INSERT INTO team (id, dynasty_id, school_name) VALUES (1, 1, 'Maryland')",
        "INSERT INTO team_season (id, team_id, season_id) VALUES (1, 1, 1)",
        "INSERT INTO player (id, dynasty_id, last_name) VALUES (1, 1, 'Lopez')",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;
    assert_eq!(database::schema_version(&pool).await.unwrap(), LATEST);
    let name: String = sqlx::query_scalar("SELECT last_name FROM player WHERE id = 1")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(name, "Lopez");
    sqlx::query(
        "INSERT INTO player_national_rank (team_season_id, player_id, stat, rank)
         VALUES (1, 1, 'passing_yards', 3)",
    )
    .execute(&pool)
    .await
    .unwrap();
    // Statistics the app doesn't know are refused.
    assert!(
        sqlx::query(
            "INSERT INTO player_national_rank (team_season_id, player_id, stat, rank)
             VALUES (1, 1, 'punts', 3)",
        )
        .execute(&pool)
        .await
        .is_err()
    );
}

/// A database from v0.7.0 (schema version 11) upgrades: its team seasons keep their ratings, and
/// other teams' rosters can then be kept for scouting, apart from the coach's players.
#[tokio::test]
async fn a_v0_7_0_database_upgrades_and_gets_scouted_rosters() {
    let dir = tempfile::tempdir().unwrap();
    let pool = database_at_version(dir.path(), 11).await;
    for sql in [
        "INSERT INTO dynasty (id, name, start_year) VALUES (1, 'Hokies', 2026)",
        "INSERT INTO season (id, dynasty_id, year) VALUES (1, 1, 2027)",
        "INSERT INTO team (id, dynasty_id, school_name) VALUES (1, 1, 'Maryland')",
        "INSERT INTO team_season (id, team_id, season_id, overall_rating) VALUES (1, 1, 1, 99)",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;
    assert_eq!(database::schema_version(&pool).await.unwrap(), LATEST);
    let overall: i64 = sqlx::query_scalar("SELECT overall_rating FROM team_season WHERE id = 1")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(overall, 99);
    let insert = "INSERT INTO scouted_player (team_season_id, name, class_year, redshirted, position, overall)
                  VALUES (1, ?, 'SR', 1, 'HB', 99)";
    sqlx::query(insert)
        .bind("G.Godleveske")
        .execute(&pool)
        .await
        .unwrap();
    // A name is kept once per team season, whatever its case.
    assert!(
        sqlx::query(insert)
            .bind("g.godleveske")
            .execute(&pool)
            .await
            .is_err()
    );
}

/// A database from v0.7.4 (schema version 12) upgrades: dynasties with the FBS teams get North Dakota
/// State and Sacramento State, which moved up for 2026. A team of that name the user added is kept.
#[tokio::test]
async fn a_v0_7_4_database_upgrades_and_gets_the_new_fbs_teams() {
    let dir = tempfile::tempdir().unwrap();
    let pool = database_at_version(dir.path(), 12).await;
    for sql in [
        "INSERT INTO dynasty (id, name, start_year) VALUES (1, 'Terps', 2026)",
        "INSERT INTO team (id, dynasty_id, school_name, conference) VALUES (1, 1, 'Maryland', 'Big Ten')",
        "INSERT INTO dynasty (id, name, start_year) VALUES (2, 'Bison', 2026)",
        "INSERT INTO team (id, dynasty_id, school_name, conference) VALUES (2, 2, 'Maryland', 'Big Ten')",
        "INSERT INTO team (id, dynasty_id, school_name) VALUES (3, 2, 'north dakota state')",
        // A v0.2 dynasty, from before the FBS teams were added, is left alone.
        "INSERT INTO dynasty (id, name, start_year) VALUES (3, 'Old', 2026)",
        "INSERT INTO team (id, dynasty_id, school_name) VALUES (4, 3, 'Maryland')",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;
    assert_eq!(database::schema_version(&pool).await.unwrap(), LATEST);
    let teams = |dynasty_id: i64| {
        let pool = pool.clone();
        async move {
            sqlx::query_as::<_, (String, Option<String>, Option<String>, Option<String>)>(
                "SELECT school_name, nickname, abbreviation, conference FROM team
                 WHERE dynasty_id = ? ORDER BY school_name",
            )
            .bind(dynasty_id)
            .fetch_all(&pool)
            .await
            .unwrap()
        }
    };
    let some = |s: &str| Some(s.to_string());
    assert_eq!(
        teams(1).await,
        [
            ("Maryland".to_string(), None, None, some("Big Ten")),
            (
                "North Dakota State".to_string(),
                some("Bison"),
                some("NDSU"),
                some("Mountain West")
            ),
            (
                "Sacramento State".to_string(),
                some("Hornets"),
                some("SAC"),
                some("MAC")
            ),
        ]
    );
    // The user's own North Dakota State team is kept (same id) and filled in.
    let id: i64 = sqlx::query_scalar(
        "SELECT id FROM team WHERE dynasty_id = 2 AND school_name = 'North Dakota State' COLLATE NOCASE",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(id, 3);
    assert_eq!(teams(2).await.len(), 3);
    assert_eq!(teams(3).await.len(), 1);
}

/// The newest schema version this build knows.
const LATEST: i64 = 16;

/// A database from v0.7.6 (schema version 13) upgrades: its roster keeps its players, who can then
/// be given individual awards, each award once a team season.
#[tokio::test]
async fn a_v0_7_6_database_upgrades_and_gets_individual_awards() {
    let dir = tempfile::tempdir().unwrap();
    let pool = database_at_version(dir.path(), 13).await;
    for sql in [
        "INSERT INTO dynasty (id, name, start_year) VALUES (1, 'Terps', 2026)",
        "INSERT INTO season (id, dynasty_id, year) VALUES (1, 1, 2027)",
        "INSERT INTO team (id, dynasty_id, school_name) VALUES (1, 1, 'Maryland')",
        "INSERT INTO team_season (id, team_id, season_id) VALUES (1, 1, 1)",
        "INSERT INTO player (id, dynasty_id, last_name) VALUES (1, 1, 'Lopez')",
        "INSERT INTO player (id, dynasty_id, last_name) VALUES (2, 1, 'Hill')",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;
    assert_eq!(database::schema_version(&pool).await.unwrap(), LATEST);
    let insert =
        "INSERT INTO player_award (team_season_id, award, player_id) VALUES (1, 'heisman', ?)";
    sqlx::query(insert).bind(1).execute(&pool).await.unwrap();
    // An award has one winner a team season.
    assert!(sqlx::query(insert).bind(2).execute(&pool).await.is_err());
}

/// A database from v0.7.7 (schema version 14) upgrades: a team whose recorded seasons kept an older
/// conference gets that history, and a team without one keeps its conference in every season.
#[tokio::test]
async fn a_v0_7_7_database_upgrades_and_keeps_past_conferences() {
    let dir = tempfile::tempdir().unwrap();
    let pool = database_at_version(dir.path(), 14).await;
    for sql in [
        "INSERT INTO dynasty (id, name, start_year) VALUES (1, 'Terps', 2026)",
        "INSERT INTO season (id, dynasty_id, year) VALUES (1, 1, 2026)",
        "INSERT INTO season (id, dynasty_id, year) VALUES (2, 1, 2027)",
        "INSERT INTO season (id, dynasty_id, year) VALUES (3, 1, 2028)",
        // Maryland was moved to the SEC after its 2026 and 2027 seasons (Big Ten, then ACC).
        "INSERT INTO team (id, dynasty_id, school_name, conference) VALUES (1, 1, 'Maryland', 'SEC')",
        "INSERT INTO team_season (team_id, season_id, conference) VALUES (1, 1, 'Big Ten')",
        "INSERT INTO team_season (team_id, season_id, conference) VALUES (1, 2, 'ACC')",
        // Iowa's season agrees with its conference now.
        "INSERT INTO team (id, dynasty_id, school_name, conference) VALUES (2, 1, 'Iowa', 'Big Ten')",
        "INSERT INTO team_season (team_id, season_id, conference) VALUES (2, 1, 'Big Ten')",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;
    assert_eq!(database::schema_version(&pool).await.unwrap(), LATEST);
    let rows: Vec<(i64, i64, Option<String>)> = sqlx::query_as(
        "SELECT team_id, from_year, conference FROM team_conference ORDER BY team_id, from_year",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    let some = |s: &str| Some(s.to_string());
    assert_eq!(
        rows,
        [
            (1, 2026, some("Big Ten")),
            (1, 2027, some("ACC")),
            (1, 2028, some("SEC")),
        ]
    );
}

/// A database at schema version 15 (conference history, before custom teams) upgrades:
/// its teams keep their names and are not custom teams.
#[tokio::test]
async fn a_schema_15_database_upgrades_and_its_teams_are_not_custom() {
    let dir = tempfile::tempdir().unwrap();
    let pool = database_at_version(dir.path(), 15).await;
    for sql in [
        "INSERT INTO dynasty (id, name, start_year) VALUES (1, 'Terps', 2026)",
        "INSERT INTO team (id, dynasty_id, school_name, conference) VALUES (1, 1, 'Maryland', 'Big Ten')",
    ] {
        sqlx::query(sql).execute(&pool).await.unwrap();
    }
    pool.close().await;

    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;
    assert_eq!(database::schema_version(&pool).await.unwrap(), LATEST);
    let row: (String, Option<String>) =
        sqlx::query_as("SELECT school_name, replaced_school FROM team WHERE id = 1")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(row, ("Maryland".to_string(), None));
}

/// A database file in `dir` with only the migrations up to `version` applied,
/// as an older version of DynastyIQ would have left it.
async fn database_at_version(dir: &std::path::Path, version: i64) -> sqlx::SqlitePool {
    let pool = sqlx::SqlitePool::connect_with(
        SqliteConnectOptions::new()
            .filename(dir.join(database::DATABASE_FILE_NAME))
            .create_if_missing(true),
    )
    .await
    .unwrap();
    let mut old = sqlx::migrate::Migrator::new(std::path::Path::new("./migrations"))
        .await
        .unwrap();
    old.migrations = std::borrow::Cow::Owned(
        old.migrations
            .iter()
            .filter(|m| m.version <= version)
            .cloned()
            .collect(),
    );
    old.run(&pool).await.unwrap();
    pool
}
