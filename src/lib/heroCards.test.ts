import { describe, expect, it } from "vitest";

import type { SeasonAllAmericans } from "@/types/awards";
import type { RosterEntry } from "@/types/roster";
import type { SeasonPlayerLines } from "@/types/seasonStats";

import { cardOrder, heroStatLine, overallChange, playerAwards } from "./heroCards";

const empty: SeasonPlayerLines = { passing: [], rushing: [], receiving: [], defense: [] };

function awards(...names: string[]): SeasonAllAmericans {
  return {
    seasonId: 1,
    team: null,
    lists: [
      {
        scope: "SEC",
        team: "freshman",
        rows: names.map((name, id) => ({ id, position: "WR", name, rank: null, classYear: "FR", redshirted: false })),
      },
    ],
  };
}

describe("heroStatLine", () => {
  it("picks the position's category and works out rates, never storing them", () => {
    const totals = { ...empty, passing: [{ playerId: 1, values: { games: 12, completions: 150, attempts: 200, yards: 2400, tds: 20 } }] };
    expect(heroStatLine({ playerId: 1, position: "QB" }, totals, empty)).toEqual({
      category: "passing",
      basis: "Season totals",
      stats: [
        { label: "PASS YDS", title: "Passing yards", value: 2400, decimals: 0 },
        { label: "PASS TD", title: "Passing touchdowns", value: 20, decimals: 0 },
        { label: "COMP %", title: "Completion percentage", value: 75, decimals: 1 },
      ],
    });
  });

  it("uses summed game lines when no season totals are saved", () => {
    const games = { ...empty, receiving: [{ playerId: 4, values: { games: 1, receptions: 5, yards: 80, tds: 1 } }] };
    const line = heroStatLine({ playerId: 4, position: "WR" }, empty, games);
    expect(line?.basis).toBe("1 game recorded");
    expect(line?.stats.map((s) => s.value)).toEqual([5, 80, 1]);
  });

  it("shows interceptions for defensive backs and sacks for the front seven", () => {
    const values = { games: 10, solo: 30, assists: 12, tacklesForLoss: 6, sacks: 4.5, interceptions: 3 };
    const totals = { ...empty, defense: [{ playerId: 1, values }, { playerId: 2, values }] };
    expect(heroStatLine({ playerId: 1, position: "CB" }, totals, empty)?.stats.map((s) => s.label)).toEqual([
      "TACKLES",
      "INT",
      "TFL",
    ]);
    expect(heroStatLine({ playerId: 2, position: "MIKE" }, totals, empty)?.stats.map((s) => [s.label, s.value])).toEqual([
      ["TACKLES", 42],
      ["TFL", 6],
      ["SACKS", 4.5],
    ]);
  });

  it("falls back to any line for positions without one, and is null when nothing is recorded", () => {
    const totals = { ...empty, rushing: [{ playerId: 3, values: { games: 2, carries: 2, yards: 9, tds: 0 } }] };
    expect(heroStatLine({ playerId: 3, position: "K" }, totals, empty)?.category).toBe("rushing");
    expect(heroStatLine({ playerId: 3, position: "QB" }, totals, empty)).toBeNull();
    expect(heroStatLine({ playerId: 9, position: null }, totals, empty)).toBeNull();
  });
});

describe("playerAwards", () => {
  const players = [
    { playerId: 1, firstName: "Ryan", lastName: "Williams" },
    { playerId: 2, firstName: "J", lastName: "Smith" },
    { playerId: 3, firstName: null, lastName: "Smith" },
    { playerId: 4, firstName: "D'Andre", lastName: "Hill" },
  ];

  it("matches full names, and initials when only one player fits", () => {
    const found = playerAwards(players, awards("Ryan Williams", "DAndre Hill"));
    expect(found.get(1)).toEqual(["SEC Freshman All-American"]);
    expect(found.get(4)).toEqual(["SEC Freshman All-American"]);
  });

  it("gives a name that fits two players to nobody", () => {
    expect(playerAwards(players, awards("Jalen Smith")).size).toBe(0);
  });

  it("ignores names with a different first name", () => {
    expect(playerAwards(players, awards("Ray Williams")).size).toBe(0);
  });
});

describe("overallChange", () => {
  it("says how the overall moved", () => {
    expect(overallChange(84, 80, 2026)).toBe("+4 since 2026");
    expect(overallChange(78, 80, 2026)).toBe("−2 since 2026");
    expect(overallChange(80, 80, 2026)).toBe("Same as 2026");
    expect(overallChange(80, undefined, 2026)).toBeNull();
  });
});

describe("cardOrder", () => {
  const player = (lastName: string, overrides: Partial<RosterEntry>): RosterEntry => ({
    id: 0,
    playerId: 0,
    teamSeasonId: 1,
    jerseyNumber: null,
    classYear: null,
    redshirting: false,
    redshirted: false,
    position: null,
    overall: null,
    nil: null,
    devTrait: null,
    firstName: null,
    lastName,
    ...overrides,
  });
  const players = [
    player("Unknown", {}),
    player("Kicker", { position: "K", classYear: "FR", overall: 75 }),
    player("Backup", { position: "QB", classYear: "SR", overall: 68 }),
    player("Starter", { position: "QB", classYear: "JR", overall: 88 }),
  ];
  const names = (sort: Parameters<typeof cardOrder>[0]) => [...players].sort(cardOrder(sort)).map((p) => p.lastName);

  it("puts the best overall first, and players without one last", () => {
    expect(names("overall")).toEqual(["Starter", "Kicker", "Backup", "Unknown"]);
  });

  it("follows the depth chart for position and goes senior to freshman for class, best overall first within each", () => {
    expect(names("position")).toEqual(["Starter", "Backup", "Kicker", "Unknown"]);
    expect(names("class")).toEqual(["Backup", "Starter", "Kicker", "Unknown"]);
  });

  it("sorts by last name", () => {
    expect(names("name")).toEqual(["Backup", "Kicker", "Starter", "Unknown"]);
  });
});
