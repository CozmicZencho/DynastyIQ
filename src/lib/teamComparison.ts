/**
 * Two seasons of the coach's team side by side, for the Analytics page's Compare tab. Every value
 * is worked out from what the other analytics commands return; nothing here is stored.
 */
import type { CoachingSeason, Record } from "@/types/career";
import type { SeasonIdentity } from "@/types/situations";
import type { AdvancedMeasure, EfficiencyMeasure, TeamEfficiency } from "@/types/teamEfficiency";
import type { SeasonTrend, TrendValue } from "@/types/teamTrends";

/** How a row's values and its change are written. */
export type CompareFormat = "decimal" | "signed" | "percent" | "winPct" | "rank" | "possession" | "measure" | "advanced";

/** Which way is better: up, down, or neither (a style, not a strength). */
export type Better = "higher" | "lower" | null;

export type CompareGroup = "results" | "perGame" | "offense" | "efficiency" | "advanced";

export const GROUP_LABELS: { [G in CompareGroup]: string } = {
  results: "Results",
  perGame: "Per game",
  offense: "Offensive style",
  efficiency: "Efficiency profile",
  advanced: "Advanced efficiency (your team)",
};

/** What one season of the comparison is built from. Any part can be missing. */
export interface ComparedSeason {
  year: number;
  season: CoachingSeason | null;
  trend: SeasonTrend | null;
  identity: SeasonIdentity | null;
  efficiency: TeamEfficiency | null;
}

export interface CompareRow {
  key: string;
  group: CompareGroup;
  label: string;
  format: CompareFormat;
  better: Better;
  /** Null when the season has nothing for it. A text row ("10–3") has `text` and no value. */
  first: number | null;
  second: number | null;
  firstText?: string;
  secondText?: string;
  /** For `measure` rows: the efficiency unit, for formatting. */
  measure?: EfficiencyMeasure;
  /** For `advanced` rows: the advanced measure, for its unit. */
  advanced?: AdvancedMeasure;
}

function winShare(record: Record | undefined): number | null {
  if (!record) return null;
  const games = record.wins + record.losses;
  return games === 0 ? null : record.wins / games;
}

function recordOf(record: Record | undefined): string | undefined {
  return record ? `${record.wins}–${record.losses}` : undefined;
}

function titlesText(season: CoachingSeason | null): string | undefined {
  if (!season) return undefined;
  const titles = [season.nationalTitle && "National title", season.conferenceTitle && "Conference title"].filter(
    Boolean,
  );
  return titles.length === 0 ? "None" : titles.join(", ");
}

/** The final rank as a number, 26 for "unranked" so the change still reads; null when no final rank was recorded. */
function rankValue(season: CoachingSeason | null): number | null {
  if (!season?.finalRank) return null;
  return season.finalRank.rank ?? UNRANKED;
}

/** Stands for "unranked" in a rank row, one past the Top 25. */
export const UNRANKED = 26;

function trend(value: TrendValue | undefined): number | null {
  return value?.value ?? null;
}

function marginOf(t: SeasonTrend | null): number | null {
  const scored = trend(t?.points);
  const allowed = trend(t?.pointsAllowed);
  return scored === null || allowed === null ? null : scored - allowed;
}

