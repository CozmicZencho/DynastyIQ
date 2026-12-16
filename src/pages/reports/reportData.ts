/**
 * Pure helpers for the history reports: who led the team, what the scoreboard added up to, and the ranks.
 * Everything here is worked out from saved records for display; nothing is stored.
 */
import type { SeasonAllAmericans } from "@/types/awards";
import type { CoachingSeason } from "@/types/career";
import type { Poll, SeasonRankings } from "@/types/rankings";
import type { RosterEntry } from "@/types/roster";
import type { Schedule, ScheduleGame } from "@/types/schedule";
import type { SeasonCategory, SeasonPlayerLine, SeasonTotals, TeamSeasonStats } from "@/types/seasonStats";

const POLL_ORDER: Poll[] = ["cfp", "ap", "coaches"];

/** "CFP", "AP", "Coaches": short poll names for tables. */
export const POLL_SHORT: Record<Poll, string> = { ap: "AP", coaches: "Coaches", cfp: "CFP" };

/** The games the coach coached and that have a final score, in week order. */
export function playedGames(schedule: Schedule): ScheduleGame[] {
  return schedule.weeks.flatMap((w) =>
    w.game && w.game.coached && w.game.outcome && w.game.teamScore !== null && w.game.opponentScore !== null
      ? [w.game]
      : [],
  );
}

export interface Scoring {
  games: number;
  pointsFor: number;
  pointsAgainst: number;
  /** One decimal place. */
  perGameFor: string;
  perGameAgainst: string;
  /** Signed, e.g. "+12.4". */
  margin: string;
  /** The biggest win and the closest loss, when there is one. */
  biggestWin: ScheduleGame | null;
  closestLoss: ScheduleGame | null;
}

/** Points for and against in the games the coach coached; null with no game played. */
export function scoring(schedule: Schedule): Scoring | null {
  const games = playedGames(schedule);
  if (games.length === 0) return null;
  const pointsFor = games.reduce((sum, g) => sum + (g.teamScore ?? 0), 0);
  const pointsAgainst = games.reduce((sum, g) => sum + (g.opponentScore ?? 0), 0);
  const margin = (pointsFor - pointsAgainst) / games.length;
  const by = (g: ScheduleGame) => (g.teamScore ?? 0) - (g.opponentScore ?? 0);
  const wins = games.filter((g) => g.outcome === "win");
  const losses = games.filter((g) => g.outcome === "loss");
  return {
    games: games.length,
    pointsFor,
    pointsAgainst,
    perGameFor: (pointsFor / games.length).toFixed(1),
    perGameAgainst: (pointsAgainst / games.length).toFixed(1),
    margin: `${margin > 0 ? "+" : ""}${margin.toFixed(1)}`,
    biggestWin: wins.reduce<ScheduleGame | null>((best, g) => (best && by(best) >= by(g) ? best : g), null),
    closestLoss: losses.reduce<ScheduleGame | null>((best, g) => (best && by(best) >= by(g) ? best : g), null),
  };
}

/** The team's best rank at kickoff during the season and the week it came, from the schedule's game ranks. */
export function peakRank(schedule: Schedule): { rank: number; label: string } | null {
  let best: { rank: number; label: string } | null = null;
  for (const week of schedule.weeks) {
    const rank = week.game?.teamRank;
    if (rank && (!best || rank < best.rank)) best = { rank, label: week.label };
  }
  return best;
}

export interface PollRanks {
  poll: Poll;
  /** Undefined: not recorded; null: unranked. */
  preseason: number | null | undefined;
  final: number | null | undefined;
}

/** Preseason and final ranks per poll the dynasty keeps, CFP first. Polls with nothing recorded are left out. */
export function pollRanks(rankings: SeasonRankings): PollRanks[] {
  const rows = POLL_ORDER.map((poll) => {
    const find = (moment: "preseason" | "final") =>
      rankings.teamRanks.find((r) => r.poll === poll && r.moment === moment);
    return { poll, preseason: find("preseason")?.rank, final: find("final")?.rank };
  });
  return rows.filter((r) => r.preseason !== undefined || r.final !== undefined);
}

/** "#4", "Unranked", or "—" when not recorded. */
export function rankText(rank: number | null | undefined): string {
  if (rank === undefined) return "—";
  return rank === null ? "Unranked" : `#${rank}`;
}

/** "#7 (CFP)", "Unranked (AP)", or null when no final rank is recorded. */
export function finalRankText(season: CoachingSeason | null | undefined): string | null {
  const rank = season?.finalRank;
  if (!rank) return null;
  return `${rankText(rank.rank)} (${POLL_SHORT[rank.poll]})`;
}

