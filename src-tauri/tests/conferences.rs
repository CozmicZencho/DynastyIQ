//! Conference realignment: a team's conference season by season.

mod common;

use dynastyiq_lib::database::{dynasties, schedule, seasons, teams};
use dynastyiq_lib::models::*;
use sqlx::SqlitePool;

struct Setup {
    dynasty: i64,
    /// Seasons 2026, 2027, 2028, 2029.
    seasons: Vec<i64>,
}

async fn start(pool: &SqlitePool) -> Setup {
    let summary = dynasties::start(
        pool,
        StartDynastyInput {
            name: "Terps".into(),
            game_title: None,
            start_year: 2026,
            coach: CoachInput {
                first_name: "Cam".into(),
                last_name: "Cosmic".into(),
                archetype: None,
                notes: None,
            },
            school_name: "Maryland".into(),
            role: CoachRole::HeadCoach,
            custom_team: None,
        },
    )
    .await
    .unwrap();
    let dynasty = summary.dynasty.id;
    for year in 2027..=2029 {
        seasons::create(pool, dynasty, year).await.unwrap();
    }
    let seasons = seasons::list_for_dynasty(pool, dynasty)
        .await
        .unwrap()
        .into_iter()
        .map(|s| s.id)
        .collect();
    Setup { dynasty, seasons }
}

async fn team(pool: &SqlitePool, dynasty: i64, name: &str) -> Team {
    teams::find_by_name(pool, dynasty, name)
        .await
        .unwrap()
        .unwrap_or_else(|| panic!("no team {name}"))
}

async fn conference_in(pool: &SqlitePool, dynasty: i64, team_id: i64, year: i64) -> TeamConference {
    teams::list_conferences(pool, dynasty, year)
        .await
        .unwrap()
        .into_iter()
        .find(|c| c.team_id == team_id)
        .unwrap()
}

fn move_to(from_year: i64, conference: Option<&str>) -> ConferenceMoveInput {
    ConferenceMoveInput {
        from_year,
        conference: conference.map(Into::into),
    }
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
async fn a_team_moves_conference_from_a_season_on_and_earlier_seasons_keep_theirs() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let oregon = team(&t.pool, s.dynasty, "Oregon").await;
    assert_eq!(oregon.conference.as_deref(), Some("Big Ten"));

    // Into the Pac-12 going into 2028, then the Big 12 going into 2029.
    let list = teams::move_conference(&t.pool, oregon.id, move_to(2028, Some("pac-12")))
        .await
        .unwrap();
    let moved = list.iter().find(|c| c.team_id == oregon.id).unwrap();
    assert_eq!(
        moved,
        &TeamConference {
            team_id: oregon.id,
            conference: Some("Pac-12".into()),
            moved: true,
            previous: Some("Big Ten".into()),
        }
    );
    teams::move_conference(&t.pool, oregon.id, move_to(2029, Some("Big 12")))
        .await
        .unwrap();

    let conference = |year| {
        let pool = t.pool.clone();
        async move {
            conference_in(&pool, s.dynasty, oregon.id, year)
                .await
                .conference
        }
    };
    assert_eq!(conference(2026).await.as_deref(), Some("Big Ten"));
    assert_eq!(conference(2027).await.as_deref(), Some("Big Ten"));
    assert_eq!(conference(2028).await.as_deref(), Some("Pac-12"));
    assert_eq!(conference(2029).await.as_deref(), Some("Big 12"));
    assert_eq!(conference(2035).await.as_deref(), Some("Big 12"));
    assert!(
        !conference_in(&t.pool, s.dynasty, oregon.id, 2027)
            .await
            .moved
    );
    // The team's conference now is the latest one.
    let now = teams::get(&t.pool, oregon.id).await.unwrap();
    assert_eq!(now.conference.as_deref(), Some("Big 12"));

    // Moving it back into the Pac-12 in 2029 undoes that move.
    teams::move_conference(&t.pool, oregon.id, move_to(2029, Some("Pac-12")))
        .await
        .unwrap();
    let in_2029 = conference_in(&t.pool, s.dynasty, oregon.id, 2029).await;
    assert_eq!(in_2029.conference.as_deref(), Some("Pac-12"));
    assert!(!in_2029.moved);
}

