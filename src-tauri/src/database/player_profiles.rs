//! The coach's team's player profiles for a season, from the players' season
//! totals and game lines.

use std::collections::{BTreeMap, HashMap, HashSet};

use sqlx::{FromRow, SqlitePool};

use super::career::coached;
use super::schedule::stint_for_season;
use super::{games, seasons};
use crate::error::AppResult;
use crate::models::player_profiles::{
    PassingStats, PlayerLines, PlayerMeasure, PlayerProfile, PlayerProfiles, ReceivingStats,
    RushingStats, quarterback_measures, receiver_measures, running_back_measures,
};

#[derive(FromRow)]
struct PassingRow {
    player_id: i64,
    games: Option<i64>,
    completions: Option<i64>,
    attempts: Option<i64>,
    yards: Option<i64>,
    tds: Option<i64>,
    interceptions: Option<i64>,
}

impl From<&PassingRow> for PassingStats {
    fn from(r: &PassingRow) -> Self {
        Self {
            games: r.games,
            completions: r.completions,
            attempts: r.attempts,
            yards: r.yards,
            tds: r.tds,
            interceptions: r.interceptions,
        }
    }
}

#[derive(FromRow)]
struct RushingRow {
    player_id: i64,
    games: Option<i64>,
    carries: Option<i64>,
    yards: Option<i64>,
    yards_after_contact: Option<i64>,
    broken_tackles: Option<i64>,
    runs_20_plus: Option<i64>,
    fumbles: Option<i64>,
}

impl From<&RushingRow> for RushingStats {
    fn from(r: &RushingRow) -> Self {
        Self {
            games: r.games,
            carries: r.carries,
            yards: r.yards,
            yards_after_contact: r.yards_after_contact,
            broken_tackles: r.broken_tackles,
            runs_20_plus: r.runs_20_plus,
            fumbles: r.fumbles,
        }
    }
}

#[derive(FromRow)]
struct ReceivingRow {
    player_id: i64,
    games: Option<i64>,
    receptions: Option<i64>,
    yards: Option<i64>,
    tds: Option<i64>,
    run_after_catch: Option<i64>,
    drops: Option<i64>,
}

impl From<&ReceivingRow> for ReceivingStats {
    fn from(r: &ReceivingRow) -> Self {
        Self {
            games: r.games,
            receptions: r.receptions,
            yards: r.yards,
            tds: r.tds,
            run_after_catch: r.run_after_catch,
            drops: r.drops,
        }
    }
}

/// Game lines carry their game, to keep only the games the coach coached.
#[derive(FromRow)]
struct GameRow<T> {
    game_id: i64,
    #[sqlx(flatten)]
    row: T,
}

#[derive(FromRow)]
struct Who {
    id: i64,
    first_name: Option<String>,
    last_name: String,
    /// The roster position that season, or the player's usual one.
    position: Option<String>,
}

/// Each player's season line and game lines, by player id.
fn group<R, L>(
    season: &[R],
    games: &[GameRow<R>],
    counted: &HashSet<i64>,
    id: fn(&R) -> i64,
) -> BTreeMap<i64, PlayerLines<L>>
where
    for<'a> L: From<&'a R>,
{
    fn entry<L>(players: &mut BTreeMap<i64, PlayerLines<L>>, id: i64) -> &mut PlayerLines<L> {
        players.entry(id).or_insert_with(|| PlayerLines {
            season: None,
            games: Vec::new(),
        })
    }
    let mut players = BTreeMap::new();
    for row in season {
        entry(&mut players, id(row)).season = Some(L::from(row));
    }
    for game in games.iter().filter(|g| counted.contains(&g.game_id)) {
        entry(&mut players, id(&game.row))
            .games
            .push(L::from(&game.row));
    }
    players
}

fn profiles<L>(
    players: BTreeMap<i64, PlayerLines<L>>,
    who: &HashMap<i64, Who>,
    measures: fn(&PlayerLines<L>) -> (i64, Vec<PlayerMeasure>),
) -> Vec<PlayerProfile> {
    let mut list: Vec<PlayerProfile> = players
        .iter()
        .filter_map(|(player_id, lines)| {
            let (volume, measures) = measures(lines);
            let who = who.get(player_id)?;
            (volume > 0).then(|| PlayerProfile {
                player_id: *player_id,
                first_name: who.first_name.clone(),
                last_name: who.last_name.clone(),
                position: who.position.clone(),
                volume,
                measures,
            })
        })
        .collect();
    // Most volume first; ties by name, so the order is stable.
    list.sort_by(|a, b| {
        b.volume
            .cmp(&a.volume)
            .then_with(|| a.last_name.cmp(&b.last_name))
    });
    list
}

