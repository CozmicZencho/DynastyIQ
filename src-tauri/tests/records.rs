//! Saving, reading, changing, and deleting records, and the rules that protect them.

mod common;

use common::{count, game_input, sample};
use dynastyiq_lib::database::{
    coaches, dynasties, games, imports, players, seasons, stats, stints, teams,
};
use dynastyiq_lib::error::AppError;
use dynastyiq_lib::models::*;

fn assert_validation(error: AppError, field: &str, message: &str) {
    match error {
        AppError::Validation {
            field: f,
            message: m,
        } => {
            assert_eq!((f.as_str(), m.as_str()), (field, message));
        }
        other => panic!("expected a validation error, got {other:?}"),
    }
}

// --- Dynasties, coaches, teams, seasons -----------------------------------------

#[tokio::test]
async fn dynasty_crud() {
    let t = common::open().await;
    let created = dynasties::create(
        &t.pool,
        DynastyInput {
            name: "  Terps  ".into(),
            game_title: None,
            start_year: 2026,
        },
    )
    .await
    .unwrap();
    assert_eq!(created.name, "Terps");
    assert_eq!(created.game_title, "College Football 26");

    let updated = dynasties::update(
        &t.pool,
        created.id,
        DynastyInput {
            name: "Terps 2".into(),
            game_title: Some("College Football 27".into()),
            start_year: 2027,
        },
    )
    .await
    .unwrap();
    assert_eq!(
        (updated.name.as_str(), updated.start_year),
        ("Terps 2", 2027)
    );
    assert_eq!(
        dynasties::list(&t.pool).await.unwrap(),
        vec![updated.clone()]
    );

    dynasties::delete(&t.pool, created.id).await.unwrap();
    assert!(matches!(
        dynasties::get(&t.pool, created.id).await,
        Err(AppError::NotFound(_))
    ));
    assert!(matches!(
        dynasties::delete(&t.pool, created.id).await,
        Err(AppError::NotFound(_))
    ));
}

#[tokio::test]
async fn dynasty_start_year_cannot_move_past_existing_seasons() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let error = dynasties::update(
        &t.pool,
        s.dynasty.id,
        DynastyInput {
            name: "Terps".into(),
            game_title: None,
            start_year: 2027,
        },
    )
    .await
    .unwrap_err();
    assert_validation(
        error,
        "startYear",
        "The dynasty already has a 2026 season, so it cannot start after 2026.",
    );
}

#[tokio::test]
async fn deleting_a_dynasty_deletes_everything_in_it() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let game = games::create(
        &t.pool,
        s.seasons[0].id,
        game_input(1, s.maryland.id, s.byu.id),
    )
    .await
    .unwrap();
    stats::save_team_stats(
        &t.pool,
        &TeamGameStats {
            game_id: game.id,
            team_id: s.maryland.id,
            first_downs: Some(28),
            ..Default::default()
        },
    )
    .await
    .unwrap();

    dynasties::delete(&t.pool, s.dynasty.id).await.unwrap();

    for table in ["coach", "team", "season", "game", "game_team_stats"] {
        assert_eq!(count(&t.pool, table).await, 0, "{table}");
    }
}

#[tokio::test]
async fn coach_crud_and_validation() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let updated = coaches::update(
        &t.pool,
        s.coach.id,
        CoachInput {
            first_name: "Cam".into(),
            last_name: "Cosmic".into(),
            archetype: Some("Motivator".into()),
            notes: Some(" ".into()),
        },
    )
    .await
    .unwrap();
    assert_eq!(updated.archetype.as_deref(), Some("Motivator"));
    assert_eq!(updated.notes, None);
    assert_eq!(
        coaches::list_for_dynasty(&t.pool, s.dynasty.id)
            .await
            .unwrap(),
        vec![updated]
    );

    let error = coaches::create(
        &t.pool,
        s.dynasty.id,
        CoachInput {
            first_name: " ".into(),
            last_name: "X".into(),
            archetype: None,
            notes: None,
        },
    )
    .await
    .unwrap_err();
    assert_validation(error, "firstName", "Enter a first name.");

    let missing = coaches::create(
        &t.pool,
        999,
        CoachInput {
            first_name: "A".into(),
            last_name: "B".into(),
            archetype: None,
            notes: None,
        },
    )
    .await
    .unwrap_err();
    assert_eq!(missing.to_string(), "Dynasty 999 was not found.");

    coaches::delete(&t.pool, s.coach.id).await.unwrap();
    assert_eq!(count(&t.pool, "coach").await, 0);
}

