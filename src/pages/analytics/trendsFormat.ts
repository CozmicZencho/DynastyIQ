import type { SeasonTrend, TrendValue } from "@/types/teamTrends";

/** The per-game values a trend chart can plot. */
export type TrendKey =
  | "points"
  | "pointsAllowed"
  | "yards"
  | "yardsAllowed"
  | "passYards"
  | "rushYards"
  | "turnoverMargin";

/** A chart's first line is drawn in the school's color, its second muted and dashed. */
export interface TrendLine {
  key: TrendKey;
  name: string;
}

export interface TrendChart {
  title: string;
  /** What the numbers are, for the axis and the chart's label. */
  unit: string;
  lines: TrendLine[];
  decimals: number;
  /** Bars around zero, with a sign, instead of lines. */
  signed?: boolean;
}

/** The small charts, in the order they're shown. */
export const TREND_CHARTS: TrendChart[] = [
  {
    title: "Scoring",
    unit: "points per game",
    lines: [
      { key: "points", name: "Scored" },
      { key: "pointsAllowed", name: "Allowed" },
    ],
    decimals: 1,
  },
  {
    title: "Total yards",
    unit: "yards per game",
    lines: [
      { key: "yards", name: "Gained" },
      { key: "yardsAllowed", name: "Allowed" },
    ],
    decimals: 0,
  },
  {
    title: "Passing and rushing",
    unit: "yards per game",
    lines: [
      { key: "passYards", name: "Passing" },
      { key: "rushYards", name: "Rushing" },
    ],
    decimals: 0,
  },
  {
    title: "Turnover margin",
    unit: "takeaways minus giveaways per game",
    lines: [{ key: "turnoverMargin", name: "Margin" }],
    decimals: 2,
    signed: true,
  },
];

/** One chart row per season: the year and each value, null where nothing was recorded. */
export type TrendRow = { year: number } & Record<TrendKey, number | null>;

export function trendRows(seasons: SeasonTrend[]): TrendRow[] {
  return seasons.map((s) => ({
    year: s.year,
    points: s.points.value,
    pointsAllowed: s.pointsAllowed.value,
    yards: s.yards.value,
    yardsAllowed: s.yardsAllowed.value,
    passYards: s.passYards.value,
    rushYards: s.rushYards.value,
    turnoverMargin: s.turnoverMargin.value,
  }));
}

/** "31.5", "412", "+0.50", or an em dash when nothing was recorded. */
export function trendText(value: number | null, decimals: number, signed = false): string {
  if (value === null) return "—";
  const text = Math.abs(value).toFixed(decimals);
  if (Number(text) === 0) return (0).toFixed(decimals);
  if (value < 0) return `−${text}`;
  return signed ? `+${text}` : text;
}

/** Where a value came from, in plain English, for its tooltip in the table. */
export function sourceText(value: TrendValue): string {
  if (value.source === null) return "Nothing recorded";
  const games = value.games === 1 ? "1 game" : `${value.games} games`;
  return value.source === "seasonTotals" ? `From the season totals, over ${games}` : `From ${games} recorded`;
}

/** Whether any season has a value to plot. */
export function hasTrendValues(seasons: SeasonTrend[]): boolean {
  const keys: TrendKey[] = TREND_CHARTS.flatMap((c) => c.lines.map((l) => l.key));
  return seasons.some((s) => keys.some((k) => s[k].value !== null));
}
