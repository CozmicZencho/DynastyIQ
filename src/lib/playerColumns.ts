/**
 * The columns of the game's player passing, rushing and receiving screens, in
 * screen order. Matches `COLUMNS` in `python/parsers/player_stats.py`.
 * Averages and percentages are calculated, not typed.
 */
import type { StatCategory } from "@/types/games";

export type Values = Record<string, number | null | undefined>;

export interface TypedColumn {
  /** The screen's column header. */
  label: string;
  /** What the header stands for, for screen readers and tooltips. */
  title: string;
  key: string;
  /** Allows a decimal, like a passer rating of 142.3. */
  decimal?: boolean;
  /** Allows a negative number, like yards. */
  negative?: boolean;
}

export interface CalculatedColumn {
  label: string;
  title: string;
  calculated: (v: Values) => string | null;
}

export type Column = TypedColumn | CalculatedColumn;

export function isCalculatedColumn(column: Column): column is CalculatedColumn {
  return "calculated" in column;
}

function per(top: number | null | undefined, bottom: number | null | undefined, scale = 1): string | null {
  if (top == null || bottom == null || bottom === 0) return null;
  return ((top * scale) / bottom).toFixed(1);
}

const yards: TypedColumn = { label: "YARDS", title: "Yards", key: "yards", negative: true };
const td: TypedColumn = { label: "TD", title: "Touchdowns", key: "tds" };
const long: TypedColumn = { label: "LONG", title: "Longest", key: "long", negative: true };

export const PLAYER_COLUMNS: Record<StatCategory, Column[]> = {
  passing: [
    { label: "RATING", title: "Passer rating", key: "rating", decimal: true },
    yards,
    td,
    { label: "INT", title: "Interceptions", key: "interceptions" },
    long,
    { label: "SACKS", title: "Sacks", key: "sacks" },
    { label: "COMP", title: "Completions", key: "completions" },
    { label: "ATT", title: "Attempts", key: "attempts" },
    { label: "COMP%", title: "Completion percentage", calculated: (v) => per(v.completions, v.attempts, 100) },
    { label: "YPC", title: "Yards per completion", calculated: (v) => per(v.yards, v.completions) },
  ],
  rushing: [
    { label: "CAR", title: "Carries", key: "carries" },
    yards,
    { label: "AVG", title: "Yards per carry", calculated: (v) => per(v.yards, v.carries) },
    td,
    { label: "FUMB", title: "Fumbles", key: "fumbles" },
    { label: "BTK", title: "Broken tackles", key: "brokenTackles" },
    { label: "YAC", title: "Yards after contact", key: "yardsAfterContact", negative: true },
    long,
    { label: "20+", title: "Runs of 20 or more yards", key: "runs20Plus" },
  ],
  receiving: [
    { label: "REC", title: "Receptions", key: "receptions" },
    yards,
    { label: "AVG", title: "Yards per reception", calculated: (v) => per(v.yards, v.receptions) },
    td,
    { label: "RAC", title: "Run after catch", key: "runAfterCatch", negative: true },
    { label: "RAC AVG", title: "Run after catch per reception", calculated: (v) => per(v.runAfterCatch, v.receptions) },
    long,
    { label: "DROPS", title: "Drops", key: "drops" },
  ],
};

export const CATEGORY_LABELS: Record<StatCategory, string> = {
  passing: "Passing",
  rushing: "Rushing",
  receiving: "Receiving",
};

export function typedColumns(category: StatCategory): TypedColumn[] {
  return PLAYER_COLUMNS[category].filter((c): c is TypedColumn => !isCalculatedColumn(c));
}

/** Reads one typed cell. Empty is null; anything else must be a number of the right kind. */
export function parseCell(column: TypedColumn, text: string): number | null {
  const t = text.trim();
  if (t === "") return null;
  const pattern = column.decimal ? /^-?\d+(\.\d+)?$/ : /^-?\d+$/;
  if (!pattern.test(t)) throw new Error(column.decimal ? "Enter a number." : "Enter a whole number.");
  const n = Number(t);
  if (n < 0 && !column.negative) throw new Error(`${column.title} can't be negative.`);
  return n;
}