#[tokio::test]
async fn teams_are_found_by_any_of_their_names() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    teams::add_alias(&t.pool, s.maryland.id, "TERPS")
        .await
        .unwrap();

    for name in [
        "Maryland",
        "maryland",
        "TERPS",
        "Terrapins",
        "umd",
        " MARYLAND ",
    ] {
        let found = teams::find_by_name(&t.pool, s.dynasty.id, name)
            .await
            .unwrap();
        assert_eq!(found.map(|t| t.id), Some(s.maryland.id), "{name}");
    }
    assert_eq!(
        teams::find_by_name(&t.pool, s.dynasty.id, "Texas")
            .await
            .unwrap(),
        None
    );

    // A name can only point to one team.
    let error = teams::add_alias(&t.pool, s.byu.id, "terps")
        .await
        .unwrap_err();
    assert_eq!(error.to_string(), "\"terps\" is already used for Maryland.");
    let error = teams::add_alias(&t.pool, s.maryland.id, "TERPS")
        .await
        .unwrap_err();
    assert!(matches!(error, AppError::Duplicate(_)));

    let aliases = teams::list_aliases(&t.pool, s.maryland.id).await.unwrap();
    teams::remove_alias(&t.pool, aliases[0].id).await.unwrap();
    assert!(
        teams::list_aliases(&t.pool, s.maryland.id)
            .await
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn team_names_are_unique_within_a_dynasty() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let error = teams::create(
        &t.pool,
        s.dynasty.id,
        TeamInput {
            school_name: "maryland".into(),
            nickname: None,
            abbreviation: None,
            conference: None,
        },
    )
    .await
    .unwrap_err();
    assert_eq!(error.to_string(), "maryland is already in this dynasty.");

    let renamed = teams::update(
        &t.pool,
        s.oregon.id,
        TeamInput {
            school_name: "Oregon State".into(),
            nickname: Some("Beavers".into()),
            abbreviation: None,
            conference: None,
        },
    )
    .await
    .unwrap();
    assert_eq!(renamed.school_name, "Oregon State");
    assert_eq!(
        teams::list_for_dynasty(&t.pool, s.dynasty.id)
            .await
            .unwrap()
            .len(),
        3
    );
}

#[tokio::test]
async fn seasons_know_their_dynasty_year() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let years: Vec<(i64, i64)> = seasons::list_for_dynasty(&t.pool, s.dynasty.id)
        .await
        .unwrap()
        .iter()
        .map(|season| (season.year, season.dynasty_year))
        .collect();
    assert_eq!(years, [(2026, 1), (2027, 2), (2028, 3)]);

    assert_eq!(
        seasons::create(&t.pool, s.dynasty.id, 2026)
            .await
            .unwrap_err()
            .to_string(),
        "The 2026 season already exists."
    );
    assert_validation(
        seasons::create(&t.pool, s.dynasty.id, 2025)
            .await
            .unwrap_err(),
        "year",
        "The dynasty starts in 2026.",
    );
}

