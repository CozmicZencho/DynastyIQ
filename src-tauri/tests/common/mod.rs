//! Shared setup for database tests: a fresh database in a temporary folder.
#![allow(dead_code)]

use dynastyiq_lib::database::{self, Database};
use dynastyiq_lib::models::*;
use sqlx::SqlitePool;
use tempfile::TempDir;

pub struct TestDb {
    pub dir: TempDir,
    pub db: Database,
    pub pool: SqlitePool,
}

pub async fn open() -> TestDb {
    let dir = tempfile::tempdir().unwrap();
    let db = Database::open_in(dir.path()).await.unwrap();
    let pool = db.pool().await;
    TestDb { dir, db, pool }
}

/// A dynasty with Maryland, BYU, and Oregon, seasons 2026-2028, and one coach.
pub struct Sample {
    pub dynasty: Dynasty,
    pub coach: Coach,
    pub maryland: Team,
    pub byu: Team,
    pub oregon: Team,
    pub seasons: Vec<Season>,
}

pub async fn sample(pool: &SqlitePool) -> Sample {
    let dynasty = database::dynasties::create(
        pool,
        DynastyInput {
            name: "Terps Dynasty".into(),
            game_title: None,
            start_year: 2026,
        },
    )
    .await
    .unwrap();
    let coach = database::coaches::create(
        pool,
        dynasty.id,
        CoachInput {
            first_name: "Cam".into(),
            last_name: "Cosmic".into(),
            archetype: None,
            notes: None,
        },
    )
    .await
    .unwrap();
    let team = |name: &str, nick: &str, abbr: &str| TeamInput {
        school_name: name.into(),
        nickname: Some(nick.into()),
        abbreviation: Some(abbr.into()),
        conference: None,
    };
    let maryland = database::teams::create(pool, dynasty.id, team("Maryland", "Terrapins", "UMD"))
        .await
        .unwrap();
    let byu = database::teams::create(pool, dynasty.id, team("BYU", "Cougars", "BYU"))
        .await
        .unwrap();
    let oregon = database::teams::create(pool, dynasty.id, team("Oregon", "Ducks", "ORE"))
        .await
        .unwrap();
    let mut seasons = Vec::new();
    for year in 2026..=2028 {
        seasons.push(
            database::seasons::create(pool, dynasty.id, year)
                .await
                .unwrap(),
        );
    }
    Sample {
        dynasty,
        coach,
        maryland,
        byu,
        oregon,
        seasons,
    }
}

pub fn game_input(week: i64, home: i64, away: i64) -> GameInput {
    GameInput {
        week,
        phase: GamePhase::RegularSeason,
        name: None,
        home_team_id: home,
        away_team_id: away,
        neutral_site: false,
        home_rank: None,
        away_rank: None,
    }
}

pub async fn count(pool: &SqlitePool, table: &str) -> i64 {
    sqlx::query_scalar(sqlx::AssertSqlSafe(format!("SELECT count(*) FROM {table}")))
        .fetch_one(pool)
        .await
        .unwrap()
}
