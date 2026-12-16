import { pollLabel } from "@/lib/format";
import { recordText, winPercentage } from "@/pages/career/CareerDashboard";
import type { DynastyOverview, Record } from "@/types/career";
import type { ScheduleGame } from "@/types/schedule";

/** A Dashboard stat tile. Its number counts up from `from` to `target` when the page opens. */
export interface StatTile {
  label: string;
  /** The number counted up to; null when there is nothing to count (the tile shows `text`). */
  target: number | null;
  /** Where the count starts: 0, or 25 for a rank, which counts down to No. 1. */
  from: number;
  /** The number as shown, e.g. ".714" or "No. 9". */
  format: (n: number) => string;
  /** The final value in words, the same as `format(target)`; also what screen readers hear. */
  text: string;
  note: string;
  /** How full the tile's bottom bar is, 0 to 1. */
  bar: number;
}

function fraction(record: Record): number {
  const games = record.wins + record.losses;
  return games === 0 ? 0 : record.wins / games;
}

function pct(n: number): string {
  const text = n.toFixed(3);
  return text.startsWith("0") ? text.slice(1) : text;
}

const count = (n: number) => String(Math.round(n));

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** Games the coach coached and played, at every job. */
function coachedGames(overview: DynastyOverview): ScheduleGame[] {
  return overview.jobs
    .filter((j) => j.job !== null)
    .flatMap((j) => j.seasons.flatMap((s) => s.schedule.weeks))
    .flatMap((w) => (w.game && w.game.coached && w.game.outcome !== null ? [w.game] : []));
}

function tally(games: ScheduleGame[]): Record {
  return {
    wins: games.filter((g) => g.outcome === "win").length,
    losses: games.filter((g) => g.outcome === "loss").length,
  };
}

/** The four tiles under the Dashboard's banner: win rate, best final rank, wins over ranked teams, postseason wins. */
export function statTiles(overview: DynastyOverview): StatTile[] {
  const seasons = overview.jobs.filter((j) => j.job !== null).flatMap((j) => j.seasons);
  const games = coachedGames(overview);
  const { record } = overview;
  const rate = fraction(record);

  // The best final rank: the first poll with a final rank in each season, as the job banners count it.
  let best: { rank: number; year: number; poll: "ap" | "coaches" | "cfp" } | null = null;
  let unranked = false;
  for (const season of seasons) {
    const final = season.ranks.find((r) => r.moment === "final");
    if (!final) continue;
    if (final.rank === null) unranked = true;
    else if (!best || final.rank < best.rank)
      best = { rank: final.rank, year: season.schedule.season.year, poll: final.poll };
  }
  const rank = (n: number) => `No. ${Math.round(n)}`;

  const ranksRecorded = games.some((g) => g.teamRank !== null || g.opponentRank !== null);
  const vsRanked = tally(games.filter((g) => g.opponentRank !== null));
  const rankedGames = vsRanked.wins + vsRanked.losses;

  const postseason = tally(games.filter((g) => g.phase === "bowl" || g.phase === "playoff"));
  const postseasonGames = postseason.wins + postseason.losses;

  return [
    {
      label: "Win rate",
      target: record.wins + record.losses > 0 ? rate : null,
      from: 0,
      format: pct,
      text: winPercentage(record),
      note: `${recordText(record)} over ${plural(seasons.length, "season")}`,
      bar: rate,
    },
    {
      label: "Best final rank",
      target: best?.rank ?? null,
      from: Math.max(25, best?.rank ?? 25),
      format: rank,
      text: best ? rank(best.rank) : unranked ? "Unranked" : "—",
      note: best
        ? `${best.year} ${pollLabel(best.poll)}`
        : unranked
          ? "No Top 25 finish yet"
          : "No final poll entered yet",
      bar: best ? (26 - best.rank) / 25 : 0,
    },
    {
      label: "Wins over ranked teams",
      target: ranksRecorded ? vsRanked.wins : null,
      from: 0,
      format: count,
      text: ranksRecorded ? String(vsRanked.wins) : "—",
      note: !ranksRecorded
        ? "No ranks entered yet"
        : rankedGames > 0
          ? `${recordText(vsRanked)} against the Top 25`
          : "No games against the Top 25 yet",
      bar: fraction(vsRanked),
    },
    {
      label: "Bowl and playoff wins",
      target: postseasonGames > 0 ? postseason.wins : null,
      from: 0,
      format: count,
      text: postseasonGames > 0 ? String(postseason.wins) : "—",
      note: postseasonGames > 0 ? `${recordText(postseason)} in the postseason` : "No bowl games yet",
      bar: fraction(postseason),
    },
  ];
}
