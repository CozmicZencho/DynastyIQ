/**
 * Box score rows in the order the game's box score screen shows them, each
 * typed the way the screen shows it ("27-101-1", "4-12 (33%)", "11:42").
 * Mirrors `python/parsers/values.py`, so typed and recognized values agree.
 */
import type { StatKey, TeamGameStats } from "@/types/games";

export type StatValues = Partial<Record<StatKey, number | null>>;

export interface StatRow {
  label: string;
  /** The shape of a combined value, for the placeholder; empty for a single number. */
  example: string;
  keys: StatKey[];
  /** Text to values; throws an Error with a plain-English message. */
  parse: (text: string) => number[];
  format: (values: number[]) => string;
}

/** A value the game calculates from others; shown, never typed. */
export interface CalculatedRow {
  label: string;
  calculated: (stats: StatValues) => string | null;
}

const INT = String.raw`-?\d+`;
const NUM = String.raw`-?\d+(?:\.\d+)?`;

/** Spaces are ignored, and "|" (the stats screen shown right after a game: "24 | 106 | 1") reads as "-". */
function clean(text: string): string {
  return text.replace(/\s+/g, "").replace(/\|/g, "-");
}

function match(pattern: string, text: string, what: string): RegExpMatchArray {
  const m = clean(text).match(new RegExp(`^${pattern}$`));
  if (!m) throw new Error(`Enter ${what}.`);
  return m;
}

const whole = (label: string, key: StatKey): StatRow => ({
  label,
  example: "",
  keys: [key],
  parse: (text) => [Number(match(INT, text, "a whole number")[0])],
  format: ([n]) => String(n),
});

const conversions = (label: string, made: StatKey, attempts: StatKey): StatRow => ({
  label,
  example: "made-att",
  keys: [made, attempts],
  parse: (text) => {
    const m = match(String.raw`(\d+)-(\d+)(?:\((\d+)%\))?`, text, "conversions like 4-12 (33%)");
    const [made, attempts] = [Number(m[1]), Number(m[2])];
    if (made > attempts) throw new Error("There are more conversions than attempts.");
    if (m[3] !== undefined) {
      const expected = attempts ? Math.round((100 * made) / attempts) : 0;
      if (Math.abs(Number(m[3]) - expected) > 1) {
        throw new Error(`The percentage doesn't match ${made}-${attempts}; it should be ${expected}%.`);
      }
    }
    return [made, attempts];
  },
  format: ([made, attempts]) => `${made}-${attempts}`,
});

function ratio(top: number | null | undefined, bottom: number | null | undefined): string | null {
  if (top == null || bottom == null || bottom === 0) return null;
  return (top / bottom).toFixed(1);
}