#[tokio::test]
async fn team_season_details_are_saved_and_replaced() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let first = seasons::save_team_season(
        &t.pool,
        s.maryland.id,
        s.seasons[0].id,
        TeamSeasonInput {
            conference: Some("Big Ten".into()),
            overall_rating: Some(85),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    let second = seasons::save_team_season(
        &t.pool,
        s.maryland.id,
        s.seasons[0].id,
        TeamSeasonInput {
            conference: Some("Big Ten".into()),
            overall_rating: Some(88),
            offense_rating: Some(91),
            national_champion: true,
            ..Default::default()
        },
    )
    .await
    .unwrap();
    assert_eq!(first.id, second.id);
    assert_eq!(
        (
            second.overall_rating,
            second.offense_rating,
            second.defense_rating,
            second.national_champion
        ),
        (Some(88), Some(91), None, true)
    );

    let error = seasons::save_team_season(
        &t.pool,
        s.maryland.id,
        s.seasons[0].id,
        TeamSeasonInput {
            defense_rating: Some(100),
            ..Default::default()
        },
    )
    .await
    .unwrap_err();
    assert_validation(
        error,
        "defenseRating",
        "The defense rating must be between 1 and 99.",
    );
}

// --- Coaching stints ----------------------------------------------------------

#[tokio::test]
async fn a_coaching_career_across_roles_and_teams() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let [y2026, y2027, y2028] = [s.seasons[0].id, s.seasons[1].id, s.seasons[2].id];

    // Offensive coordinator at Maryland in 2026, promoted to head coach for 2027,
    // then hired away by Oregon for 2028.
    let oc = stints::create(
        &t.pool,
        s.coach.id,
        NewCoachingStint {
            team_id: s.maryland.id,
            role: CoachRole::OffensiveCoordinator,
            start_season_id: y2026,
            start_week: 0,
        },
    )
    .await
    .unwrap();
    stints::end(
        &t.pool,
        oc.id,
        StintEnd {
            end_season_id: y2026,
            end_week: 20,
            end_reason: StintEndReason::Promoted,
        },
    )
    .await
    .unwrap();
    let hc = stints::create(
        &t.pool,
        s.coach.id,
        NewCoachingStint {
            team_id: s.maryland.id,
            role: CoachRole::HeadCoach,
            start_season_id: y2027,
            start_week: 0,
        },
    )
    .await
    .unwrap();

    // Cannot take a new job while the current one is open.
    let error = stints::create(
        &t.pool,
        s.coach.id,
        NewCoachingStint {
            team_id: s.oregon.id,
            role: CoachRole::HeadCoach,
            start_season_id: y2028,
            start_week: 0,
        },
    )
    .await
    .unwrap_err();
    assert_eq!(
        error.to_string(),
        "The coach's current job must end before a new one starts."
    );

    stints::end(
        &t.pool,
        hc.id,
        StintEnd {
            end_season_id: y2027,
            end_week: 20,
            end_reason: StintEndReason::HiredAway,
        },
    )
    .await
    .unwrap();
    stints::create(
        &t.pool,
        s.coach.id,
        NewCoachingStint {
            team_id: s.oregon.id,
            role: CoachRole::HeadCoach,
            start_season_id: y2028,
            start_week: 0,
        },
    )
    .await
    .unwrap();

    let career: Vec<(i64, CoachRole, i64, Option<i64>)> =
        stints::list_for_coach(&t.pool, s.coach.id)
            .await
            .unwrap()
            .iter()
            .map(|st| (st.team_id, st.role, st.start_year, st.end_year))
            .collect();
    assert_eq!(
        career,
        [
            (
                s.maryland.id,
                CoachRole::OffensiveCoordinator,
                2026,
                Some(2026)
            ),
            (s.maryland.id, CoachRole::HeadCoach, 2027, Some(2027)),
            (s.oregon.id, CoachRole::HeadCoach, 2028, None),
        ]
    );
    let current = stints::current(&t.pool, s.coach.id).await.unwrap().unwrap();
    assert_eq!(current.team_id, s.oregon.id);
}

