/**
 * The columns of the game's season player tables, in screen order. Matches
 * `COLUMNS` in `python/parsers/season_players.py` and `SEASON_CATEGORIES` in
 * `src-tauri/src/models/season_players.rs`. Percentages, averages and total
 * tackles are calculated, not typed.
 */
import type { Column, TypedColumn } from "@/lib/playerColumns";
import { isCalculatedColumn } from "@/lib/playerColumns";
import type { SeasonCategory } from "@/types/seasonStats";

export const SEASON_CATEGORIES: SeasonCategory[] = ["passing", "rushing", "receiving", "defense"];

export const SEASON_CATEGORY_LABELS: Record<SeasonCategory, string> = {
  passing: "Passing",
  rushing: "Rushing",
  receiving: "Receiving",
  defense: "Defense",
};

function per(top: number | null | undefined, bottom: number | null | undefined, scale = 1): string | null {
  if (top == null || bottom == null || bottom === 0) return null;
  return ((top * scale) / bottom).toFixed(1);
}

const games: TypedColumn = { label: "GP", title: "Games played", key: "games" };
const td: TypedColumn = { label: "TD", title: "Touchdowns", key: "tds" };
const yards: TypedColumn = { label: "YARDS", title: "Yards", key: "yards", negative: true };
const long: TypedColumn = { label: "LONG", title: "Longest", key: "long", negative: true };
const perGame: Column = { label: "AVG G", title: "Yards per game", calculated: (v) => per(v.yards, v.games) };

export const SEASON_COLUMNS: Record<SeasonCategory, Column[]> = {
  passing: [
    games,
    { label: "COMP", title: "Completions", key: "completions" },
    { label: "ATT", title: "Attempts", key: "attempts" },
    { label: "COMP%", title: "Completion percentage", calculated: (v) => per(v.completions, v.attempts, 100) },
    yards,
    td,
    { label: "TD %", title: "Touchdown percentage", calculated: (v) => per(v.tds, v.attempts, 100) },
    { label: "INT", title: "Interceptions", key: "interceptions" },
    { label: "INT %", title: "Interception percentage", calculated: (v) => per(v.interceptions, v.attempts, 100) },
  ],
  rushing: [
    games,
    { label: "CAR", title: "Carries", key: "carries" },
    yards,
    { label: "AVG", title: "Yards per carry", calculated: (v) => per(v.yards, v.carries) },
    td,
    perGame,
    { label: "20+", title: "Runs of 20 or more yards", key: "runs20Plus" },
    { label: "BTK", title: "Broken tackles", key: "brokenTackles" },
    { label: "YAC", title: "Yards after contact", key: "yardsAfterContact", negative: true },
    long,
  ],
  receiving: [
    games,
    { label: "REC", title: "Receptions", key: "receptions" },
    yards,
    { label: "AVG", title: "Yards per reception", calculated: (v) => per(v.yards, v.receptions) },
    td,
    perGame,
    long,
    { label: "RAC", title: "Run after catch", key: "runAfterCatch", negative: true },
    { label: "RAC AVG", title: "Run after catch per reception", calculated: (v) => per(v.runAfterCatch, v.receptions) },
    { label: "DROPS", title: "Drops", key: "drops" },
  ],
  defense: [
    games,
    { label: "SOLO", title: "Solo tackles", key: "solo" },
    { label: "ASSISTS", title: "Assisted tackles", key: "assists" },
    {
      label: "TAK",
      title: "Total tackles",
      calculated: (v) => (v.solo == null || v.assists == null ? null : String(v.solo + v.assists)),
    },
    { label: "TFL", title: "Tackles for loss", key: "tacklesForLoss" },
    { label: "SACK", title: "Sacks", key: "sacks", decimal: true },
    { label: "INT", title: "Interceptions", key: "interceptions" },
    { label: "INT YDS", title: "Interception return yards", key: "interceptionYards", negative: true },
    {
      label: "INT AVG",
      title: "Yards per interception return",
      calculated: (v) => per(v.interceptionYards, v.interceptions),
    },
    { label: "INT LG", title: "Longest interception return", key: "interceptionLong", negative: true },
  ],
};

export function seasonTypedColumns(category: SeasonCategory): TypedColumn[] {
  return SEASON_COLUMNS[category].filter((c): c is TypedColumn => !isCalculatedColumn(c));
}
