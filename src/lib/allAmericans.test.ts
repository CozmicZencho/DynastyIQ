import { describe, expect, it } from "vitest";

import { ALL_AMERICAN_TEAMS, listLabel, SCOPES } from "./allAmericans";

describe("All-American lists", () => {
  it("names a list by scope and team", () => {
    expect(listLabel("National", "first")).toBe("National 1st Team");
    expect(listLabel("ACC", "preseason_second")).toBe("ACC Preseason 2nd Team");
  });

  it("lists National first and every team in the game's order", () => {
    expect(SCOPES[0]).toBe("National");
    expect(ALL_AMERICAN_TEAMS).toEqual(["first", "second", "freshman", "preseason_first", "preseason_second"]);
  });
});