#[tokio::test]
async fn stints_cannot_overlap_or_end_before_they_start() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let first = stints::create(
        &t.pool,
        s.coach.id,
        NewCoachingStint {
            team_id: s.maryland.id,
            role: CoachRole::HeadCoach,
            start_season_id: s.seasons[1].id,
            start_week: 0,
        },
    )
    .await
    .unwrap();

    let error = stints::end(
        &t.pool,
        first.id,
        StintEnd {
            end_season_id: s.seasons[0].id,
            end_week: 5,
            end_reason: StintEndReason::Fired,
        },
    )
    .await
    .unwrap_err();
    assert_validation(
        error,
        "endWeek",
        "A coaching stint cannot end before it starts.",
    );

    stints::end(
        &t.pool,
        first.id,
        StintEnd {
            end_season_id: s.seasons[1].id,
            end_week: 15,
            end_reason: StintEndReason::HiredAway,
        },
    )
    .await
    .unwrap();
    // An open-ended job starting in 2026 would overlap the Maryland job (2027 weeks 0-15).
    let earlier = stints::create(
        &t.pool,
        s.coach.id,
        NewCoachingStint {
            team_id: s.oregon.id,
            role: CoachRole::HeadCoach,
            start_season_id: s.seasons[0].id,
            start_week: 0,
        },
    )
    .await
    .unwrap_err();
    assert_eq!(earlier.to_string(), "This overlaps the coach's 2027 job.");
    // Changing jobs before the bowl game: leave after week 15, start the new job in week 16.
    stints::create(
        &t.pool,
        s.coach.id,
        NewCoachingStint {
            team_id: s.oregon.id,
            role: CoachRole::HeadCoach,
            start_season_id: s.seasons[1].id,
            start_week: 16,
        },
    )
    .await
    .unwrap();
}

#[tokio::test]
async fn stints_must_stay_within_the_dynasty() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let other = sample(&t.pool).await;
    let error = stints::create(
        &t.pool,
        s.coach.id,
        NewCoachingStint {
            team_id: other.maryland.id,
            role: CoachRole::HeadCoach,
            start_season_id: s.seasons[0].id,
            start_week: 0,
        },
    )
    .await
    .unwrap_err();
    assert_validation(error, "teamId", "The team belongs to a different dynasty.");
}

// --- Games ------------------------------------------------------------------

#[tokio::test]
async fn scheduling_and_recording_a_game() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let season = s.seasons[0].id;
    let mut input = game_input(3, s.maryland.id, s.byu.id);
    input.home_rank = Some(1);
    input.away_rank = Some(5);
    let game = games::create(&t.pool, season, input).await.unwrap();
    assert_eq!(game.status, GameStatus::Scheduled);

    let quarters = |team: i64, pts: [i64; 4]| {
        pts.into_iter().enumerate().map(move |(i, p)| PeriodScore {
            team_id: team,
            period: i as i64 + 1,
            points: p,
        })
    };
    let result = GameResult {
        home_score: 56,
        away_score: 20,
        overtime_periods: 0,
        period_scores: quarters(s.maryland.id, [7, 7, 14, 28])
            .chain(quarters(s.byu.id, [7, 3, 10, 0]))
            .collect(),
    };
    let finished = games::record_result(&t.pool, game.id, result)
        .await
        .unwrap();
    assert_eq!(
        (finished.status, finished.home_score, finished.away_score),
        (GameStatus::Final, Some(56), Some(20))
    );
    assert_eq!(
        games::period_scores(&t.pool, game.id).await.unwrap().len(),
        8
    );

    let bad = GameResult {
        home_score: 50,
        away_score: 20,
        overtime_periods: 0,
        period_scores: quarters(s.maryland.id, [7, 7, 14, 28]).collect(),
    };
    assert!(games::record_result(&t.pool, game.id, bad).await.is_err());
    assert_eq!(
        games::get(&t.pool, game.id).await.unwrap().home_score,
        Some(56),
        "a rejected result changes nothing"
    );

    let cleared = games::clear_result(&t.pool, game.id).await.unwrap();
    assert_eq!(
        (cleared.status, cleared.home_score),
        (GameStatus::Scheduled, None)
    );
    assert!(
        games::period_scores(&t.pool, game.id)
            .await
            .unwrap()
            .is_empty()
    );
}

