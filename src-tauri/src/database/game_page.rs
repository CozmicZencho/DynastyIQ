//! The game page: one of the coach's team's games, with its scores and box scores.

use std::collections::HashSet;

use sqlx::{AssertSqlSafe, SqlitePool};

use super::{career, games, roster, schedule, season_sums, seasons, stats, teams};
use crate::error::{AppError, AppResult};
use crate::models::{
    CheckSide, CoachingStint, Game, GamePage, GameResult, GameScoreInput, Meeting, PeriodScore,
    PlayerLine, PlayerLinesInput, ScheduleGame, Team, TeamGameStats, check_box_score,
    check_players, week_label,
};

/// The game with the coach's team in it, or an error if the coach's team didn't play.
pub(super) async fn coach_game(
    pool: &SqlitePool,
    game_id: i64,
) -> AppResult<(Game, Team, CoachingStint)> {
    let game = games::get(pool, game_id).await?;
    let Some((team, stint)) = schedule::stint_for_season(pool, game.season_id).await? else {
        return Err(AppError::Conflict(
            "The coach had no team that season, so this game has no page.".into(),
        ));
    };
    if game.home_team_id != team.id && game.away_team_id != team.id {
        return Err(AppError::Conflict(format!(
            "{} did not play in this game.",
            team.school_name
        )));
    }
    Ok((game, team, stint))
}

pub(super) fn opponent_id(game: &Game, team: &Team) -> i64 {
    if game.home_team_id == team.id {
        game.away_team_id
    } else {
        game.home_team_id
    }
}

pub async fn get(pool: &SqlitePool, game_id: i64) -> AppResult<GamePage> {
    let (game, team, stint) = coach_game(pool, game_id).await?;
    let season = seasons::get(pool, game.season_id).await?;
    let opponent = teams::get_in_year(pool, opponent_id(&game, &team), season.year).await?;
    let has_stats = schedule::games_with_stats(pool, game.season_id)
        .await?
        .contains(&game.id);
    let coached = career::coached(&stint, season.year, &game);

    let periods = games::period_scores(pool, game.id).await?;
    let has_period_scores = !periods.is_empty();
    let (team_periods, opponent_periods): (Vec<PeriodScore>, Vec<PeriodScore>) =
        periods.into_iter().partition(|p| p.team_id == team.id);
    let mut box_scores = stats::team_stats_for_game(pool, game.id).await?;
    let take = |list: &mut Vec<TeamGameStats>, id: i64| {
        list.iter()
            .position(|s| s.team_id == id)
            .map(|i| list.remove(i))
    };
    let team_stats = take(&mut box_scores, team.id);
    let opponent_stats = take(&mut box_scores, opponent.id);
    let team_id = team.id;
    let ours = move |id: i64| id == team_id;
    let passing = stats::passing_for_game(pool, game.id).await?;
    let rushing = stats::rushing_for_game(pool, game.id).await?;
    let receiving = stats::receiving_for_game(pool, game.id).await?;
    let season_roster = roster::get(pool, game.season_id).await?;

    let passing: Vec<_> = passing.into_iter().filter(|l| ours(l.team_id)).collect();
    let rushing: Vec<_> = rushing.into_iter().filter(|l| ours(l.team_id)).collect();
    let receiving: Vec<_> = receiving.into_iter().filter(|l| ours(l.team_id)).collect();
    let mut checks = Vec::new();
    if let Some(s) = &team_stats {
        checks.extend(check_box_score(CheckSide::Team, s));
        checks.extend(check_players(s, &passing, &rushing, &receiving));
    }
    if let Some(s) = &opponent_stats {
        checks.extend(check_box_score(CheckSide::Opponent, s));
    }
    let meetings = meetings(pool, &game, &opponent).await?;

    Ok(GamePage {
        week: game.week,
        week_label: week_label(game.week),
        status: game.status,
        overtime_periods: game.overtime_periods,
        game: ScheduleGame::from_game(
            &game,
            &team,
            opponent,
            has_stats,
            has_period_scores,
            coached,
        ),
        season,
        team,
        team_periods,
        opponent_periods,
        team_stats,
        opponent_stats,
        passing,
        rushing,
        receiving,
        checks,
        meetings,
        roster: season_roster.players,
        returning: season_roster.returning,
    })
}

