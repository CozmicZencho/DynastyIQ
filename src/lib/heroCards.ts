/**
 * What a player hero card shows (`pages/roster/PlayerHeroCard.tsx`): the season stat line for the player's position,
 * the All-American lists they made, and how their overall changed since last season. Pure, so it is tested alone.
 */
import { listLabel } from "@/lib/allAmericans";
import { POSITIONS } from "@/lib/positions";
import type { SeasonAllAmericans } from "@/types/awards";
import type { ClassYear, RosterEntry } from "@/types/roster";
import type { SeasonCategory, SeasonPlayerLines } from "@/types/seasonStats";

/** One number on a card: `value` is what it counts up to, shown with `decimals` places. */
export interface HeroStat {
  label: string;
  /** Read out in place of the short label. */
  title: string;
  value: number;
  decimals: number;
}

export interface HeroStatLine {
  category: SeasonCategory;
  stats: HeroStat[];
  /** "Season totals" or "3 games recorded": what the numbers rest on. */
  basis: string;
}

const OFFENSE: Record<string, SeasonCategory> = { QB: "passing", HB: "rushing", FB: "rushing", WR: "receiving", TE: "receiving" };
const DEFENSE = new Set(["LEDG", "REDG", "DT", "SAM", "MIKE", "WILL", "CB", "FS", "SS"]);
/** When the position doesn't say which line to show (linemen, kickers, no position): the first one with stats. */
const FALLBACK: SeasonCategory[] = ["passing", "rushing", "receiving", "defense"];

type Values = Record<string, number | null>;

function stat(label: string, title: string, value: number | null | undefined, decimals = 0): HeroStat | null {
  return value == null || !Number.isFinite(value) ? null : { label, title, value, decimals };
}

function ratio(top: number | null | undefined, bottom: number | null | undefined, scale = 1): number | null {
  if (top == null || bottom == null || bottom === 0) return null;
  return (top * scale) / bottom;
}

/** The three numbers a card shows for a category, calculated values worked out here, never stored. */
function statsFor(category: SeasonCategory, v: Values, position: string | null): HeroStat[] {
  const tackles = v.solo == null && v.assists == null ? null : (v.solo ?? 0) + (v.assists ?? 0);
  const picks: Record<SeasonCategory, (HeroStat | null)[]> = {
    passing: [
      stat("PASS YDS", "Passing yards", v.yards),
      stat("PASS TD", "Passing touchdowns", v.tds),
      stat("COMP %", "Completion percentage", ratio(v.completions, v.attempts, 100), 1),
    ],
    rushing: [
      stat("RUSH YDS", "Rushing yards", v.yards),
      stat("RUSH TD", "Rushing touchdowns", v.tds),
      stat("YDS/CAR", "Yards per carry", ratio(v.yards, v.carries), 1),
    ],
    receiving: [
      stat("REC", "Receptions", v.receptions),
      stat("REC YDS", "Receiving yards", v.yards),
      stat("REC TD", "Receiving touchdowns", v.tds),
    ],
    defense: [
      stat("TACKLES", "Total tackles", tackles),
      // Defensive backs are judged on interceptions; the front seven on plays in the backfield.
      ...(position === "CB" || position === "FS" || position === "SS"
        ? [stat("INT", "Interceptions", v.interceptions), stat("TFL", "Tackles for loss", v.tacklesForLoss)]
        : [stat("TFL", "Tackles for loss", v.tacklesForLoss), stat("SACKS", "Sacks", v.sacks, 1)]),
    ],
  };
  return picks[category].filter((s): s is HeroStat => s !== null);
}

function lineOf(lines: SeasonPlayerLines, category: SeasonCategory, playerId: number): Values | null {
  return lines[category].find((line) => line.playerId === playerId)?.values ?? null;
}

/**
 * The player's season stat line: the category of their position (passing for a quarterback, defense for a
 * linebacker), from the saved season totals, or what their recorded game lines add up to when no totals are saved.
 * Null when nothing is recorded for them.
 */
export function heroStatLine(
  entry: Pick<RosterEntry, "playerId" | "position">,
  totals: SeasonPlayerLines,
  gameTotals: SeasonPlayerLines,
): HeroStatLine | null {
  const position = entry.position;
  const preferred = position && (OFFENSE[position] ?? (DEFENSE.has(position) ? "defense" : null));
  const order = preferred ? [preferred] : FALLBACK;
  for (const category of order) {
    const saved = lineOf(totals, category, entry.playerId);
    const summed = saved ? null : lineOf(gameTotals, category, entry.playerId);
    const values = saved ?? summed;
    if (!values) continue;
    const stats = statsFor(category, values, position);
    if (stats.length === 0) continue;
    const games = values.games ?? 0;
    const basis = saved ? "Season totals" : games === 1 ? "1 game recorded" : `${games} games recorded`;
    return { category, stats, basis };
  }
  return null;
}