#[tokio::test]
async fn a_team_plays_once_per_week() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let season = s.seasons[0].id;
    let game = games::create(&t.pool, season, game_input(3, s.maryland.id, s.byu.id))
        .await
        .unwrap();

    let error = games::create(&t.pool, season, game_input(3, s.oregon.id, s.maryland.id))
        .await
        .unwrap_err();
    assert_eq!(error.to_string(), "Maryland already has a game in week 3.");
    games::create(&t.pool, season, game_input(4, s.oregon.id, s.maryland.id))
        .await
        .unwrap();

    // Moving a game to a week where a team is busy is refused; moving it to a free week works.
    let error = games::update_schedule(&t.pool, game.id, game_input(4, s.maryland.id, s.byu.id))
        .await
        .unwrap_err();
    assert!(matches!(error, AppError::Conflict(_)));
    let moved = games::update_schedule(&t.pool, game.id, game_input(5, s.maryland.id, s.byu.id))
        .await
        .unwrap();
    assert_eq!(moved.week, 5);

    let weeks: Vec<i64> = games::list_for_season(&t.pool, season)
        .await
        .unwrap()
        .iter()
        .map(|g| g.week)
        .collect();
    assert_eq!(weeks, [4, 5]);
}

#[tokio::test]
async fn game_rules() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let other = sample(&t.pool).await;
    let season = s.seasons[0].id;

    assert_validation(
        games::create(&t.pool, season, game_input(1, s.maryland.id, s.maryland.id))
            .await
            .unwrap_err(),
        "awayTeamId",
        "A team cannot play itself.",
    );
    assert_validation(
        games::create(&t.pool, season, game_input(31, s.maryland.id, s.byu.id))
            .await
            .unwrap_err(),
        "week",
        "The week must be between 0 and 30.",
    );
    assert_validation(
        games::create(&t.pool, season, game_input(1, s.maryland.id, other.byu.id))
            .await
            .unwrap_err(),
        "awayTeamId",
        "The away team belongs to a different dynasty.",
    );
}

// --- Statistics ---------------------------------------------------------------

#[tokio::test]
async fn box_scores_and_player_lines() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let game = games::create(
        &t.pool,
        s.seasons[0].id,
        game_input(3, s.maryland.id, s.byu.id),
    )
    .await
    .unwrap();

    let terps = TeamGameStats {
        game_id: game.id,
        team_id: s.maryland.id,
        first_downs: Some(28),
        total_offense: Some(623),
        rush_yards: Some(202),
        passing_yards: Some(421),
        completions: Some(24),
        pass_attempts: Some(27),
        punt_average: Some(0.0),
        time_of_possession_seconds: Some(498),
        ..Default::default()
    };
    stats::save_team_stats(&t.pool, &terps).await.unwrap();
    // Saving again replaces the earlier values.
    let corrected = stats::save_team_stats(
        &t.pool,
        &TeamGameStats {
            first_downs: Some(27),
            ..terps.clone()
        },
    )
    .await
    .unwrap();
    assert_eq!(corrected.first_downs, Some(27));
    assert_eq!(corrected.total_offense, Some(623));

    let cougars = TeamGameStats {
        game_id: game.id,
        team_id: s.byu.id,
        first_downs: Some(8),
        ..Default::default()
    };
    stats::save_team_stats(&t.pool, &cougars).await.unwrap();
    let both = stats::team_stats_for_game(&t.pool, game.id).await.unwrap();
    assert_eq!(
        both.iter().map(|b| b.team_id).collect::<Vec<_>>(),
        [s.maryland.id, s.byu.id]
    );

    let phenix = players::create(
        &t.pool,
        s.dynasty.id,
        PlayerInput {
            first_name: None,
            last_name: "Phenix".into(),
            position: Some("qb".into()),
        },
    )
    .await
    .unwrap();
    assert_eq!(phenix.position.as_deref(), Some("QB"));
    let passing = PassingLine {
        game_id: game.id,
        player_id: phenix.id,
        team_id: s.maryland.id,
        rating: Some(282.0),
        yards: Some(421),
        tds: Some(6),
        interceptions: Some(1),
        long: Some(71),
        sacks: Some(0),
        completions: Some(23),
        attempts: Some(27),
    };
    assert_eq!(
        stats::save_passing(&t.pool, &passing).await.unwrap(),
        passing
    );
    let rushing = RushingLine {
        game_id: game.id,
        player_id: phenix.id,
        team_id: s.maryland.id,
        carries: Some(6),
        yards: Some(79),
        tds: Some(1),
        ..Default::default()
    };
    stats::save_rushing(&t.pool, &rushing).await.unwrap();
    let receiving = ReceivingLine {
        game_id: game.id,
        player_id: phenix.id,
        team_id: s.maryland.id,
        receptions: Some(1),
        yards: Some(-2),
        ..Default::default()
    };
    stats::save_receiving(&t.pool, &receiving).await.unwrap();

    assert_eq!(
        stats::passing_for_game(&t.pool, game.id)
            .await
            .unwrap()
            .len(),
        1
    );
    assert_eq!(
        stats::rushing_for_game(&t.pool, game.id).await.unwrap()[0].yards,
        Some(79)
    );
    assert_eq!(
        stats::receiving_for_game(&t.pool, game.id).await.unwrap()[0].yards,
        Some(-2)
    );

    stats::delete_player_line(
        &t.pool,
        stats::PlayerStatCategory::Receiving,
        game.id,
        phenix.id,
    )
    .await
    .unwrap();
    assert!(
        stats::receiving_for_game(&t.pool, game.id)
            .await
            .unwrap()
            .is_empty()
    );
    stats::delete_team_stats(&t.pool, game.id, s.byu.id)
        .await
        .unwrap();
    assert_eq!(
        stats::team_stats_for_game(&t.pool, game.id)
            .await
            .unwrap()
            .len(),
        1
    );

    // Deleting a player removes their statistic lines.
    players::delete(&t.pool, phenix.id).await.unwrap();
    assert_eq!(count(&t.pool, "player_game_passing").await, 0);
}

