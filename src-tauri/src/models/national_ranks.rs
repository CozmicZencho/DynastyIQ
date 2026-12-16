//! National leaders: where the coach's players rank in the country, as the
//! game's national player leader tables show them.
//!
//! Only the coach's team's players are kept (Cozmic's choice for national
//! tables, 2026-12-15): other teams' players wait for v2.0. Only the rank is
//! stored; the value ranked is the player's season total, or what the recorded
//! games add up to, worked out where it is shown.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use super::Team;
use super::validate::in_range;
use crate::error::{AppError, AppResult};

/// The lowest rank kept: deep enough for any leader list the game shows.
pub const MAX_RANK: i64 = 999;

/// A statistic players are ranked by. Mirrors `NATIONAL_STATS` in
/// `src/lib/nationalStats.ts` and the `stat` check in migration 0011.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize, sqlx::Type)]
#[serde(rename_all = "snake_case")]
#[sqlx(rename_all = "snake_case")]
pub enum NationalStat {
    PassingYards,
    PassingTds,
    RushingYards,
    RushingTds,
    Receptions,
    ReceivingYards,
    ReceivingTds,
    Tackles,
    TacklesForLoss,
    Sacks,
    Interceptions,
}

impl NationalStat {
    /// In the order the page shows them.
    pub const ALL: [NationalStat; 11] = [
        Self::PassingYards,
        Self::PassingTds,
        Self::RushingYards,
        Self::RushingTds,
        Self::Receptions,
        Self::ReceivingYards,
        Self::ReceivingTds,
        Self::Tackles,
        Self::TacklesForLoss,
        Self::Sacks,
        Self::Interceptions,
    ];

    /// For messages, in lower case.
    pub fn label(self) -> &'static str {
        match self {
            Self::PassingYards => "passing yards",
            Self::PassingTds => "passing touchdowns",
            Self::RushingYards => "rushing yards",
            Self::RushingTds => "rushing touchdowns",
            Self::Receptions => "receptions",
            Self::ReceivingYards => "receiving yards",
            Self::ReceivingTds => "receiving touchdowns",
            Self::Tackles => "tackles",
            Self::TacklesForLoss => "tackles for loss",
            Self::Sacks => "sacks",
            Self::Interceptions => "interceptions",
        }
    }
}

/// One of the coach's players' national rank in one statistic.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct NationalRank {
    pub player_id: i64,
    pub stat: NationalStat,
    pub rank: i64,
}

/// A season's national ranks of the coach's players.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NationalRanks {
    pub season_id: i64,
    /// The coach's team that season; `None` when the coach had no job.
    pub team: Option<Team>,
    /// Ordered by statistic (as `NationalStat::ALL`), then rank.
    pub ranks: Vec<NationalRank>,
}

/// Checks a season's ranks before they replace the saved ones. Error fields
/// name the row, like `ranks.2.rank`.
pub fn validate(ranks: &[NationalRank]) -> AppResult<()> {
    let mut seen = HashSet::new();
    for (row, rank) in ranks.iter().enumerate() {
        in_range(
            &format!("ranks.{row}.rank"),
            "The national rank",
            rank.rank,
            1,
            MAX_RANK,
        )?;
        if !seen.insert((rank.player_id, rank.stat)) {
            return Err(AppError::validation(
                format!("ranks.{row}.stat"),
                format!(
                    "That player already has a national rank in {}.",
                    rank.stat.label()
                ),
            ));
        }
    }
    Ok(())
}

/// Sorts ranks the way the page lists them: by statistic, then rank.
pub fn sort(ranks: &mut [NationalRank]) {
    ranks.sort_by_key(|r| (NationalStat::ALL.iter().position(|s| *s == r.stat), r.rank));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn field(err: AppError) -> String {
        match err {
            AppError::Validation { field, .. } => field,
            other => panic!("not a validation error: {other}"),
        }
    }

    fn rank(player_id: i64, stat: NationalStat, rank: i64) -> NationalRank {
        NationalRank {
            player_id,
            stat,
            rank,
        }
    }

    #[test]
    fn ranks_must_be_in_range_and_once_per_player_and_stat() {
        assert!(
            validate(&[
                rank(1, NationalStat::Sacks, 1),
                rank(2, NationalStat::Sacks, 1)
            ])
            .is_ok()
        );
        let err = validate(&[rank(1, NationalStat::Sacks, 0)]).unwrap_err();
        assert_eq!(field(err), "ranks.0.rank");
        let err = validate(&[rank(1, NationalStat::Sacks, 1000)]).unwrap_err();
        assert_eq!(
            err.to_string(),
            "The national rank must be between 1 and 999."
        );
        let err = validate(&[
            rank(1, NationalStat::Sacks, 3),
            rank(1, NationalStat::Sacks, 4),
        ])
        .unwrap_err();
        assert_eq!(
            err.to_string(),
            "That player already has a national rank in sacks."
        );
        assert_eq!(field(err), "ranks.1.stat");
    }

    #[test]
    fn ranks_sort_by_stat_then_rank() {
        let mut ranks = vec![
            rank(1, NationalStat::Sacks, 2),
            rank(2, NationalStat::PassingYards, 9),
            rank(3, NationalStat::Sacks, 1),
        ];
        sort(&mut ranks);
        assert_eq!(
            ranks.iter().map(|r| r.player_id).collect::<Vec<_>>(),
            [2, 3, 1]
        );
    }

    #[test]
    fn stats_serialize_like_the_database_and_frontend() {
        assert_eq!(
            serde_json::to_value(NationalStat::TacklesForLoss).unwrap(),
            "tackles_for_loss"
        );
    }
}