export const BOX_SCORE_ROWS: (StatRow | CalculatedRow)[] = [
  whole("First Downs", "firstDowns"),
  whole("Total Offense", "totalOffense"),
  whole("Total Plays", "totalPlays"),
  {
    label: "Yards Per Play",
    calculated: (s) => ratio(s.totalOffense, s.totalPlays),
  },
  {
    label: "Rushes - Yards - TDs",
    example: "att-yds-td",
    keys: ["rushAttempts", "rushYards", "rushTds"],
    parse: (text) => {
      const m = match(String.raw`(\d+)-(${INT})-(\d+)`, text, "three numbers like 27-101-1");
      return [Number(m[1]), Number(m[2]), Number(m[3])];
    },
    format: (v) => v.join("-"),
  },
  {
    label: "Yards Per Rush",
    calculated: (s) => ratio(s.rushYards, s.rushAttempts),
  },
  {
    label: "Comp - Att - TDs",
    example: "comp-att-td",
    keys: ["completions", "passAttempts", "passTds"],
    parse: (text) => {
      const m = match(String.raw`(\d+)-(\d+)-(\d+)`, text, "three numbers like 18-27-2");
      if (Number(m[1]) > Number(m[2])) throw new Error("There are more completions than attempts.");
      return [Number(m[1]), Number(m[2]), Number(m[3])];
    },
    format: (v) => v.join("-"),
  },
  {
    label: "Yards Per Pass",
    calculated: (s) => ratio(s.passingYards, s.passAttempts),
  },
  whole("Passing Yards", "passingYards"),
  conversions("3rd Down Conv.", "thirdDownConversions", "thirdDownAttempts"),
  conversions("4th Down Conv.", "fourthDownConversions", "fourthDownAttempts"),
  conversions("2-Point Conv.", "twoPointConversions", "twoPointAttempts"),
  {
    label: "Red Zone TD-FG-%",
    example: "td-fg-%",
    keys: ["redZoneTds", "redZoneFgs", "redZonePct"],
    parse: (text) => {
      const m = match(String.raw`(\d+)-(\d+)-(\d+)%?`, text, "red zone like 5-0-71%");
      const pct = Number(m[3]);
      if (pct > 100) throw new Error("The red zone percentage can't be more than 100.");
      return [Number(m[1]), Number(m[2]), pct];
    },
    format: ([td, fg, pct]) => `${td}-${fg}-${pct}%`,
  },
  whole("Turnovers", "turnovers"),
  whole("Fumble Lost", "fumblesLost"),
  whole("Interceptions", "interceptionsThrown"),
  whole("PR Yards", "puntReturnYards"),
  whole("KR Yards", "kickReturnYards"),
  whole("Total Yards", "totalYards"),
  {
    label: "Punts - Avg",
    example: "punts-avg",
    keys: ["punts", "puntAverage"],
    parse: (text) => {
      const m = match(String.raw`(\d+)-(${NUM})`, text, "punts like 3-45.7");
      return [Number(m[1]), Number(m[2])];
    },
    format: ([punts, avg]) => `${punts}-${avg.toFixed(1)}`,
  },
  {
    label: "Penalties - Yards",
    example: "pen-yds",
    keys: ["penalties", "penaltyYards"],
    parse: (text) => {
      const m = match(String.raw`(\d+)-(${INT})`, text, "two numbers like 1-5");
      return [Number(m[1]), Number(m[2])];
    },
    format: (v) => v.join("-"),
  },
  {
    label: "T.O.P",
    example: "mm:ss",
    keys: ["timeOfPossessionSeconds"],
    parse: (text) => {
      const m = clean(text)
        .replace(".", ":")
        .match(/^(\d{1,2}):?(\d{2})$/);
      if (!m || Number(m[2]) >= 60) throw new Error("Enter a time like 11:42.");
      return [Number(m[1]) * 60 + Number(m[2])];
    },
    format: ([seconds]) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`,
  },
];

export function isCalculated(row: StatRow | CalculatedRow): row is CalculatedRow {
  return "calculated" in row;
}

export const STAT_ROWS = BOX_SCORE_ROWS.filter((r): r is StatRow => !isCalculated(r));

/** The row's text for a saved box score; empty when none of its values are recorded. */
export function rowText(row: StatRow, stats: StatValues | null): string {
  if (!stats) return "";
  const values = row.keys.map((k) => stats[k]);
  if (values.some((v) => v == null)) return "";
  return row.format(values as number[]);
}

/**
 * Typed rows to values. Returns the values and a message per row label that
 * couldn't be read. An empty row clears its values.
 */
export function parseRows(texts: Record<string, string>): {
  values: StatValues;
  errors: Record<string, string>;
} {
  const values: StatValues = {};
  const errors: Record<string, string> = {};
  for (const row of STAT_ROWS) {
    const text = (texts[row.label] ?? "").trim();
    if (text === "") {
      for (const key of row.keys) values[key] = null;
      continue;
    }
    try {
      row.parse(text).forEach((v, i) => (values[row.keys[i]] = v));
    } catch (e) {
      errors[row.label] = (e as Error).message;
    }
  }
  return { values, errors };
}

/** The row label that holds a statistic, to show a backend message next to it. */
export function rowForKey(key: string): string | undefined {
  return STAT_ROWS.find((r) => (r.keys as string[]).includes(key))?.label;
}

export type { TeamGameStats };
