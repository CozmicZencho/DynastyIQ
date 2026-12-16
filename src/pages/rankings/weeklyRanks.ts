import type { Poll, SeasonRankings } from "@/types/rankings";

/** A team's spot in one recorded weekly Top 25: a rank, unranked, or not known (a partial Top 25 without it). */
export type WeeklyRank = number | "unranked" | null;

export interface RankRow {
  week: number;
  /** Keyed by poll; a poll without a Top 25 that week has no key. */
  ranks: Partial<Record<Poll, WeeklyRank>>;
}

/** The team's rank in each recorded weekly Top 25, week by week. The final Top 25s are left out. */
export function ranksByWeek(rankings: SeasonRankings, teamId: number): RankRow[] {
  const rows = new Map<number, RankRow>();
  for (const release of rankings.releases) {
    if (release.week === null) continue;
    const row = rows.get(release.week) ?? { week: release.week, ranks: {} };
    const entry = release.entries.find((e) => e.teamId === teamId);
    row.ranks[release.poll] = entry ? entry.rank : release.entries.length === 25 ? "unranked" : null;
    rows.set(release.week, row);
  }
  return [...rows.values()].sort((a, b) => a.week - b.week);
}

/** The polls that have at least one weekly Top 25, in the dynasty's order. */
export function pollsWithWeeks(rankings: SeasonRankings, rows: RankRow[]): Poll[] {
  return rankings.polls.map((p) => p.poll).filter((poll) => rows.some((r) => poll in r.ranks));
}

export function rankText(rank: WeeklyRank | undefined): string {
  if (rank === undefined) return "";
  if (rank === null) return "—";
  return rank === "unranked" ? "NR" : String(rank);
}
