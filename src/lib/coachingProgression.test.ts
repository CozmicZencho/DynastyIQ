import { describe, expect, it } from "vitest";

import { maryland, oregon } from "@/test/fixtures";
import type { CoachingSeason } from "@/types/career";
import { finalRankText, pctText, progression, trendText } from "./coachingProgression";

function season(
  seasonId: number,
  year: number,
  wins: number,
  losses: number,
  overrides: Partial<CoachingSeason> = {},
): CoachingSeason {
  return {
    seasonId,
    year,
    team: maryland,
    role: "head_coach",
    record: { wins, losses },
    conferenceRecord: { wins: 0, losses: 0 },
    finalRank: null,
    conferenceTitle: false,
    nationalTitle: false,
    leftDuringSeason: false,
    ...overrides,
  };
}

describe("progression", () => {
  const points = progression([
    season(1, 2026, 6, 6),
    season(2, 2027, 3, 2, { leftDuringSeason: true }),
    season(2, 2027, 4, 1, { team: oregon, finalRank: { teamSeasonId: 5, poll: "ap", moment: "final", rank: 9 } }),
    season(3, 2028, 0, 0, { team: oregon, finalRank: { teamSeasonId: 6, poll: "ap", moment: "final", rank: null } }),
  ]);

  it("keeps a running career record and marks new jobs", () => {
    expect(points.map((p) => [p.career.wins, p.career.losses])).toEqual([
      [6, 6],
      [9, 8],
      [13, 9],
      [13, 9],
    ]);
    expect(points.map((p) => p.newJob)).toEqual([true, false, true, false]);
    expect(Math.round(points[2].careerWinPct!)).toBe(59);
    expect(points[3].winPct).toBeNull();
  });

  it("names a year with two jobs by school, and keys each point apart", () => {
    expect(points.map((p) => p.label)).toEqual(["2026", "2027 Maryland", "2027 Oregon", "2028"]);
    expect(new Set(points.map((p) => p.key)).size).toBe(4);
  });

  it("writes final ranks and percentages", () => {
    expect(points.map(finalRankText)).toEqual(["—", "—", "No. 9", "Unranked"]);
    expect(pctText(points[2].winPct)).toBe("80%");
    expect(pctText(null)).toBe("—");
  });

  it("sums up the change from the first season played to the last", () => {
    expect(trendText(points)).toBe("Up 30 points since 2026");
    expect(trendText(points.slice(0, 1))).toBeNull();
    expect(trendText(progression([season(1, 2026, 5, 5), season(2, 2027, 6, 6)]))).toBe("Level with 2026");
  });
});