#[tokio::test]
async fn statistics_rules() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let other = sample(&t.pool).await;
    let game = games::create(
        &t.pool,
        s.seasons[0].id,
        game_input(3, s.maryland.id, s.byu.id),
    )
    .await
    .unwrap();

    let error = stats::save_team_stats(
        &t.pool,
        &TeamGameStats {
            game_id: game.id,
            team_id: s.oregon.id,
            ..Default::default()
        },
    )
    .await
    .unwrap_err();
    assert_validation(error, "teamId", "That team did not play in this game.");

    let error = stats::save_team_stats(
        &t.pool,
        &TeamGameStats {
            game_id: game.id,
            team_id: s.maryland.id,
            completions: Some(30),
            pass_attempts: Some(27),
            ..Default::default()
        },
    )
    .await
    .unwrap_err();
    assert_validation(
        error,
        "completions",
        "Completions (30) cannot be more than pass attempts (27).",
    );

    let outsider = players::create(
        &t.pool,
        other.dynasty.id,
        PlayerInput {
            first_name: None,
            last_name: "Elsewhere".into(),
            position: None,
        },
    )
    .await
    .unwrap();
    let error = stats::save_passing(
        &t.pool,
        &PassingLine {
            game_id: game.id,
            player_id: outsider.id,
            team_id: s.maryland.id,
            ..Default::default()
        },
    )
    .await
    .unwrap_err();
    assert_validation(
        error,
        "playerId",
        "The player belongs to a different dynasty.",
    );
}

// --- Players and rosters -----------------------------------------------------------

