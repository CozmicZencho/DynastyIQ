import { describe, expect, it } from "vitest";

import { maryland } from "@/test/fixtures";
import type { CoachingSeason } from "@/types/career";
import type { EfficiencyMeasure, TeamEfficiency } from "@/types/teamEfficiency";
import type { SeasonTrend } from "@/types/teamTrends";
import { betterSide, changeText, type ComparedSeason, compareRows, valueText } from "./teamComparison";

function coaching(year: number, wins: number, losses: number, rank: number | null | undefined): CoachingSeason {
  return {
    seasonId: year,
    year,
    team: maryland,
    role: "head_coach",
    record: { wins, losses },
    conferenceRecord: { wins: 5, losses: 4 },
    finalRank: rank === undefined ? null : { teamSeasonId: 1, poll: "ap", moment: "final", rank },
    conferenceTitle: year === 2027,
    nationalTitle: false,
    leftDuringSeason: false,
  };
}

const value = (v: number | null) => ({ value: v, games: 12, source: v === null ? null : ("games" as const) });

function trend(year: number, points: number, allowed: number): SeasonTrend {
  return {
    seasonId: year,
    year,
    team: maryland,
    wins: 0,
    losses: 0,
    points: value(points),
    pointsAllowed: value(allowed),
    yards: value(400),
    yardsAllowed: value(350),
    passYards: value(250),
    rushYards: value(null),
    turnoverMargin: value(-0.25),
  };
}

function measure(key: string, unit: EfficiencyMeasure["unit"], v: number, worst: number, best: number): EfficiencyMeasure {
  return { key, label: key, description: "", unit, value: v, score: 50, worst, best, games: 12 };
}

function efficiency(measures: EfficiencyMeasure[], pointsPerPlay = 0.4): TeamEfficiency {
  const advanced = [
    { key: "pointsPerPlay", group: "scoring" as const, label: "Points per play", description: "", unit: "hundredths" as const,
      higherIsBetter: true, value: pointsPerPlay, games: 12, allowed: 0.3, allowedGames: 12 },
  ];
  return { seasonId: 1, year: 2027, team: maryland, games: 12, measures, byGame: [], typicalYardsPerPlay: 5.8, advanced };
}

function side(year: number, overrides: Partial<ComparedSeason>): ComparedSeason {
  return { year, season: null, trend: null, identity: null, efficiency: null, ...overrides };
}

const rowOf = (rows: ReturnType<typeof compareRows>, key: string) => rows.find((r) => r.key === key)!;

describe("compareRows", () => {
  const rows = compareRows(
    side(2027, {
      season: coaching(2027, 11, 2, 5),
      trend: trend(2027, 34.25, 18),
      efficiency: efficiency([measure("thirdDown", "percent", 48, 25, 55), measure("passDefense", "yards", 6.1, 10, 5)]),
    }),
    side(2026, {
      season: coaching(2026, 7, 5, null),
      trend: trend(2026, 27, 24),
      efficiency: efficiency(
        [measure("thirdDown", "percent", 41, 25, 55), measure("passDefense", "yards", 6.8, 10, 5)],
        0.456,
      ),
    }),
  );

  it("writes records, ranks and titles, and favors the better season", () => {
    const record = rowOf(rows, "record");
    expect([valueText(record, "first"), valueText(record, "second")]).toEqual(["11–2", "7–5"]);
    expect(changeText(record)).toBe("+.263");
    expect(betterSide(record)).toBe("first");

    const rank = rowOf(rows, "finalRank");
    expect([valueText(rank, "first"), valueText(rank, "second")]).toEqual(["No. 5", "Unranked"]);
    expect(changeText(rank)).toBe("Into the Top 25");
    expect(betterSide(rank)).toBe("first");

    expect(valueText(rowOf(rows, "titles"), "first")).toBe("Conference title");
    expect(valueText(rowOf(rows, "titles"), "second")).toBe("None");
  });

  it("works out per-game values and their change, lower being better where it should", () => {
    const allowed = rowOf(rows, "pointsAllowed");
    expect(changeText(allowed)).toBe("−6.0");
    expect(betterSide(allowed)).toBe("first");
    const margin = rowOf(rows, "margin");
    expect(valueText(margin, "first")).toBe("+16.3");
    expect(changeText(margin)).toBe("+13.3");
    // A style, not a strength: neither side is better.
    expect(betterSide(rowOf(rows, "passYards"))).toBeNull();
    // The same both seasons.
    expect(changeText(rowOf(rows, "yards"))).toBe("Same");
    expect(valueText(rowOf(rows, "turnoverMargin"), "first")).toBe("−0.3");
    // Nothing recorded.
    expect(valueText(rowOf(rows, "rushYards"), "first")).toBe("—");
    expect(changeText(rowOf(rows, "rushYards"))).toBe("—");
  });

  it("adds the efficiency measures, better by which way their scale runs", () => {
    const third = rowOf(rows, "efficiency-thirdDown");
    expect(valueText(third, "first")).toBe("48%");
    expect(changeText(third)).toBe("+7 pts");
    const pass = rowOf(rows, "efficiency-passDefense");
    expect(changeText(pass)).toBe("−0.7");
    expect(betterSide(pass)).toBe("first");
  });

  it("adds the team's advanced measures", () => {
    const ppp = rowOf(rows, "advanced-pointsPerPlay");
    expect([valueText(ppp, "first"), valueText(ppp, "second")]).toEqual(["0.40", "0.46"]);
    expect(changeText(ppp)).toBe("−0.06");
    expect(betterSide(ppp)).toBe("second");
  });

  it("reads a rank change in spots", () => {
    const ranked = compareRows(side(2027, { season: coaching(2027, 9, 3, 12) }), side(2026, { season: coaching(2026, 10, 2, 4) }));
    const rank = rowOf(ranked, "finalRank");
    expect(changeText(rank)).toBe("8 spots lower");
    expect(betterSide(rank)).toBe("second");
    const none = compareRows(side(2027, {}), side(2026, {}));
    expect(valueText(rowOf(none, "school"), "first")).toBe("No team");
    expect(valueText(rowOf(none, "finalRank"), "first")).toBe("—");
  });
});
