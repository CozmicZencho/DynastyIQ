import type {
  Conversions,
  Moment,
  OffenseStyle,
  SeasonIdentity,
  SeasonSituations,
  SplitKind,
  SplitLine,
  Standing,
} from "@/types/situations";

/** A split's row label. Close, clear and blowout name their margins, which come from the backend. */
export function splitLabel(kind: SplitKind, s: Pick<SeasonSituations, "closeMargin" | "blowoutMargin">): string {
  switch (kind) {
    case "all":
      return "All games";
    case "home":
      return "Home";
    case "away":
      return "Away";
    case "neutral":
      return "Neutral site";
    case "conference":
      return "Conference";
    case "nonConference":
      return "Non-conference";
    case "vsRanked":
      return "Against ranked teams";
    case "vsTop10":
      return "Against the top 10";
    case "vsUnranked":
      return "Against unranked teams";
    case "close":
      return `Close games (${s.closeMargin} points or fewer)`;
    case "clear":
      return `Clear results (${s.closeMargin + 1} to ${s.blowoutMargin - 1} points)`;
    case "blowout":
      return `Blowouts (${s.blowoutMargin} points or more)`;
    case "overtime":
      return "Overtime";
    case "postseason":
      return "Postseason";
  }
}

/** A short label for the chart's axis. */
export function splitShortLabel(kind: SplitKind): string {
  const short: Partial<Record<SplitKind, string>> = {
    all: "All",
    neutral: "Neutral",
    nonConference: "Non-conf.",
    vsRanked: "vs. ranked",
    vsTop10: "vs. top 10",
    vsUnranked: "vs. unranked",
    close: "Close",
    clear: "Clear",
    blowout: "Blowout",
  };
  return short[kind] ?? splitLabel(kind, { closeMargin: 0, blowoutMargin: 0 });
}

/** "24.3", or "—" when nothing recorded it. */
export function numberText(value: number | null, decimals = 1, signed = false): string {
  if (value === null) return "—";
  const text = value.toFixed(decimals);
  // -0.0 reads as zero.
  if (Number(text) === 0) return (0).toFixed(decimals);
  return signed && value > 0 ? `+${text}` : text;
}

/** "45%", or "—" when nothing recorded it. */
export function percentText(value: number | null): string {
  return value === null ? "—" : `${Math.round(value)}%`;
}

/** Points per game scored minus allowed. */
export function margin(line: Pick<SplitLine, "points" | "pointsAllowed">): number | null {
  return line.points === null || line.pointsAllowed === null ? null : line.points - line.pointsAllowed;
}

/** "6 of 14 (43%)", or "—" with no attempts. */
export function conversionText(c: Conversions): string {
  if (c.attempts === 0) return "—";
  return `${c.made} of ${c.attempts} (${Math.round((c.made / c.attempts) * 100)}%)`;
}

export const MOMENT_LABELS: Record<Moment, string> = {
  halftime: "At halftime",
  afterThird: "After three quarters",
};

export const STANDING_LABELS: Record<Standing, string> = {
  leading: "Leading",
  tied: "Tied",
  trailing: "Trailing",
};

export const STYLE_LABELS: Record<OffenseStyle, string> = {
  runFirst: "Run-first",
  balanced: "Balanced",
  passFirst: "Pass-first",
};

/** "29:45" per game, or "—". */
export function possessionText(seconds: number | null): string {
  if (seconds === null) return "—";
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** One bar of the identity chart: a season's run and pass shares of plays. */
export interface IdentityRow {
  year: number;
  run: number | null;
  pass: number | null;
}

/** Seasons with plays recorded, for the identity chart. */
export function identityRows(seasons: SeasonIdentity[]): IdentityRow[] {
  return seasons
    .filter((s) => s.runShare !== null)
    .map((s) => ({ year: s.year, run: s.runShare, pass: s.runShare === null ? null : 100 - s.runShare }));
}