/// The coach's other games against the opponent, in any season and with any
/// of the coach's teams, oldest first.
async fn meetings(pool: &SqlitePool, game: &Game, opponent: &Team) -> AppResult<Vec<Meeting>> {
    let others: Vec<Game> = sqlx::query_as(
        "SELECT g.* FROM game g JOIN season s ON s.id = g.season_id
         WHERE s.dynasty_id = (SELECT dynasty_id FROM season WHERE id = ?)
           AND (g.home_team_id = ? OR g.away_team_id = ?) AND g.id != ?
         ORDER BY s.year, g.week",
    )
    .bind(game.season_id)
    .bind(opponent.id)
    .bind(opponent.id)
    .bind(game.id)
    .fetch_all(pool)
    .await?;
    let mut meetings = Vec::new();
    for other in others {
        let Some((team, stint)) = schedule::stint_for_season(pool, other.season_id).await? else {
            continue;
        };
        if other.home_team_id != team.id && other.away_team_id != team.id {
            continue;
        }
        let season = seasons::get(pool, other.season_id).await?;
        let has_stats = schedule::games_with_stats(pool, other.season_id)
            .await?
            .contains(&other.id);
        let has_period_scores = schedule::games_with_period_scores(pool, other.season_id)
            .await?
            .contains(&other.id);
        let coached = career::coached(&stint, season.year, &other);
        // Each meeting with both teams' conferences of its season.
        let mut opponent = opponent.clone();
        teams::conference_history(pool, opponent.dynasty_id)
            .await?
            .apply(&mut opponent, season.year);
        meetings.push(Meeting {
            year: season.year,
            week_label: week_label(other.week),
            game: ScheduleGame::from_game(
                &other,
                &team,
                opponent,
                has_stats,
                has_period_scores,
                coached,
            ),
            team,
        });
    }
    Ok(meetings)
}

/// Records the final score from the coach's team's side. Empty scores mark the
/// game as not played; its statistics are kept.
pub async fn save_score(
    pool: &SqlitePool,
    game_id: i64,
    input: GameScoreInput,
) -> AppResult<GamePage> {
    let (game, team, _) = coach_game(pool, game_id).await?;
    let (team_rank, opponent_rank) = input.ranks()?;
    let home = game.home_team_id == team.id;
    let (home_rank, away_rank) = if home {
        (team_rank, opponent_rank)
    } else {
        (opponent_rank, team_rank)
    };
    let Some((ours, theirs)) = input.scores()? else {
        games::set_ranks(pool, game_id, home_rank, away_rank).await?;
        games::clear_result(pool, game_id).await?;
        return get(pool, game_id).await;
    };
    let [team_periods, opponent_periods] = input.periods()?;
    let opponent = opponent_id(&game, &team);
    let (home_score, away_score) = if home { (ours, theirs) } else { (theirs, ours) };
    let period_scores = team_periods
        .into_iter()
        .map(|(period, points)| PeriodScore {
            team_id: team.id,
            period,
            points,
        })
        .chain(
            opponent_periods
                .into_iter()
                .map(|(period, points)| PeriodScore {
                    team_id: opponent,
                    period,
                    points,
                }),
        )
        .collect();
    let result = GameResult {
        home_score,
        away_score,
        overtime_periods: input.overtime_periods,
        period_scores,
    };
    // Field names come back from the home/away view; point them at the form's.
    let form_field = |e: AppError| match e {
        AppError::Validation { field, message } => {
            let field = match (field.as_str(), home) {
                ("homeScore", true) | ("awayScore", false) => "teamScore",
                ("homeScore", false) | ("awayScore", true) => "opponentScore",
                _ => field.as_str(),
            };
            AppError::validation(field, message)
        }
        other => other,
    };
    // Check the result before writing the ranks, so a bad score saves nothing.
    result.validate_for(&game).map_err(form_field)?;
    let over = season_sums::team_game_overage(pool, game.season_id, team.id, game_id, |g| {
        g.team_score = Some(ours);
        g.opponent_score = Some(theirs);
    })
    .await?;
    if let Some(over) = over {
        let field = if over.field == "pointsAllowed" {
            "opponentScore"
        } else {
            "teamScore"
        };
        let year = seasons::get(pool, game.season_id).await?.year;
        return Err(AppError::validation(field, over.game_message(year)));
    }
    games::set_ranks(pool, game_id, home_rank, away_rank).await?;
    games::record_result(pool, game_id, result)
        .await
        .map_err(form_field)?;
    get(pool, game_id).await
}

/// Saves both teams' box scores. A box score with nothing in it is removed.
/// Nothing is saved unless both are valid.
pub async fn save_box_scores(
    pool: &SqlitePool,
    game_id: i64,
    team_stats: TeamGameStats,
    opponent_stats: TeamGameStats,
) -> AppResult<GamePage> {
    let (game, team, _) = coach_game(pool, game_id).await?;
    let sides = [
        ("team", team.id, team_stats),
        ("opponent", opponent_id(&game, &team), opponent_stats),
    ]
    .map(|(prefix, team_id, stats)| {
        (
            prefix,
            TeamGameStats {
                game_id,
                team_id,
                ..stats
            },
        )
    });
    for (prefix, stats) in &sides {
        stats.validate().map_err(|e| match e {
            AppError::Validation { field, message } => {
                AppError::validation(format!("{prefix}.{field}"), message)
            }
            other => other,
        })?;
    }
    let [(_, ours), (_, theirs)] = &sides;
    let over = season_sums::team_game_overage(pool, game.season_id, team.id, game_id, |g| {
        g.team = (!ours.is_empty()).then(|| ours.clone());
        g.opponent = (!theirs.is_empty()).then(|| theirs.clone());
    })
    .await?;
    if let Some(over) = over {
        let year = seasons::get(pool, game.season_id).await?.year;
        return Err(AppError::validation(
            box_score_field(&over.field),
            over.game_message(year),
        ));
    }
    let existing = stats::team_stats_for_game(pool, game_id).await?;
    for (_, stats) in &sides {
        if !stats.is_empty() {
            stats::save_team_stats(pool, stats).await?;
        } else if existing.iter().any(|s| s.team_id == stats.team_id) {
            stats::delete_team_stats(pool, game_id, stats.team_id).await?;
        }
    }
    get(pool, game_id).await
}