/// The coach's team's quarterback, running back, and receiver profiles for a
/// season. A player is listed in a category once they have pass attempts,
/// carries, or catches recorded there. Game lines count only from games the
/// coach coached; season totals count when saved.
pub async fn get(pool: &SqlitePool, season_id: i64) -> AppResult<PlayerProfiles> {
    let season = seasons::get(pool, season_id).await?;
    let stint = stint_for_season(pool, season_id).await?;
    let Some((team, stint)) = stint else {
        return Ok(PlayerProfiles {
            season_id,
            year: season.year,
            team: None,
            quarterbacks: Vec::new(),
            running_backs: Vec::new(),
            receivers: Vec::new(),
        });
    };
    let counted: HashSet<i64> = games::list_for_season(pool, season_id)
        .await?
        .iter()
        .filter(|g| coached(&stint, season.year, g))
        .map(|g| g.id)
        .collect();
    let team_season_id = seasons::get_team_season(pool, team.id, season_id)
        .await?
        .map(|ts| ts.id);

    let passing_games: Vec<GameRow<PassingRow>> = sqlx::query_as(
        "SELECT l.game_id, l.player_id, NULL AS games, l.completions, l.attempts, l.yards, l.tds, \
         l.interceptions FROM player_game_passing l JOIN game g ON g.id = l.game_id \
         WHERE g.season_id = ? AND l.team_id = ?",
    )
    .bind(season_id)
    .bind(team.id)
    .fetch_all(pool)
    .await?;
    let rushing_games: Vec<GameRow<RushingRow>> = sqlx::query_as(
        "SELECT l.game_id, l.player_id, NULL AS games, l.carries, l.yards, l.yards_after_contact, \
         l.broken_tackles, l.runs_20_plus, l.fumbles FROM player_game_rushing l \
         JOIN game g ON g.id = l.game_id WHERE g.season_id = ? AND l.team_id = ?",
    )
    .bind(season_id)
    .bind(team.id)
    .fetch_all(pool)
    .await?;
    let receiving_games: Vec<GameRow<ReceivingRow>> = sqlx::query_as(
        "SELECT l.game_id, l.player_id, NULL AS games, l.receptions, l.yards, l.tds, \
         l.run_after_catch, l.drops FROM player_game_receiving l \
         JOIN game g ON g.id = l.game_id WHERE g.season_id = ? AND l.team_id = ?",
    )
    .bind(season_id)
    .bind(team.id)
    .fetch_all(pool)
    .await?;

    let (mut passing, mut rushing, mut receiving) = (Vec::new(), Vec::new(), Vec::new());
    if let Some(ts) = team_season_id {
        passing = sqlx::query_as(
            "SELECT player_id, games, completions, attempts, yards, tds, interceptions \
             FROM player_season_passing WHERE team_season_id = ?",
        )
        .bind(ts)
        .fetch_all(pool)
        .await?;
        rushing = sqlx::query_as(
            "SELECT player_id, games, carries, yards, yards_after_contact, broken_tackles, \
             runs_20_plus, NULL AS fumbles FROM player_season_rushing WHERE team_season_id = ?",
        )
        .bind(ts)
        .fetch_all(pool)
        .await?;
        receiving = sqlx::query_as(
            "SELECT player_id, games, receptions, yards, tds, run_after_catch, drops \
             FROM player_season_receiving WHERE team_season_id = ?",
        )
        .bind(ts)
        .fetch_all(pool)
        .await?;
    }

    let who: HashMap<i64, Who> = sqlx::query_as::<_, Who>(
        "SELECT p.id, p.first_name, p.last_name, COALESCE(ps.position, p.position) AS position \
         FROM player p LEFT JOIN player_season ps ON ps.player_id = p.id AND ps.team_season_id = ? \
         WHERE p.dynasty_id = ?",
    )
    .bind(team_season_id)
    .bind(season.dynasty_id)
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|w| (w.id, w))
    .collect();

    Ok(PlayerProfiles {
        season_id,
        year: season.year,
        team: Some(team),
        quarterbacks: profiles(
            group(&passing, &passing_games, &counted, |r| r.player_id),
            &who,
            quarterback_measures,
        ),
        running_backs: profiles(
            group(&rushing, &rushing_games, &counted, |r| r.player_id),
            &who,
            running_back_measures,
        ),
        receivers: profiles(
            group(&receiving, &receiving_games, &counted, |r| r.player_id),
            &who,
            receiver_measures,
        ),
    })
}
