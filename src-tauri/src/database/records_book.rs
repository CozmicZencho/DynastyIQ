//! The records book: gathers the coach's coached games, box scores, player
//! lines, and season totals, and hands them to `models::records_book`.

use std::collections::BTreeMap;

use sqlx::{FromRow, SqlitePool};

use super::{overview, seasons, stats};
use crate::error::{AppError, AppResult};
use crate::models::records_book::{
    PlayerSeasonTotals, PlayerStat, RecordGameData, RecordPlayer, RecordSeasonData, RecordsBook,
    records_book,
};
use crate::models::{OverviewSeason, Team, TeamSeasonStats, week_label};

#[derive(FromRow)]
struct SeasonLine {
    player_id: i64,
    a: Option<f64>,
    b: Option<f64>,
    c: Option<f64>,
    d: Option<f64>,
}

/// The saved season player totals the records book keeps, by player.
async fn player_totals(
    pool: &SqlitePool,
    team_season_id: i64,
) -> AppResult<Vec<PlayerSeasonTotals>> {
    use PlayerStat::*;
    // Each query names its four values a to d, matched to statistics below.
    // They are read as REAL, because sacks come in halves.
    let queries: [(&'static str, [Option<PlayerStat>; 4]); 4] = [
        (
            "SELECT player_id, CAST(yards AS REAL) AS a, CAST(tds AS REAL) AS b, \
             CAST(NULL AS REAL) AS c, CAST(NULL AS REAL) AS d \
             FROM player_season_passing WHERE team_season_id = ?",
            [Some(PassingYards), Some(PassingTds), None, None],
        ),
        (
            "SELECT player_id, CAST(yards AS REAL) AS a, CAST(tds AS REAL) AS b, \
             CAST(NULL AS REAL) AS c, CAST(NULL AS REAL) AS d \
             FROM player_season_rushing WHERE team_season_id = ?",
            [Some(RushingYards), Some(RushingTds), None, None],
        ),
        (
            "SELECT player_id, CAST(yards AS REAL) AS a, CAST(receptions AS REAL) AS b, \
             CAST(tds AS REAL) AS c, CAST(NULL AS REAL) AS d \
             FROM player_season_receiving WHERE team_season_id = ?",
            [
                Some(ReceivingYards),
                Some(Receptions),
                Some(ReceivingTds),
                None,
            ],
        ),
        (
            // Total tackles are solo plus assists, worked out only when both are saved.
            "SELECT player_id, CAST(solo + assists AS REAL) AS a, \
             CAST(tackles_for_loss AS REAL) AS b, CAST(sacks AS REAL) AS c, \
             CAST(interceptions AS REAL) AS d FROM player_season_defense WHERE team_season_id = ?",
            [
                Some(Tackles),
                Some(TacklesForLoss),
                Some(Sacks),
                Some(Interceptions),
            ],
        ),
    ];
    let mut by_player: BTreeMap<i64, PlayerSeasonTotals> = BTreeMap::new();
    for (query, stats) in queries {
        let rows: Vec<SeasonLine> = sqlx::query_as(query)
            .bind(team_season_id)
            .fetch_all(pool)
            .await?;
        for row in rows {
            let totals = by_player
                .entry(row.player_id)
                .or_insert_with(|| PlayerSeasonTotals {
                    player_id: row.player_id,
                    ..Default::default()
                });
            for (stat, value) in stats.iter().zip([row.a, row.b, row.c, row.d]) {
                if let (Some(stat), Some(value)) = (stat, value) {
                    totals.values.insert(*stat, value);
                }
            }
        }
    }
    Ok(by_player.into_values().collect())
}

#[derive(FromRow)]
struct PlayerRow {
    id: i64,
    first_name: Option<String>,
    last_name: String,
    position: Option<String>,
}

/// Everything the records book reads, for every season the coach coached.
pub struct RecordsData {
    /// Every school the coach has coached, in the order they were coached.
    pub schools: Vec<Team>,
    /// Oldest first.
    pub seasons: Vec<RecordSeasonData>,
    pub players: BTreeMap<i64, RecordPlayer>,
}

/// Gathers the coached final games, box scores, player lines, and season
/// totals of every season the coach coached. `None` if the dynasty has no coach.
pub async fn gather(pool: &SqlitePool, dynasty_id: i64) -> AppResult<Option<RecordsData>> {
    let Some(overview) = overview::get(pool, dynasty_id).await? else {
        return Ok(None);
    };
    let mut schools: Vec<Team> = Vec::new();
    let mut data = Vec::new();
    for group in &overview.jobs {
        if group.job.is_none() {
            continue;
        }
        for entry in &group.seasons {
            let Some(team) = &entry.schedule.team else {
                continue;
            };
            if !schools.iter().any(|s| s.id == team.id) {
                schools.push(team.clone());
            }
            data.push(season_data(pool, entry, team.clone()).await?);
        }
    }

    let players: BTreeMap<i64, RecordPlayer> = sqlx::query_as::<_, PlayerRow>(
        "SELECT id, first_name, last_name, position FROM player WHERE dynasty_id = ?",
    )
    .bind(dynasty_id)
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|p| {
        (
            p.id,
            RecordPlayer {
                id: p.id,
                first_name: p.first_name,
                last_name: p.last_name,
                position: p.position,
            },
        )
    })
    .collect();

    Ok(Some(RecordsData {
        schools,
        seasons: data,
        players,
    }))
}

