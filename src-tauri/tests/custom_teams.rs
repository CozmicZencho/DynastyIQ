//! Custom teams (the game's Team Builder): a custom team takes a school's place.

mod common;

use dynastyiq_lib::database::{dynasties, schedule, seasons, teams};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::*;
use sqlx::SqlitePool;

fn custom(name: &str, abbreviation: &str) -> CustomTeamInput {
    CustomTeamInput {
        school_name: name.into(),
        nickname: Some("Comets".into()),
        abbreviation: Some(abbreviation.into()),
    }
}

fn start_input(school: &str, custom_team: Option<CustomTeamInput>) -> StartDynastyInput {
    StartDynastyInput {
        name: "Comets".into(),
        game_title: None,
        start_year: 2026,
        coach: CoachInput {
            first_name: "Cam".into(),
            last_name: "Cosmic".into(),
            archetype: None,
            notes: None,
        },
        school_name: school.into(),
        role: CoachRole::HeadCoach,
        custom_team,
    }
}

async fn team(pool: &SqlitePool, dynasty: i64, name: &str) -> Option<Team> {
    teams::find_by_name(pool, dynasty, name).await.unwrap()
}

fn row(week: i64, opponent: i64) -> ScheduleRowInput {
    ScheduleRowInput {
        week,
        opponent_id: Some(opponent),
        location: Location::Home,
        phase: None,
        name: None,
        team_rank: None,
        opponent_rank: None,
        team_score: None,
        opponent_score: None,
        simulated: false,
    }
}

#[tokio::test]
async fn a_dynasty_can_start_at_a_custom_team_in_a_schools_place() {
    let t = common::open().await;
    let summary = dynasties::start(
        &t.pool,
        start_input("Maryland", Some(custom("Cosmic State", "CSU"))),
    )
    .await
    .unwrap();
    let dynasty = summary.dynasty.id;
    let job = summary.current_job.unwrap();
    assert_eq!(job.team.school_name, "Cosmic State");
    assert_eq!(job.team.nickname.as_deref(), Some("Comets"));
    assert_eq!(job.team.conference.as_deref(), Some("Big Ten"));
    assert_eq!(job.team.replaced_school.as_deref(), Some("Maryland"));

    // Still 138 FBS teams; Maryland is gone, and screens naming the custom team match it.
    let all = teams::list_for_dynasty(&t.pool, dynasty).await.unwrap();
    assert_eq!(all.iter().filter(|t| !t.fcs).count(), FBS_TEAM_COUNT);
    assert!(team(&t.pool, dynasty, "Maryland").await.is_none());
    assert_eq!(team(&t.pool, dynasty, "CSU").await.unwrap().id, job.team.id);
    assert_eq!(
        team(&t.pool, dynasty, "COSMIC STATE").await.unwrap().id,
        job.team.id
    );
}

#[tokio::test]
async fn a_custom_team_needs_a_name_and_a_school_to_replace() {
    let t = common::open().await;
    let error = dynasties::start(
        &t.pool,
        start_input("", Some(custom("Cosmic State", "CSU"))),
    )
    .await
    .unwrap_err();
    assert!(matches!(error, AppError::Validation { ref field, .. } if field == "schoolName"));
    let error = dynasties::start(&t.pool, start_input("Maryland", Some(custom(" ", "CSU"))))
        .await
        .unwrap_err();
    assert!(matches!(error, AppError::Validation { ref field, .. } if field == "customSchoolName"));
    // Another school's name is taken.
    let error = dynasties::start(
        &t.pool,
        start_input("Maryland", Some(custom("Iowa", "IOWA"))),
    )
    .await
    .unwrap_err();
    assert!(matches!(error, AppError::Duplicate(_)));
}

#[tokio::test]
async fn a_school_with_nothing_recorded_can_be_replaced_and_brought_back() {
    let t = common::open().await;
    let summary = dynasties::start(&t.pool, start_input("Maryland", None))
        .await
        .unwrap();
    let dynasty = summary.dynasty.id;
    let rutgers = team(&t.pool, dynasty, "Rutgers").await.unwrap();
    teams::add_alias(&t.pool, rutgers.id, "RU NJ")
        .await
        .unwrap();

    let replaced = teams::replace_with_custom(&t.pool, rutgers.id, custom("Cosmic State", "CSU"))
        .await
        .unwrap();
    assert_eq!(replaced.id, rutgers.id);
    assert_eq!(replaced.replaced_school.as_deref(), Some("Rutgers"));
    assert_eq!(replaced.conference.as_deref(), Some("Big Ten"));
    // The school's other names went with it.
    assert!(team(&t.pool, dynasty, "RU NJ").await.is_none());

    // Renaming the custom team again keeps the school it first replaced.
    let renamed = teams::replace_with_custom(&t.pool, rutgers.id, custom("Nova Tech", "NT"))
        .await
        .unwrap();
    assert_eq!(renamed.replaced_school.as_deref(), Some("Rutgers"));

    let restored = teams::restore_replaced(&t.pool, rutgers.id).await.unwrap();
    assert_eq!(restored.school_name, "Rutgers");
    assert_eq!(restored.nickname.as_deref(), Some("Scarlet Knights"));
    assert_eq!(restored.replaced_school, None);
    let error = teams::restore_replaced(&t.pool, rutgers.id)
        .await
        .unwrap_err();
    assert!(matches!(error, AppError::Conflict(_)));
}

#[tokio::test]
async fn a_school_with_games_cannot_be_replaced() {
    let t = common::open().await;
    let summary = dynasties::start(&t.pool, start_input("Maryland", None))
        .await
        .unwrap();
    let dynasty = summary.dynasty.id;
    let season = seasons::list_for_dynasty(&t.pool, dynasty).await.unwrap()[0].id;
    let iowa = team(&t.pool, dynasty, "Iowa").await.unwrap();
    schedule::save(&t.pool, season, vec![row(1, iowa.id)], None)
        .await
        .unwrap();
    let error = teams::replace_with_custom(&t.pool, iowa.id, custom("Cosmic State", "CSU"))
        .await
        .unwrap_err();
    assert!(matches!(error, AppError::Conflict(ref m) if m.contains("Iowa already has games")));

    // The FCS opponent is never replaced.
    let fcs = team(&t.pool, dynasty, "FCS").await.unwrap();
    let error = teams::replace_with_custom(&t.pool, fcs.id, custom("Cosmic State", "CSU"))
        .await
        .unwrap_err();
    assert!(matches!(error, AppError::Validation { .. }));
}
