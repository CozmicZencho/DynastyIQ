import { describe, expect, it } from "vitest";

import type { SeasonPlayerLines, SeasonTotals } from "@/types/seasonStats";
import { concentration, playerDependency, shareHistory, shareText, shareTiles } from "./dependency";

const noLines: SeasonPlayerLines = { passing: [], rushing: [], receiving: [], defense: [] };

function totals(players: Partial<SeasonPlayerLines>, gameTotals: Partial<SeasonPlayerLines> = {}): SeasonTotals {
  return {
    seasonId: 1,
    team: null,
    stats: {} as SeasonTotals["stats"],
    players: { ...noLines, ...players },
    gameTotals: { ...noLines, ...gameTotals },
    teamGameTotals: {} as SeasonTotals["stats"],
    roster: [
      { id: 1, playerId: 1, teamSeasonId: 1, jerseyNumber: 1, classYear: "SR", redshirting: false, redshirted: false,
        position: "HB", overall: 80, nil: null, devTrait: null, firstName: "Alex", lastName: "Back" },
      { id: 2, playerId: 2, teamSeasonId: 1, jerseyNumber: 2, classYear: "SR", redshirting: false, redshirted: false,
        position: "QB", overall: 80, nil: null, devTrait: null, firstName: null, lastName: "Passer" },
    ],
    returning: [],
  };
}

const line = (playerId: number, yards: number, tds: number) => ({ playerId, values: { yards, tds } });

describe("playerDependency", () => {
  it("adds rushing and receiving, and works out each share", () => {
    const d = playerDependency(totals({ rushing: [line(1, 600, 6), line(2, 100, 1)], receiving: [line(1, 100, 1), line(3, 200, 2)] }));
    expect(d.teamYards).toBe(1000);
    expect(d.teamTds).toBe(10);
    expect(d.players.map((p) => [p.name, p.yards, p.yardShare, p.tdShare])).toEqual([
      ["Alex Back", 700, 0.7, 0.7],
      ["Unknown player", 200, 0.2, 0.2],
      ["Passer", 100, 0.1, 0.1],
    ]);
    expect(d.sources).toEqual({ rushing: "season", receiving: "season" });
  });

  it("uses game lines for a category with no saved totals", () => {
    const d = playerDependency(totals({ rushing: [line(1, 500, 5)] }, { rushing: [line(1, 50, 0)], receiving: [line(2, 10, 0)] }));
    expect(d.sources).toEqual({ rushing: "season", receiving: "games" });
    expect(d.players.find((p) => p.playerId === 1)?.rushYards).toBe(500);
    expect(d.players.find((p) => p.playerId === 2)?.recYards).toBe(10);
  });

  it("doesn't let a negative season take from the others' shares", () => {
    const d = playerDependency(totals({ rushing: [line(1, 400, 0), line(2, -20, 0)] }));
    expect(d.teamYards).toBe(400);
    expect(d.players.map((p) => p.yardShare)).toEqual([1, 0]);
    expect(d.teamTds).toBe(0);
    expect(d.players[0].tdShare).toBeNull();
  });

  it("is empty with nothing recorded", () => {
    const d = playerDependency(totals({}));
    expect(d.players).toEqual([]);
    expect(d.sources).toEqual({ rushing: null, receiving: null });
  });
});

describe("concentration", () => {
  it("names the top player and counts players to three quarters", () => {
    const d = playerDependency(totals({ rushing: [line(1, 500, 1), line(2, 250, 1)], receiving: [line(3, 250, 0)] }));
    expect(concentration(d.players, "yards")).toEqual({ top: { name: "Alex Back", share: 0.5 }, topThree: 1, toThreeQuarters: 2 });
    expect(concentration([], "tds")).toEqual({ top: null, topThree: null, toThreeQuarters: null });
  });
});

describe("shareTiles", () => {
  it("puts the smallest shares together", () => {
    const d = playerDependency(
      totals({ rushing: [line(1, 960, 0), line(2, 20, 0)], receiving: [line(3, 10, 0), line(4, 10, 0)] }),
    );
    expect(shareTiles(d.players, "yards").map((t) => [t.playerId, t.name, t.detail, t.value])).toEqual([
      [1, "Alex Back", "HB", 960],
      [null, "Everyone else", "3 players", 40],
    ]);
    // One small player keeps their own name.
    const one = playerDependency(totals({ rushing: [line(1, 980, 0), line(2, 20, 0)] }));
    expect(shareTiles(one.players, "yards").map((t) => t.name)).toEqual(["Alex Back", "Passer"]);
  });
});

describe("shareHistory", () => {
  it("lists the players with the most over the seasons, with each season's share", () => {
    const a = playerDependency(totals({ rushing: [line(1, 300, 0), line(2, 100, 0)] }));
    const b = playerDependency(totals({ rushing: [line(2, 1000, 0)] }));
    const rows = shareHistory([{ seasonId: 1, dependency: a }, { seasonId: 2, dependency: b }], "yards");
    expect(rows.map((r) => [r.name, r.total, r.shares.get(1), r.shares.get(2)])).toEqual([
      ["Passer", 1100, 0.25, 1],
      ["Alex Back", 300, 0.75, undefined],
    ]);
  });
});

describe("shareText", () => {
  it("rounds to whole percents, with a decimal under 10%", () => {
    expect(shareText(0.384)).toBe("38%");
    expect(shareText(0.045)).toBe("4.5%");
    expect(shareText(0.05)).toBe("5%");
    expect(shareText(0.001)).toBe("<1%");
    expect(shareText(0)).toBe("0%");
    expect(shareText(null)).toBe("–");
  });
});
