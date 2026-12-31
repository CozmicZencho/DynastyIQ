import { describe, expect, it } from "vitest";

import { gamePath, playerFromSearch, playerPath, seasonFromSearch, timelinePath } from "./chartLinks";

describe("chart links", () => {
  it("names games, players and seasons", () => {
    expect(gamePath(12)).toBe("/games/12");
    expect(playerPath(2027, 7)).toBe("/roster?season=2027&player=7");
    expect(timelinePath(2026)).toBe("/timeline?season=2026");
  });

  it("reads a link's season and player, ignoring anything else", () => {
    expect(seasonFromSearch(new URLSearchParams("season=2027&player=7"))).toBe(2027);
    expect(playerFromSearch(new URLSearchParams("season=2027&player=7"))).toBe(7);
    expect(seasonFromSearch(new URLSearchParams(""))).toBeNull();
    expect(seasonFromSearch(new URLSearchParams("season=latest"))).toBeNull();
    expect(playerFromSearch(new URLSearchParams("player=-3"))).toBeNull();
  });
});
