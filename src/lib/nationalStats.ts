/**
 * The statistics the coach's players are ranked by nationally, in page order.
 * Matches `NationalStat` in `src-tauri/src/models/national_ranks.rs` (and the
 * sorts in `recognized_leaders.rs`). The value ranked is the player's season
 * total, or what the recorded games add up to; it is worked out, never stored
 * with the rank.
 */
import type { NationalStat } from "@/types/nationalRanks";
import type { SeasonCategory, SeasonPlayerLines } from "@/types/seasonStats";

export interface NationalStatInfo {
  stat: NationalStat;
  label: string;
  category: SeasonCategory;
  /** The value from a season line's values (camelCase keys); null when not recorded. */
  value: (values: Record<string, number | null | undefined>) => number | null;
}

const field =
  (key: string) =>
  (values: Record<string, number | null | undefined>): number | null =>
    values[key] ?? null;

export const NATIONAL_STATS: NationalStatInfo[] = [
  { stat: "passing_yards", label: "Passing yards", category: "passing", value: field("yards") },
  { stat: "passing_tds", label: "Passing touchdowns", category: "passing", value: field("tds") },
  { stat: "rushing_yards", label: "Rushing yards", category: "rushing", value: field("yards") },
  { stat: "rushing_tds", label: "Rushing touchdowns", category: "rushing", value: field("tds") },
  { stat: "receptions", label: "Receptions", category: "receiving", value: field("receptions") },
  { stat: "receiving_yards", label: "Receiving yards", category: "receiving", value: field("yards") },
  { stat: "receiving_tds", label: "Receiving touchdowns", category: "receiving", value: field("tds") },
  {
    stat: "tackles",
    label: "Tackles",
    category: "defense",
    value: (v) => (v.solo == null || v.assists == null ? null : v.solo + v.assists),
  },
  { stat: "tackles_for_loss", label: "Tackles for loss", category: "defense", value: field("tacklesForLoss") },
  { stat: "sacks", label: "Sacks", category: "defense", value: field("sacks") },
  { stat: "interceptions", label: "Interceptions", category: "defense", value: field("interceptions") },
];

export function statInfo(stat: NationalStat): NationalStatInfo {
  return NATIONAL_STATS.find((s) => s.stat === stat)!;
}

/**
 * A player's value in a statistic: the saved season totals when they have it,
 * otherwise what the recorded game lines add up to. Null when neither has it.
 */
export function playerValue(
  stat: NationalStat,
  playerId: number,
  players: SeasonPlayerLines,
  gameTotals: SeasonPlayerLines,
): number | null {
  const info = statInfo(stat);
  for (const lines of [players, gameTotals]) {
    const line = lines[info.category].find((l) => l.playerId === playerId);
    const value = line ? info.value(line.values) : null;
    if (value !== null) return value;
  }
  return null;
}

/** "4,901", or "2.5" for half sacks. */
export function formatValue(value: number | null): string {
  if (value === null) return "—";
  return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
}