#[tokio::test]
async fn a_schedule_counts_conference_games_by_that_seasons_conferences() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let iowa = team(&t.pool, s.dynasty, "Iowa").await;
    let notre_dame = team(&t.pool, s.dynasty, "Notre Dame").await;
    let uconn = team(&t.pool, s.dynasty, "UConn").await;
    let maryland = team(&t.pool, s.dynasty, "Maryland").await;
    // Maryland joins the ACC going into 2027; Iowa stays in the Big Ten.
    teams::move_conference(&t.pool, maryland.id, move_to(2027, Some("ACC")))
        .await
        .unwrap();

    let conference_game = |season: i64| {
        let pool = t.pool.clone();
        let iowa = iowa.id;
        async move {
            let schedule = schedule::save(&pool, season, vec![row(1, iowa)], None)
                .await
                .unwrap();
            let team = schedule.team.clone().unwrap();
            let game = schedule.weeks.iter().find_map(|w| w.game.clone()).unwrap();
            (team.conference, game.conference_game)
        }
    };
    assert_eq!(
        conference_game(s.seasons[0]).await,
        (Some("Big Ten".into()), true)
    );
    assert_eq!(
        conference_game(s.seasons[1]).await,
        (Some("ACC".into()), false)
    );

    // Two independents don't play a conference game.
    teams::move_conference(&t.pool, maryland.id, move_to(2028, Some("Independent")))
        .await
        .unwrap();
    let schedule = schedule::save(
        &t.pool,
        s.seasons[2],
        vec![row(1, notre_dame.id), row(2, uconn.id)],
        None,
    )
    .await
    .unwrap();
    assert!(
        schedule
            .weeks
            .iter()
            .filter_map(|w| w.game.as_ref())
            .all(|g| !g.conference_game)
    );
}

#[tokio::test]
async fn recorded_seasons_keep_their_conference_in_step() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let maryland = team(&t.pool, s.dynasty, "Maryland").await;
    // The coach's team gets a team season for 2027 (with the Big Ten).
    let id = schedule::coach_team_season_id(&t.pool, s.seasons[1], "roster")
        .await
        .unwrap();
    teams::move_conference(&t.pool, maryland.id, move_to(2027, Some("SEC")))
        .await
        .unwrap();
    let conference: Option<String> =
        sqlx::query_scalar("SELECT conference FROM team_season WHERE id = ?")
            .bind(id)
            .fetch_one(&t.pool)
            .await
            .unwrap();
    assert_eq!(conference.as_deref(), Some("SEC"));
}

#[tokio::test]
async fn editing_a_teams_conference_moves_it_from_the_latest_season() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let oregon = team(&t.pool, s.dynasty, "Oregon").await;
    let saved = teams::update(
        &t.pool,
        oregon.id,
        TeamInput {
            school_name: "Oregon".into(),
            nickname: oregon.nickname.clone(),
            abbreviation: oregon.abbreviation.clone(),
            conference: Some("Pac-12".into()),
        },
    )
    .await
    .unwrap();
    assert_eq!(saved.conference.as_deref(), Some("Pac-12"));
    let earlier = conference_in(&t.pool, s.dynasty, oregon.id, 2028).await;
    assert_eq!(earlier.conference.as_deref(), Some("Big Ten"));
    let latest = conference_in(&t.pool, s.dynasty, oregon.id, 2029).await;
    assert!(latest.moved);
}

#[tokio::test]
async fn moves_are_checked() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let oregon = team(&t.pool, s.dynasty, "Oregon").await;
    let fcs = team(&t.pool, s.dynasty, FCS_TEAM_NAME).await;
    let error = teams::move_conference(&t.pool, oregon.id, move_to(2025, Some("SEC")))
        .await
        .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The dynasty starts in 2026, so a conference change can't come before it."
    );
    let error = teams::move_conference(&t.pool, oregon.id, move_to(2027, Some("Big East")))
        .await
        .unwrap_err();
    assert_eq!(error.to_string(), "Big East is not an FBS conference.");
    let error = teams::move_conference(&t.pool, fcs.id, move_to(2027, Some("SEC")))
        .await
        .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The FCS opponent does not have an FBS conference."
    );
}

#[tokio::test]
async fn a_school_added_in_a_later_season_had_no_conference_before() {
    let t = common::open().await;
    let s = start(&t.pool).await;
    let added = teams::add(
        &t.pool,
        s.dynasty,
        TeamInput {
            school_name: "Montana".into(),
            nickname: Some("Grizzlies".into()),
            abbreviation: None,
            conference: Some("mountain west".into()),
        },
        Some(2028),
    )
    .await
    .unwrap();
    assert_eq!(added.conference.as_deref(), Some("Mountain West"));
    assert_eq!(
        conference_in(&t.pool, s.dynasty, added.id, 2027)
            .await
            .conference,
        None
    );
    let joined = conference_in(&t.pool, s.dynasty, added.id, 2028).await;
    assert_eq!(joined.conference.as_deref(), Some("Mountain West"));
    assert!(joined.moved);

    let error = teams::add(
        &t.pool,
        s.dynasty,
        TeamInput {
            school_name: "montana".into(),
            nickname: None,
            abbreviation: None,
            conference: None,
        },
        None,
    )
    .await
    .unwrap_err();
    assert_eq!(error.to_string(), "montana is already in this dynasty.");
}
