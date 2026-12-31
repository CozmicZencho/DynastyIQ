//! Starting, listing, switching, renaming, and deleting dynasties.

mod common;

use dynastyiq_lib::database::{coaches, dynasties, seasons, stints, teams};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::*;

fn start_input(name: &str, school: &str, role: CoachRole) -> StartDynastyInput {
    StartDynastyInput {
        name: name.into(),
        game_title: None,
        start_year: 2026,
        coach: CoachInput {
            first_name: "Cam".into(),
            last_name: "Cosmic".into(),
            archetype: None,
            notes: None,
        },
        school_name: school.into(),
        role,
        custom_team: None,
    }
}

#[tokio::test]
async fn starting_a_dynasty_adds_the_teams_season_coach_and_job() {
    let t = common::open().await;
    let summary = dynasties::start(
        &t.pool,
        start_input("Terps", "maryland", CoachRole::OffensiveCoordinator),
    )
    .await
    .unwrap();

    let dynasty = &summary.dynasty;
    assert_eq!(dynasty.name, "Terps");
    assert_eq!(dynasty.game_title, DEFAULT_GAME_TITLE);
    assert_eq!(summary.season_count, 1);
    assert_eq!(summary.latest_season_year, Some(2026));
    assert_eq!(summary.coach.as_ref().unwrap().last_name, "Cosmic");

    let job = summary.current_job.as_ref().unwrap();
    assert_eq!(job.team.school_name, "Maryland");
    assert_eq!(job.team.conference.as_deref(), Some("Big Ten"));
    assert_eq!(job.role, CoachRole::OffensiveCoordinator);
    assert_eq!(job.since_year, 2026);

    let all = teams::list_for_dynasty(&t.pool, dynasty.id).await.unwrap();
    assert_eq!(all.iter().filter(|t| !t.fcs).count(), FBS_TEAM_COUNT);
    let fcs: Vec<&Team> = all.iter().filter(|t| t.fcs).collect();
    assert_eq!(fcs.len(), 1);
    assert_eq!(fcs[0].school_name, FCS_TEAM_NAME);

    let coach = summary.coach.as_ref().unwrap();
    let stint = stints::current(&t.pool, coach.id).await.unwrap().unwrap();
    assert_eq!(stint.start_week, 0);
    let season = seasons::get(&t.pool, stint.start_season_id).await.unwrap();
    assert_eq!(season.year, 2026);
}

#[tokio::test]
async fn each_dynasty_has_its_own_teams() {
    let t = common::open().await;
    let a = dynasties::start(&t.pool, start_input("A", "Maryland", CoachRole::HeadCoach))
        .await
        .unwrap();
    let b = dynasties::start(&t.pool, start_input("B", "Maryland", CoachRole::HeadCoach))
        .await
        .unwrap();
    let a_team = a.current_job.unwrap().team;
    let b_team = b.current_job.unwrap().team;
    assert_ne!(a_team.id, b_team.id);
    assert_eq!(a_team.dynasty_id, a.dynasty.id);
    assert_eq!(b_team.dynasty_id, b.dynasty.id);
}

#[tokio::test]
async fn nothing_is_saved_when_the_input_is_invalid() {
    let t = common::open().await;
    let error = dynasties::start(
        &t.pool,
        start_input("Terps", "Hogwarts", CoachRole::HeadCoach),
    )
    .await
    .unwrap_err();
    assert!(matches!(error, AppError::Validation { ref field, .. } if field == "schoolName"));

    let mut input = start_input("Terps", "Maryland", CoachRole::HeadCoach);
    input.coach.last_name = "  ".into();
    let error = dynasties::start(&t.pool, input).await.unwrap_err();
    assert_eq!(error.to_string(), "Enter a last name.");

    assert!(dynasties::list(&t.pool).await.unwrap().is_empty());
}

#[tokio::test]
async fn shared_nicknames_do_not_identify_a_team() {
    let t = common::open().await;
    let summary = dynasties::start(
        &t.pool,
        start_input("Terps", "Maryland", CoachRole::HeadCoach),
    )
    .await
    .unwrap();
    let id = summary.dynasty.id;
    let find = |name: &'static str| {
        let pool = t.pool.clone();
        async move {
            teams::find_by_name(&pool, id, name)
                .await
                .unwrap()
                .map(|team| team.school_name)
        }
    };
    assert_eq!(find("Terrapins").await.as_deref(), Some("Maryland"));
    assert_eq!(find("UMD").await.as_deref(), Some("Maryland"));
    // Three teams are the Cougars, so the nickname alone is not enough.
    assert_eq!(find("Cougars").await, None);
    assert_eq!(find("byu").await.as_deref(), Some("BYU"));
}

#[tokio::test]
async fn fcs_schools_named_by_region_are_the_fcs_opponent() {
    let t = common::open().await;
    let summary = dynasties::start(
        &t.pool,
        start_input("Terps", "Maryland", CoachRole::HeadCoach),
    )
    .await
    .unwrap();
    let id = summary.dynasty.id;
    for name in ["FCS", "FCS East", "fcs northwest", "FCS  Mideast"] {
        let found = teams::find_by_name(&t.pool, id, name).await.unwrap();
        assert_eq!(
            found.map(|team| team.school_name).as_deref(),
            Some("FCS"),
            "{name}"
        );
    }
    // A name only has to start with the word FCS, not the letters.
    assert_eq!(
        teams::find_by_name(&t.pool, id, "FCSU").await.unwrap(),
        None
    );
}