async fn season_data(
    pool: &SqlitePool,
    entry: &OverviewSeason,
    team: Team,
) -> AppResult<RecordSeasonData> {
    let season = &entry.schedule.season;
    let mut games = Vec::new();
    for week in &entry.schedule.weeks {
        let Some(game) = &week.game else { continue };
        if !game.coached || game.outcome.is_none() {
            continue;
        }
        let (ours, theirs): (Vec<_>, Vec<_>) = stats::team_stats_for_game(pool, game.id)
            .await?
            .into_iter()
            .partition(|s| s.team_id == team.id);
        let mine = |id: i64| id == team.id;
        games.push(RecordGameData {
            game: game.clone(),
            week: week.week,
            week_label: week_label(week.week),
            team: ours.into_iter().next(),
            opponent: theirs.into_iter().next(),
            passing: stats::passing_for_game(pool, game.id)
                .await?
                .into_iter()
                .filter(|l| mine(l.team_id))
                .collect(),
            rushing: stats::rushing_for_game(pool, game.id)
                .await?
                .into_iter()
                .filter(|l| mine(l.team_id))
                .collect(),
            receiving: stats::receiving_for_game(pool, game.id)
                .await?
                .into_iter()
                .filter(|l| mine(l.team_id))
                .collect(),
        });
    }
    let (mut totals, mut players) = (None, Vec::new());
    if let Some(ts) = seasons::get_team_season(pool, team.id, season.id).await? {
        totals = sqlx::query_as::<_, TeamSeasonStats>(
            "SELECT * FROM team_season_stats WHERE team_season_id = ?",
        )
        .bind(ts.id)
        .fetch_optional(pool)
        .await?;
        players = player_totals(pool, ts.id).await?;
    }
    Ok(RecordSeasonData {
        year: season.year,
        school: team,
        games,
        totals,
        player_totals: players,
    })
}

/// The records book for one of the coach's programs (`team_id`), or for the
/// whole career (`None`). `None` if the dynasty has no coach.
pub async fn get(
    pool: &SqlitePool,
    dynasty_id: i64,
    team_id: Option<i64>,
) -> AppResult<Option<RecordsBook>> {
    let Some(data) = gather(pool, dynasty_id).await? else {
        return Ok(None);
    };
    let school = match team_id {
        Some(id) => Some(
            data.schools
                .iter()
                .find(|s| s.id == id)
                .cloned()
                .ok_or_else(|| AppError::not_found("program"))?,
        ),
        None => None,
    };
    let in_scope: Vec<RecordSeasonData> = data
        .seasons
        .into_iter()
        .filter(|s| team_id.is_none_or(|id| id == s.school.id))
        .collect();
    Ok(Some(records_book(
        school,
        data.schools,
        &in_scope,
        &data.players,
    )))
}
