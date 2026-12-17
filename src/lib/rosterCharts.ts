/**
 * The Analytics page's Roster tab: overall ratings, development traits, how the roster changed from last season,
 * stat leaders, career totals season by season, and how consistent the scoring was. Pure, so it is tested alone.
 */
import type { DevTrait, RosterEntry } from "@/types/roster";
import type { Schedule } from "@/types/schedule";
import type { SeasonCategory, SeasonTotals } from "@/types/seasonStats";

/** "Alex Lopez", or the last name alone. */
export function nameOf(entry: Pick<RosterEntry, "firstName" | "lastName"> | undefined): string {
  if (!entry) return "Unknown player";
  return entry.firstName ? `${entry.firstName} ${entry.lastName}` : entry.lastName;
}

export interface OverallBin {
  /** "70–74". */
  label: string;
  low: number;
  count: number;
}

/** Players by overall in bins of five, from the lowest bin with a player to the highest. */
export function overallBins(players: RosterEntry[]): OverallBin[] {
  const overalls = players.map((p) => p.overall).filter((o): o is number => o !== null);
  if (overalls.length === 0) return [];
  const first = Math.floor(Math.min(...overalls) / 5) * 5;
  const last = Math.floor(Math.max(...overalls) / 5) * 5;
  const bins: OverallBin[] = [];
  for (let low = first; low <= last; low += 5) {
    bins.push({ label: `${low}–${low + 4}`, low, count: overalls.filter((o) => o >= low && o < low + 5).length });
  }
  return bins;
}

export const DEV_TRAITS: DevTrait[] = ["elite", "star", "impact", "normal"];
export const DEV_LABELS: Record<DevTrait, string> = { elite: "Elite", star: "Star", impact: "Impact", normal: "Normal" };

export interface DevSlice {
  trait: DevTrait;
  label: string;
  count: number;
  share: number;
}

/** Players by development trait, best first; traits nobody has are left out. Players with no trait aren't counted. */
export function devTraits(players: RosterEntry[]): DevSlice[] {
  const known = players.filter((p) => p.devTrait !== null);
  return DEV_TRAITS.map((trait) => {
    const count = known.filter((p) => p.devTrait === trait).length;
    return { trait, label: DEV_LABELS[trait], count, share: known.length ? count / known.length : 0 };
  }).filter((s) => s.count > 0);
}

export interface WaterfallStep {
  label: string;
  /** Positive for players added, negative for players gone; the first and last steps are totals. */
  change: number;
  kind: "total" | "up" | "down";
  /** Where the bar starts and ends. */
  from: number;
  to: number;
}

/**
 * Last season's roster to this season's: seniors who left, other players who left, freshmen added, and other players
 * added (transfers, or older players entered for the first time).
 */
export function rosterWaterfall(last: RosterEntry[], now: RosterEntry[]): WaterfallStep[] {
  const before = new Set(last.map((p) => p.playerId));
  const after = new Set(now.map((p) => p.playerId));
  const gone = last.filter((p) => !after.has(p.playerId));
  const added = now.filter((p) => !before.has(p.playerId));
  const seniors = gone.filter((p) => p.classYear === "SR").length;
  const freshmen = added.filter((p) => p.classYear === "FR").length;
  const parts: [string, number][] = [
    ["Seniors out", -seniors],
    ["Others out", -(gone.length - seniors)],
    ["Freshmen in", freshmen],
    ["Others in", added.length - freshmen],
  ];
  const steps: WaterfallStep[] = [{ label: "Last year", change: last.length, kind: "total", from: 0, to: last.length }];
  let level = last.length;
  for (const [label, change] of parts) {
    steps.push({ label, change, kind: change < 0 ? "down" : "up", from: level, to: level + change });
    level += change;
  }
  steps.push({ label: "This year", change: now.length, kind: "total", from: 0, to: now.length });
  return steps;
}

export interface OverallChange {
  playerId: number;
  name: string;
  position: string | null;
  before: number;
  after: number;
}

/** Players on both rosters with an overall both seasons, biggest gain first. */
export function overallChanges(last: RosterEntry[], now: RosterEntry[]): OverallChange[] {
  const before = new Map(last.map((p) => [p.playerId, p]));
  return now
    .flatMap((p) => {
      const was = before.get(p.playerId);
      if (!was || was.overall === null || p.overall === null) return [];
      return [{ playerId: p.playerId, name: nameOf(p), position: p.position, before: was.overall, after: p.overall }];
    })
    .sort((a, b) => b.after - b.before - (a.after - a.before) || b.after - a.after || a.name.localeCompare(b.name));
}