/** Lower case, letters, digits and single spaces only: "D'Andre  Smith Jr." → "dandre smith jr". */
function normalize(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.'’`-]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Whether a name as the All-Americans screen shows it ("Alex Lopez") can be this roster player, and how surely. */
function nameMatch(shown: string, entry: Pick<RosterEntry, "firstName" | "lastName">): "exact" | "initial" | null {
  const full = normalize(shown);
  const last = normalize(entry.lastName);
  if (!last || !(full === last || full.endsWith(` ${last}`))) return null;
  const first = full.slice(0, full.length - last.length).trim();
  const known = normalize(entry.firstName ?? "");
  if (known.length > 1) return first === known ? "exact" : null;
  // Only an initial (or nothing) on the roster: the screen's first name must start with it.
  if (!known) return "initial";
  return first.startsWith(known) ? "initial" : null;
}

/**
 * The All-American lists each roster player made, by player id: "National 1st Team All-American". The lists keep
 * names, not players, so a name is matched to the roster: a full name first, then a last name and first initial.
 * A name that fits more than one player is given to nobody, never guessed.
 */
export function playerAwards(
  players: Pick<RosterEntry, "playerId" | "firstName" | "lastName">[],
  awards: SeasonAllAmericans | null,
): Map<number, string[]> {
  const found = new Map<number, string[]>();
  for (const list of awards?.lists ?? []) {
    for (const row of list.rows) {
      const matches = players.map((p) => ({ p, how: nameMatch(row.name, p) })).filter((m) => m.how !== null);
      const exact = matches.filter((m) => m.how === "exact");
      const pick = exact.length === 1 ? exact[0] : exact.length === 0 && matches.length === 1 ? matches[0] : null;
      if (!pick) continue;
      const label = `${listLabel(list.scope, list.team)} All-American`;
      const mine = found.get(pick.p.playerId) ?? [];
      if (!mine.includes(label)) mine.push(label);
      found.set(pick.p.playerId, mine);
    }
  }
  return found;
}

/** "+4 since 2026", "−2 since 2026", "Same as 2026"; null when either overall is unknown. */
export function overallChange(now: number | null, before: number | null | undefined, year: number): string | null {
  if (now == null || before == null) return null;
  const change = now - before;
  if (change === 0) return `Same as ${year}`;
  return `${change > 0 ? "+" : "−"}${Math.abs(change)} since ${year}`;
}

/** Cards in order: highest overall first, players without one last, then by name. */
export function byOverall(a: RosterEntry, b: RosterEntry): number {
  return (b.overall ?? -1) - (a.overall ?? -1) || byName(a, b);
}

/** By last name, then first name. */
function byName(a: RosterEntry, b: RosterEntry): number {
  return a.lastName.localeCompare(b.lastName) || (a.firstName ?? "").localeCompare(b.firstName ?? "");
}

/** Where a value sits in a fixed order; values not in it go last. */
function rank<T>(order: readonly T[], value: T | null): number {
  const at = value === null ? -1 : order.indexOf(value);
  return at === -1 ? order.length : at;
}

const CLASS_ORDER: readonly ClassYear[] = ["SR", "JR", "SO", "FR"];

/** The ways the Roster page's cards can be ordered. */
export const CARD_SORTS = [
  { value: "overall", label: "Overall" },
  { value: "position", label: "Position" },
  { value: "class", label: "Class" },
  { value: "name", label: "Name" },
] as const;

export type CardSort = (typeof CARD_SORTS)[number]["value"];

/**
 * Compares cards for a sort. Position follows the depth chart (QB first) and class goes senior to freshman; both then
 * put the best overall first. Players missing the sorted value go last.
 */
export function cardOrder(sort: CardSort): (a: RosterEntry, b: RosterEntry) => number {
  switch (sort) {
    case "position":
      return (a, b) => rank(POSITIONS, a.position) - rank(POSITIONS, b.position) || byOverall(a, b);
    case "class":
      return (a, b) => rank(CLASS_ORDER, a.classYear) - rank(CLASS_ORDER, b.classYear) || byOverall(a, b);
    case "name":
      return byName;
    default:
      return byOverall;
  }
}