/// The game page's box score field for a season total the box scores add up to.
fn box_score_field(season_field: &str) -> &'static str {
    match season_field {
        "totalYards" => "team.totalOffense",
        "passYards" => "team.passingYards",
        "passTds" => "team.passTds",
        "rushYards" => "team.rushYards",
        "rushTds" => "team.rushTds",
        "firstDowns" => "team.firstDowns",
        "interceptionsThrown" => "team.interceptionsThrown",
        "fumblesLost" => "team.fumblesLost",
        "yardsAllowed" => "opponent.totalOffense",
        "passYardsAllowed" => "opponent.passingYards",
        "rushYardsAllowed" => "opponent.rushYards",
        "interceptions" => "opponent.interceptionsThrown",
        _ => "opponent.fumblesLost",
    }
}

/// Replaces the coach's team's player lines. Every player must be on that
/// season's roster. Nothing is saved unless every line is valid.
pub async fn save_player_lines(
    pool: &SqlitePool,
    game_id: i64,
    input: PlayerLinesInput,
) -> AppResult<GamePage> {
    let (game, team, _) = coach_game(pool, game_id).await?;
    let year = seasons::get(pool, game.season_id).await?.year;
    let on_roster: HashSet<i64> = roster::get(pool, game.season_id)
        .await?
        .players
        .iter()
        .map(|e| e.player_id)
        .collect();
    let check = Lines {
        game_id,
        team_id: team.id,
        year,
        on_roster: &on_roster,
    };
    let passing = check.prepare(input.passing)?;
    let rushing = check.prepare(input.rushing)?;
    let receiving = check.prepare(input.receiving)?;
    let mut new = Vec::new();
    collect_lines(&mut new, "passing", &passing)?;
    collect_lines(&mut new, "rushing", &rushing)?;
    collect_lines(&mut new, "receiving", &receiving)?;
    if let Some((field, over)) =
        season_sums::player_game_overage(pool, game.season_id, team.id, game_id, &new).await?
    {
        return Err(AppError::validation(field, over.game_message(year)));
    }

    for table in [
        "player_game_passing",
        "player_game_rushing",
        "player_game_receiving",
    ] {
        sqlx::query(AssertSqlSafe(format!(
            "DELETE FROM {table} WHERE game_id = ? AND team_id = ?"
        )))
        .bind(game_id)
        .bind(team.id)
        .execute(pool)
        .await?;
    }
    for (_, line) in &passing {
        stats::save_passing(pool, line).await?;
    }
    for (_, line) in &rushing {
        stats::save_rushing(pool, line).await?;
    }
    for (_, line) in &receiving {
        stats::save_receiving(pool, line).await?;
    }
    get(pool, game_id).await
}

/// A category's kept lines as `NewLine`s, with their form rows and their
/// values in camelCase as they serialize.
fn collect_lines<L: PlayerLine + serde::Serialize>(
    into: &mut Vec<season_sums::NewLine>,
    category: &'static str,
    lines: &[(usize, L)],
) -> AppResult<()> {
    for (row, line) in lines {
        let row = *row;
        let serde_json::Value::Object(values) = serde_json::to_value(line)
            .map_err(|e| AppError::Conflict(format!("Couldn't read a player line: {e}.")))?
        else {
            continue;
        };
        into.push(season_sums::NewLine {
            category,
            row,
            player_id: line.player_id(),
            values,
        });
    }
    Ok(())
}

struct Lines<'a> {
    game_id: i64,
    team_id: i64,
    year: i64,
    on_roster: &'a HashSet<i64>,
}

impl Lines<'_> {
    /// Places and checks a category's lines, dropping empty ones. Error fields
    /// name the category and row, like `rushing.2.carries`.
    fn prepare<L: PlayerLine>(&self, lines: Vec<L>) -> AppResult<Vec<(usize, L)>> {
        let mut seen = HashSet::new();
        let mut kept = Vec::new();
        for (row, mut line) in lines.into_iter().enumerate() {
            let field = |name: &str| format!("{}.{row}.{name}", L::CATEGORY);
            line.place(self.game_id, self.team_id);
            if line.is_empty() {
                continue;
            }
            if !self.on_roster.contains(&line.player_id()) {
                return Err(AppError::validation(
                    field("playerId"),
                    format!(
                        "That player is not on the {} roster. Add them to the roster first.",
                        self.year
                    ),
                ));
            }
            if !seen.insert(line.player_id()) {
                return Err(AppError::validation(
                    field("playerId"),
                    format!("That player already has a {} line.", L::CATEGORY),
                ));
            }
            line.validate().map_err(|e| match e {
                AppError::Validation {
                    field: name,
                    message,
                } => AppError::validation(field(&name), message),
                other => other,
            })?;
            kept.push((row, line));
        }
        Ok(kept)
    }
}
