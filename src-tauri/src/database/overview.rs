//! The dynasty overview: the coach's career, broken down into jobs, seasons, and games.

use sqlx::SqlitePool;

use super::{career, polls, schedule, seasons};
use crate::error::AppResult;
use crate::models::{DynastyOverview, OverviewJob, OverviewSeason};

/// Every season of the dynasty, grouped by the job the coach held in it.
/// Seasons without a job form their own groups. `None` if the dynasty has no coach.
pub async fn get(pool: &SqlitePool, dynasty_id: i64) -> AppResult<Option<DynastyOverview>> {
    let Some(career) = career::get(pool, dynasty_id).await? else {
        return Ok(None);
    };
    let mut jobs: Vec<OverviewJob> = Vec::new();
    for season in seasons::list_for_dynasty(pool, dynasty_id).await? {
        let stint = schedule::stint_for_season(pool, season.id).await?;
        let schedule = schedule::get(pool, season.id).await?;
        let ranks = match &schedule.team {
            Some(team) => match seasons::get_team_season(pool, team.id, season.id).await? {
                Some(ts) => polls::team_ranks(pool, ts.id).await?,
                None => Vec::new(),
            },
            None => Vec::new(),
        };
        let entry = OverviewSeason { schedule, ranks };

        let stint_id = stint.map(|(_, s)| s.id);
        match jobs.last_mut() {
            Some(last) if last.job.as_ref().map(|j| j.stint.id) == stint_id => {
                last.seasons.push(entry)
            }
            _ => jobs.push(OverviewJob {
                job: stint_id.and_then(|id| career.jobs.iter().find(|j| j.stint.id == id).cloned()),
                seasons: vec![entry],
            }),
        }
    }
    Ok(Some(DynastyOverview {
        coach: career.coach,
        record: career.record,
        jobs,
    }))
}