#[tokio::test]
async fn names_read_off_screenshots_survive_logos_and_look_alike_letters() {
    let t = common::open().await;
    let summary = dynasties::start(
        &t.pool,
        start_input("Terps", "Maryland", CoachRole::HeadCoach),
    )
    .await
    .unwrap();
    let id = summary.dynasty.id;
    let find = |name: &'static str| {
        let pool = t.pool.clone();
        async move {
            teams::find_read_name(&pool, id, name)
                .await
                .unwrap()
                .map(|team| team.school_name)
        }
    };
    assert_eq!(find("lowa").await.as_deref(), Some("Iowa"));
    assert_eq!(find("TCU TCU").await.as_deref(), Some("TCU"));
    assert_eq!(find("Uela UCLA").await.as_deref(), Some("UCLA"));
    assert_eq!(find("FCS East").await.as_deref(), Some("FCS"));
    assert_eq!(find("Sarn Houston").await, None);
    // The plain lookup stays exact: other names typed on the Teams page aren't read loosely.
    assert_eq!(
        teams::find_by_name(&t.pool, id, "lowa").await.unwrap(),
        None
    );
}

#[tokio::test]
async fn the_list_shows_the_most_recently_used_dynasty_first() {
    let t = common::open().await;
    let first = dynasties::start(
        &t.pool,
        start_input("First", "Maryland", CoachRole::HeadCoach),
    )
    .await
    .unwrap();
    let second = dynasties::start(
        &t.pool,
        start_input("Second", "Oregon", CoachRole::HeadCoach),
    )
    .await
    .unwrap();
    sqlx::query("UPDATE dynasty SET updated_at = '2026-01-01T00:00:00Z'")
        .execute(&t.pool)
        .await
        .unwrap();

    dynasties::touch(&t.pool, first.dynasty.id).await.unwrap();
    let names: Vec<String> = dynasties::list_summaries(&t.pool)
        .await
        .unwrap()
        .into_iter()
        .map(|s| s.dynasty.name)
        .collect();
    assert_eq!(names, ["First", "Second"]);
    assert_eq!(second.current_job.unwrap().team.school_name, "Oregon");
}

#[tokio::test]
async fn a_dynasty_can_be_renamed_and_deleted() {
    let t = common::open().await;
    let summary = dynasties::start(
        &t.pool,
        start_input("Terps", "Maryland", CoachRole::HeadCoach),
    )
    .await
    .unwrap();
    let id = summary.dynasty.id;

    let renamed = dynasties::update(
        &t.pool,
        id,
        DynastyInput {
            name: "Fear the Turtle".into(),
            game_title: Some("College Football 27".into()),
            start_year: 2026,
        },
    )
    .await
    .unwrap();
    assert_eq!(renamed.name, "Fear the Turtle");
    assert_eq!(renamed.game_title, "College Football 27");

    let coach = summary.coach.unwrap();
    dynasties::delete(&t.pool, id).await.unwrap();
    assert!(dynasties::list(&t.pool).await.unwrap().is_empty());
    assert!(matches!(
        coaches::get(&t.pool, coach.id).await,
        Err(AppError::NotFound(_))
    ));
    assert!(
        teams::list_for_dynasty(&t.pool, id)
            .await
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn a_dynasty_without_a_coach_still_lists() {
    let t = common::open().await;
    let sample = common::sample(&t.pool).await;
    let summaries = dynasties::list_summaries(&t.pool).await.unwrap();
    assert_eq!(summaries.len(), 1);
    assert_eq!(summaries[0].coach.as_ref().unwrap().id, sample.coach.id);
    assert_eq!(summaries[0].current_job, None);
    assert_eq!(summaries[0].season_count, 3);
    assert_eq!(summaries[0].latest_season_year, Some(2028));
}

#[tokio::test]
async fn teams_can_change_conference_and_take_other_names() {
    let t = common::open().await;
    let summary = dynasties::start(
        &t.pool,
        start_input("Terps", "Maryland", CoachRole::HeadCoach),
    )
    .await
    .unwrap();
    let id = summary.dynasty.id;
    let all = teams::list_for_dynasty(&t.pool, id).await.unwrap();
    let find = |name: &str| all.iter().find(|t| t.school_name == name).unwrap().clone();
    let (maryland, fcs) = (find("Maryland"), find(FCS_TEAM_NAME));

    let input = |conference: Option<&str>| TeamInput {
        school_name: "Maryland".into(),
        nickname: Some("Terrapins".into()),
        abbreviation: Some("MD".into()),
        conference: conference.map(Into::into),
    };
    let moved = teams::update(&t.pool, maryland.id, input(Some("acc")))
        .await
        .unwrap();
    assert_eq!(moved.conference.as_deref(), Some("ACC"));
    assert_eq!(moved.abbreviation.as_deref(), Some("MD"));
    let error = teams::update(&t.pool, maryland.id, input(Some("Big East")))
        .await
        .unwrap_err();
    assert_eq!(error.to_string(), "Big East is not an FBS conference.");
    let error = teams::update(
        &t.pool,
        fcs.id,
        TeamInput {
            school_name: "FCS".into(),
            ..input(Some("SEC"))
        },
    )
    .await
    .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The FCS opponent does not have an FBS conference."
    );

    teams::add_alias(&t.pool, maryland.id, "TERPS")
        .await
        .unwrap();
    teams::add_alias(&t.pool, fcs.id, "Delaware St")
        .await
        .unwrap();
    let aliases: Vec<String> = teams::list_aliases_for_dynasty(&t.pool, id)
        .await
        .unwrap()
        .into_iter()
        .map(|a| a.alias)
        .collect();
    assert_eq!(aliases, ["Delaware St", "TERPS"]);
    let found = teams::find_by_name(&t.pool, id, "delaware st")
        .await
        .unwrap();
    assert_eq!(found.unwrap().id, fcs.id);
}