export interface LeaderStat {
  key: string;
  label: string;
  category: SeasonCategory;
  /** The value from a line's values. */
  value: (v: Record<string, number | null>) => number | null;
}

export const LEADER_STATS: LeaderStat[] = [
  { key: "passYards", label: "Passing yards", category: "passing", value: (v) => v.yards ?? null },
  { key: "passTds", label: "Passing touchdowns", category: "passing", value: (v) => v.tds ?? null },
  { key: "rushYards", label: "Rushing yards", category: "rushing", value: (v) => v.yards ?? null },
  { key: "rushTds", label: "Rushing touchdowns", category: "rushing", value: (v) => v.tds ?? null },
  { key: "receptions", label: "Receptions", category: "receiving", value: (v) => v.receptions ?? null },
  { key: "recYards", label: "Receiving yards", category: "receiving", value: (v) => v.yards ?? null },
  { key: "recTds", label: "Receiving touchdowns", category: "receiving", value: (v) => v.tds ?? null },
  {
    key: "tackles",
    label: "Tackles",
    category: "defense",
    value: (v) => (v.solo == null && v.assists == null ? null : (v.solo ?? 0) + (v.assists ?? 0)),
  },
  { key: "sacks", label: "Sacks", category: "defense", value: (v) => v.sacks ?? null },
  { key: "interceptions", label: "Interceptions", category: "defense", value: (v) => v.interceptions ?? null },
];

export interface Leader {
  playerId: number;
  name: string;
  value: number;
}

/** A category's lines: saved season totals when there are any, the recorded games added up otherwise. */
function linesOf(totals: SeasonTotals, category: SeasonCategory) {
  return totals.players[category].length > 0 ? totals.players[category] : totals.gameTotals[category];
}

/** The top players in a stat, most first; players without it, or with none, are left out. */
export function leaders(totals: SeasonTotals, stat: LeaderStat, limit = 8): Leader[] {
  const roster = new Map(totals.roster.map((r) => [r.playerId, r]));
  return linesOf(totals, stat.category)
    .flatMap((line) => {
      const value = stat.value(line.values);
      return value === null || value <= 0 ? [] : [{ playerId: line.playerId, name: nameOf(roster.get(line.playerId)), value }];
    })
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export interface CareerSeries {
  playerId: number;
  name: string;
  /** Year → the career total so far, from the player's first season with the stat. */
  totals: Map<number, number>;
  career: number;
}

/** The players with the most of a stat over the dynasty, with their running career total by season. */
export function careerTotals(
  seasons: { year: number; totals: SeasonTotals }[],
  stat: LeaderStat,
  limit = 5,
): CareerSeries[] {
  const found = new Map<number, CareerSeries>();
  for (const { year, totals } of [...seasons].sort((a, b) => a.year - b.year)) {
    const roster = new Map(totals.roster.map((r) => [r.playerId, r]));
    for (const line of linesOf(totals, stat.category)) {
      const value = stat.value(line.values);
      if (value === null) continue;
      const series = found.get(line.playerId) ?? {
        playerId: line.playerId,
        name: nameOf(roster.get(line.playerId)),
        totals: new Map(),
        career: 0,
      };
      series.career += value;
      series.totals.set(year, series.career);
      found.set(line.playerId, series);
    }
  }
  return [...found.values()]
    .filter((s) => s.career > 0)
    .sort((a, b) => b.career - a.career || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export interface BoxStats {
  year: number;
  games: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
}

function quantile(sorted: number[], q: number): number {
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  const high = Math.ceil(at);
  return sorted[low] + (sorted[high] - sorted[low]) * (at - low);
}

/** The spread of a season's coached game scores: points scored or allowed. Seasons with no finished game are left out. */
export function scoreSpread(schedules: Schedule[], side: "scored" | "allowed"): BoxStats[] {
  return schedules.flatMap((schedule) => {
    const scores = schedule.weeks
      .flatMap((w) => (w.game && w.game.coached ? [w.game] : []))
      .map((g) => (side === "scored" ? g.teamScore : g.opponentScore))
      .filter((s): s is number => s !== null)
      .sort((a, b) => a - b);
    if (scores.length === 0) return [];
    return [
      {
        year: schedule.season.year,
        games: scores.length,
        min: scores[0],
        q1: quantile(scores, 0.25),
        median: quantile(scores, 0.5),
        q3: quantile(scores, 0.75),
        max: scores[scores.length - 1],
      },
    ];
  });
}
