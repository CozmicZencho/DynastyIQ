import { describe, expect, it } from "vitest";

import { byu, fcs, maryland, oregon, team } from "@/test/fixtures";

import { CONFERENCES, NO_CONFERENCE, changeYears, groupByConference } from "./conferences";

describe("conferences", () => {
  it("offers every season of the dynasty and the next one", () => {
    expect(changeYears(2026, 2028)).toEqual([2026, 2027, 2028, 2029]);
    expect(changeYears(2026, null)).toEqual([2026, 2027]);
  });

  it("groups teams by that season's conference, every conference first", () => {
    const montana = team(5, "Montana", "Mountain West");
    const groups = groupByConference(
      [byu, fcs, maryland, montana, oregon],
      [
        { teamId: 2, conference: "Pac-12", moved: true, previous: "Big Ten" },
        { teamId: 5, conference: null, moved: false, previous: null },
      ],
    );
    expect(groups.map((g) => g.name)).toEqual([...CONFERENCES, NO_CONFERENCE, "FCS"]);
    const names = (name: string) => groups.find((g) => g.name === name)!.teams.map((t) => t.team.schoolName);
    expect(names("Big Ten")).toEqual(["Maryland"]);
    expect(names("Pac-12")).toEqual(["Oregon"]);
    expect(names("Big 12")).toEqual(["BYU"]);
    expect(names(NO_CONFERENCE)).toEqual(["Montana"]);
    expect(groups.find((g) => g.name === "FCS")!.open).toBe(false);
  });
});