/** The rows of the comparison, in the order the table lists them. */
export function compareRows(first: ComparedSeason, second: ComparedSeason): CompareRow[] {
  const row = (
    key: string,
    group: CompareGroup,
    label: string,
    format: CompareFormat,
    better: Better,
    pick: (s: ComparedSeason) => number | null,
  ): CompareRow => ({ key, group, label, format, better, first: pick(first), second: pick(second) });

  const rows: CompareRow[] = [
    {
      key: "school",
      group: "results",
      label: "School",
      format: "decimal",
      better: null,
      first: null,
      second: null,
      firstText: first.season?.team.schoolName ?? first.trend?.team?.schoolName ?? "No team",
      secondText: second.season?.team.schoolName ?? second.trend?.team?.schoolName ?? "No team",
    },
    {
      key: "record",
      group: "results",
      label: "Record",
      format: "winPct",
      better: "higher",
      first: winShare(first.season?.record),
      second: winShare(second.season?.record),
      firstText: recordOf(first.season?.record),
      secondText: recordOf(second.season?.record),
    },
    {
      key: "conferenceRecord",
      group: "results",
      label: "Conference record",
      format: "winPct",
      better: "higher",
      first: winShare(first.season?.conferenceRecord),
      second: winShare(second.season?.conferenceRecord),
      firstText: recordOf(first.season?.conferenceRecord),
      secondText: recordOf(second.season?.conferenceRecord),
    },
    row("finalRank", "results", "Final rank", "rank", "lower", (s) => rankValue(s.season)),
    {
      key: "titles",
      group: "results",
      label: "Titles",
      format: "decimal",
      better: null,
      first: null,
      second: null,
      firstText: titlesText(first.season),
      secondText: titlesText(second.season),
    },
    row("points", "perGame", "Points scored", "decimal", "higher", (s) => trend(s.trend?.points)),
    row("pointsAllowed", "perGame", "Points allowed", "decimal", "lower", (s) => trend(s.trend?.pointsAllowed)),
    row("margin", "perGame", "Scoring margin", "signed", "higher", (s) => marginOf(s.trend)),
    row("yards", "perGame", "Total yards", "decimal", "higher", (s) => trend(s.trend?.yards)),
    row("yardsAllowed", "perGame", "Yards allowed", "decimal", "lower", (s) => trend(s.trend?.yardsAllowed)),
    row("passYards", "perGame", "Passing yards", "decimal", null, (s) => trend(s.trend?.passYards)),
    row("rushYards", "perGame", "Rushing yards", "decimal", null, (s) => trend(s.trend?.rushYards)),
    row("turnoverMargin", "perGame", "Turnover margin", "signed", "higher", (s) => trend(s.trend?.turnoverMargin)),
    row("runShare", "offense", "Runs, share of plays", "percent", null, (s) => s.identity?.runShare ?? null),
    row("yardsPerCarry", "offense", "Yards per carry", "decimal", "higher", (s) => s.identity?.yardsPerCarry ?? null),
    row(
      "yardsPerAttempt",
      "offense",
      "Yards per pass attempt",
      "decimal",
      "higher",
      (s) => s.identity?.yardsPerAttempt ?? null,
    ),
    row("playsPerGame", "offense", "Plays per game", "decimal", null, (s) => s.identity?.playsPerGame ?? null),
    row(
      "possession",
      "offense",
      "Time of possession",
      "possession",
      null,
      (s) => s.identity?.possessionSeconds ?? null,
    ),
  ];

  // The efficiency measures follow the first season's order; a measure is better by its score.
  const measures = first.efficiency?.measures ?? second.efficiency?.measures ?? [];
  for (const m of measures) {
    const a = first.efficiency?.measures.find((x) => x.key === m.key) ?? null;
    const b = second.efficiency?.measures.find((x) => x.key === m.key) ?? null;
    rows.push({
      key: `efficiency-${m.key}`,
      group: "efficiency",
      label: m.label,
      format: "measure",
      better: m.best > m.worst ? "higher" : "lower",
      first: a?.value ?? null,
      second: b?.value ?? null,
      measure: m,
    });
  }

  // The advanced measures, the team's own values (its defense shows in the profile above).
  const advanced = first.efficiency?.advanced ?? second.efficiency?.advanced ?? [];
  for (const m of advanced) {
    const a = first.efficiency?.advanced.find((x) => x.key === m.key) ?? null;
    const b = second.efficiency?.advanced.find((x) => x.key === m.key) ?? null;
    rows.push({
      key: `advanced-${m.key}`,
      group: "advanced",
      label: m.label,
      format: "advanced",
      better: m.higherIsBetter === null ? null : m.higherIsBetter ? "higher" : "lower",
      first: a?.value ?? null,
      second: b?.value ?? null,
      advanced: m,
    });
  }
  return rows;
}