/** A stat in a leader line: its label and value as shown. */
export interface LeaderStat {
  label: string;
  value: string;
}

export interface Leader {
  playerId: number;
  name: string;
  position: string | null;
  stats: LeaderStat[];
}

export interface LeaderGroup {
  category: SeasonCategory;
  /** Where the numbers came from: the saved season totals, or the recorded game lines added up. */
  source: "season" | "games";
  leaders: Leader[];
}

type Values = SeasonPlayerLine["values"];

const num = (v: number | null | undefined) => v ?? 0;
const one = (top: number, bottom: number) => (bottom === 0 ? "—" : (top / bottom).toFixed(1));
const tackles = (v: Values) => num(v.solo) + num(v.assists);

/** How each category ranks its players and the stats a report shows for a leader. */
const CATEGORIES: { category: SeasonCategory; count: number; score: (v: Values) => number; stats: (v: Values) => LeaderStat[] }[] = [
  {
    category: "passing",
    count: 2,
    score: (v) => num(v.yards),
    stats: (v) => [
      { label: "CMP/ATT", value: `${num(v.completions)}/${num(v.attempts)}` },
      { label: "YDS", value: String(num(v.yards)) },
      { label: "TD", value: String(num(v.tds)) },
      { label: "INT", value: String(num(v.interceptions)) },
    ],
  },
  {
    category: "rushing",
    count: 3,
    score: (v) => num(v.yards),
    stats: (v) => [
      { label: "CAR", value: String(num(v.carries)) },
      { label: "YDS", value: String(num(v.yards)) },
      { label: "AVG", value: one(num(v.yards), num(v.carries)) },
      { label: "TD", value: String(num(v.tds)) },
    ],
  },
  {
    category: "receiving",
    count: 3,
    score: (v) => num(v.yards),
    stats: (v) => [
      { label: "REC", value: String(num(v.receptions)) },
      { label: "YDS", value: String(num(v.yards)) },
      { label: "AVG", value: one(num(v.yards), num(v.receptions)) },
      { label: "TD", value: String(num(v.tds)) },
    ],
  },
  {
    category: "defense",
    count: 3,
    score: tackles,
    stats: (v) => [
      { label: "TAK", value: String(tackles(v)) },
      { label: "TFL", value: String(num(v.tacklesForLoss)) },
      { label: "SACK", value: String(num(v.sacks)) },
      { label: "INT", value: String(num(v.interceptions)) },
    ],
  },
];

/** "Alex Lopez", or the last name alone. */
export function playerName(entry: Pick<RosterEntry, "firstName" | "lastName">): string {
  return entry.firstName ? `${entry.firstName} ${entry.lastName}` : entry.lastName;
}

/**
 * The season's leaders in each category: the saved season totals when there are any for that category, the
 * recorded game lines added up otherwise. Players with nothing in the category are left out; a category with
 * no one is left out.
 */
export function seasonLeaders(totals: SeasonTotals): LeaderGroup[] {
  const roster = new Map(totals.roster.map((r) => [r.playerId, r]));
  return CATEGORIES.flatMap(({ category, count, score, stats }) => {
    const saved = totals.players[category];
    const source = saved.length > 0 ? "season" : "games";
    const lines = source === "season" ? saved : totals.gameTotals[category];
    const leaders = lines
      .filter((line) => score(line.values) > 0)
      .sort((a, b) => score(b.values) - score(a.values))
      .slice(0, count)
      .map((line) => {
        const entry = roster.get(line.playerId);
        return {
          playerId: line.playerId,
          name: entry ? playerName(entry) : "Unknown player",
          position: entry?.position ?? null,
          stats: stats(line.values),
        };
      });
    return leaders.length > 0 ? [{ category, source, leaders } satisfies LeaderGroup] : [];
  });
}

/** True when any season total has been saved. */
export function hasTeamTotals(stats: TeamSeasonStats): boolean {
  return Object.values(stats).some((v) => v !== null);
}

/** Turnover margin from saved season totals: takeaways minus giveaways, or null if any part is missing. */
export function turnoverMargin(stats: TeamSeasonStats): number | null {
  const { interceptions, fumblesRecovered, interceptionsThrown, fumblesLost } = stats;
  if (interceptions === null || fumblesRecovered === null || interceptionsThrown === null || fumblesLost === null) {
    return null;
  }
  return interceptions + fumblesRecovered - (interceptionsThrown + fumblesLost);
}

/** Honors on a season's All-American lists, preseason lists left out: they come before a down is played. */
export function allAmericanHonors(season: SeasonAllAmericans): number {
  return season.lists
    .filter((list) => list.team !== "preseason_first" && list.team !== "preseason_second")
    .reduce((sum, list) => sum + list.rows.length, 0);
}
