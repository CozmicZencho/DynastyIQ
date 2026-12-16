import { describe, expect, it } from "vitest";

import { NATIONAL_STATS, formatValue, playerValue } from "./nationalStats";
import type { SeasonPlayerLines } from "@/types/seasonStats";

const empty: SeasonPlayerLines = { passing: [], rushing: [], receiving: [], defense: [] };

describe("national stats", () => {
  it("lists every statistic the backend ranks, once", () => {
    expect(NATIONAL_STATS.map((s) => s.stat)).toEqual([
      "passing_yards",
      "passing_tds",
      "rushing_yards",
      "rushing_tds",
      "receptions",
      "receiving_yards",
      "receiving_tds",
      "tackles",
      "tackles_for_loss",
      "sacks",
      "interceptions",
    ]);
  });

  it("prefers season totals, then game lines, and works out tackles", () => {
    const players = { ...empty, defense: [{ playerId: 1, values: { solo: 100, assists: 26, sacks: null } }] };
    const games = { ...empty, passing: [{ playerId: 1, values: { yards: 300 } }], defense: [] };
    expect(playerValue("tackles", 1, players, games)).toBe(126);
    expect(playerValue("passing_yards", 1, players, games)).toBe(300);
    expect(playerValue("sacks", 1, players, games)).toBeNull();
    expect(playerValue("tackles", 2, players, games)).toBeNull();
  });

  it("formats totals and half sacks", () => {
    expect(formatValue(4901)).toBe("4,901");
    expect(formatValue(2.5)).toBe("2.5");
    expect(formatValue(null)).toBe("—");
  });
});