#[tokio::test]
async fn rosters_by_season() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let ts = seasons::save_team_season(
        &t.pool,
        s.maryland.id,
        s.seasons[0].id,
        TeamSeasonInput::default(),
    )
    .await
    .unwrap();
    let qb = players::create(
        &t.pool,
        s.dynasty.id,
        PlayerInput {
            first_name: Some("R".into()),
            last_name: "Phenix".into(),
            position: Some("QB".into()),
        },
    )
    .await
    .unwrap();
    let wr = players::create(
        &t.pool,
        s.dynasty.id,
        PlayerInput {
            first_name: Some("S".into()),
            last_name: "Turbin".into(),
            position: Some("WR".into()),
        },
    )
    .await
    .unwrap();

    players::save_roster_entry(
        &t.pool,
        qb.id,
        ts.id,
        RosterEntryInput {
            jersey_number: Some(9),
            class_year: Some(ClassYear::Jr),
            overall: Some(88),
            ..Default::default()
        },
    )
    .await
    .unwrap();
    players::save_roster_entry(
        &t.pool,
        wr.id,
        ts.id,
        RosterEntryInput {
            jersey_number: Some(3),
            class_year: Some(ClassYear::Fr),
            redshirted: true,
            ..Default::default()
        },
    )
    .await
    .unwrap();
    // Updating an entry keeps one row per player per season.
    players::save_roster_entry(
        &t.pool,
        qb.id,
        ts.id,
        RosterEntryInput {
            jersey_number: Some(1),
            class_year: Some(ClassYear::Jr),
            overall: Some(90),
            ..Default::default()
        },
    )
    .await
    .unwrap();

    let roster = players::roster(&t.pool, ts.id).await.unwrap();
    let rows: Vec<(String, Option<i64>, Option<ClassYear>)> = roster
        .iter()
        .map(|r| (r.last_name.clone(), r.jersey_number, r.class_year))
        .collect();
    assert_eq!(
        rows,
        [
            ("Phenix".into(), Some(1), Some(ClassYear::Jr)),
            ("Turbin".into(), Some(3), Some(ClassYear::Fr))
        ]
    );

    assert_validation(
        players::save_roster_entry(
            &t.pool,
            wr.id,
            ts.id,
            RosterEntryInput {
                jersey_number: Some(100),
                ..Default::default()
            },
        )
        .await
        .unwrap_err(),
        "jerseyNumber",
        "The jersey number must be between 0 and 99.",
    );

    players::remove_roster_entry(&t.pool, roster[0].id)
        .await
        .unwrap();
    assert_eq!(players::roster(&t.pool, ts.id).await.unwrap().len(), 1);
    let renamed = players::update(
        &t.pool,
        wr.id,
        PlayerInput {
            first_name: Some("Sam".into()),
            last_name: "Turbin".into(),
            position: Some("rb".into()),
        },
    )
    .await
    .unwrap();
    assert_eq!(
        (renamed.first_name.as_deref(), renamed.position.as_deref()),
        (Some("Sam"), Some("RB"))
    );
    assert_eq!(
        players::list_for_dynasty(&t.pool, s.dynasty.id)
            .await
            .unwrap()
            .len(),
        2
    );
}

// --- Imports ------------------------------------------------------------------

#[tokio::test]
async fn the_same_screenshot_cannot_be_imported_twice() {
    let t = common::open().await;
    let s = sample(&t.pool).await;
    let game = games::create(
        &t.pool,
        s.seasons[0].id,
        game_input(3, s.maryland.id, s.byu.id),
    )
    .await
    .unwrap();
    let hash = "A".repeat(64);
    let input = || ScreenshotImportInput {
        image_hash: hash.clone(),
        screen_type: ScreenType::BoxScore,
        team_shown: None,
    };

    let first = imports::record(&t.pool, game.id, input()).await.unwrap();
    assert_eq!(first.image_hash, "a".repeat(64));
    assert_eq!(
        imports::record(&t.pool, game.id, input())
            .await
            .unwrap_err()
            .to_string(),
        "This screenshot was already imported into this game."
    );
    assert_eq!(
        imports::find_by_hash(&t.pool, &hash).await.unwrap(),
        vec![first]
    );
    assert_eq!(
        imports::list_for_game(&t.pool, game.id)
            .await
            .unwrap()
            .len(),
        1
    );

    let error = imports::record(
        &t.pool,
        game.id,
        ScreenshotImportInput {
            image_hash: "xyz".into(),
            screen_type: ScreenType::Passing,
            team_shown: None,
        },
    )
    .await
    .unwrap_err();
    assert_validation(error, "imageHash", "The image fingerprint is not valid.");
}