/** Which season the row favors, or null when they tie, either is missing, or neither way is better. */
export function betterSide(row: CompareRow): "first" | "second" | null {
  if (row.better === null || row.first === null || row.second === null) return null;
  const a = roundFor(row, row.first);
  const b = roundFor(row, row.second);
  if (a === b) return null;
  return (a > b) === (row.better === "higher") ? "first" : "second";
}

/** Rounds a value as it is shown, so a change never shows for values that read the same. */
function roundFor(row: CompareRow, value: number): number {
  switch (row.format) {
    case "winPct":
      return Math.round(value * 1000);
    case "percent":
    case "possession":
    case "rank":
      return Math.round(value);
    case "measure":
      return Math.round(value * (row.measure?.unit === "rate" ? 100 : 10));
    case "advanced":
      return Math.round(value * (row.advanced?.unit === "hundredths" ? 100 : row.advanced?.unit === "tenths" ? 10 : 1));
    default:
      return Math.round(value * 10);
  }
}

function minutes(seconds: number): string {
  const whole = Math.round(Math.abs(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

function signed(text: string, value: number): string {
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
}

/** A row's value as shown: "24.3", "+1.2", "56%", ".714", "No. 8", "29:45". */
export function valueText(row: CompareRow, side: "first" | "second"): string {
  const text = side === "first" ? row.firstText : row.secondText;
  if (text !== undefined) return text;
  const value = side === "first" ? row.first : row.second;
  if (value === null) return "—";
  switch (row.format) {
    case "signed":
      return signed(Math.abs(value).toFixed(1), Number(value.toFixed(1)));
    case "percent":
      return `${Math.round(value)}%`;
    case "winPct": {
      const pct = value.toFixed(3);
      return pct.startsWith("0") ? pct.slice(1) : pct;
    }
    case "rank":
      return value >= UNRANKED ? "Unranked" : `No. ${value}`;
    case "possession":
      return minutes(value);
    case "measure":
      return measureValue(row, value);
    case "advanced":
      return row.advanced?.unit === "percent"
        ? `${Math.round(value)}%`
        : value.toFixed(row.advanced?.unit === "hundredths" ? 2 : 1);
    default:
      return value.toFixed(1);
  }
}

function measureValue(row: CompareRow, value: number): string {
  switch (row.measure?.unit) {
    case "percent":
      return `${Math.round(value)}%`;
    case "perGame":
      return signed(Math.abs(value).toFixed(1), Number(value.toFixed(1)));
    case "rate":
      return value.toFixed(2);
    default:
      return value.toFixed(1);
  }
}

/** The first season minus the second, as shown in the Change column; "—" when either is missing or they read the same. */
export function changeText(row: CompareRow): string {
  if (row.first === null || row.second === null) return "—";
  if (roundFor(row, row.first) === roundFor(row, row.second)) return "Same";
  const diff = row.first - row.second;
  switch (row.format) {
    case "rank": {
      const places = Math.abs(Math.round(diff));
      if (row.first >= UNRANKED) return "Fell out of the Top 25";
      if (row.second >= UNRANKED) return "Into the Top 25";
      return `${places} ${places === 1 ? "spot" : "spots"} ${diff < 0 ? "higher" : "lower"}`;
    }
    case "winPct":
      return signed(Math.abs(diff).toFixed(3).replace(/^0/, ""), diff);
    case "percent":
      return signed(`${Math.abs(Math.round(diff))} pts`, diff);
    case "possession":
      return signed(minutes(diff), diff);
    case "measure":
      if (row.measure?.unit === "percent") return signed(`${Math.abs(Math.round(diff))} pts`, diff);
      return signed(Math.abs(diff).toFixed(row.measure?.unit === "rate" ? 2 : 1), diff);
    case "advanced":
      if (row.advanced?.unit === "percent") return signed(`${Math.abs(Math.round(diff))} pts`, diff);
      return signed(Math.abs(diff).toFixed(row.advanced?.unit === "hundredths" ? 2 : 1), diff);
    default:
      return signed(Math.abs(diff).toFixed(1), diff);
  }
}
