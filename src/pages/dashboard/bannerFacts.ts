import { locationPrefix, opponentName } from "@/pages/schedule/gameParts";
import type { DynastyOverview, OverviewSeason } from "@/types/career";
import type { ScheduleGame } from "@/types/schedule";

/** What the Dashboard's school banner shows about the current season, from the dynasty overview. */
export interface SeasonFacts {
  year: number;
  /** "5–2". */
  record: string;
  /** The team's latest rank: at kickoff of the next or the last game, else in the preseason poll. Null if unranked. */
  rank: number | null;
  /** "vs #8 Oregon" or "@ BYU", the next game not played yet; null when the season is over. */
  next: string | null;
}

/** The current job's latest season, or null without a current job or a season. */
export function currentSeason(overview: DynastyOverview): OverviewSeason | null {
  const last = overview.jobs[overview.jobs.length - 1];
  if (!last?.job || last.job.stint.endReason) return null;
  return last.seasons[last.seasons.length - 1] ?? null;
}

export function seasonFacts(overview: DynastyOverview | null): SeasonFacts | null {
  const season = overview && currentSeason(overview);
  if (!season) return null;
  const { schedule } = season;
  const games = schedule.weeks.map((w) => w.game).filter((g): g is ScheduleGame => g !== null);
  const next = games.find((g) => g.outcome === null && g.coached) ?? null;
  const played = games.filter((g) => g.outcome !== null);
  const lastRanked = [...played].reverse().find((g) => g.teamRank !== null);
  const preseason = season.ranks.find((r) => r.moment === "preseason" && r.rank !== null);
  return {
    year: schedule.season.year,
    record: `${schedule.wins}–${schedule.losses}`,
    rank: next?.teamRank ?? lastRanked?.teamRank ?? preseason?.rank ?? null,
    next: next ? `${locationPrefix(next)} ${opponentName(next)}` : null,
  };
}
