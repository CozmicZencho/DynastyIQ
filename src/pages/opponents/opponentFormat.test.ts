import { describe, expect, it } from "vitest";

import { averageScore, signed, streakText } from "./opponentFormat";

describe("opponent formats", () => {
  it("describes streaks", () => {
    expect(streakText(null)).toBe("—");
    expect(streakText({ outcome: "win", games: 3 })).toBe("Won 3");
    expect(streakText({ outcome: "loss", games: 1 })).toBe("Lost 1");
  });

  it("averages points over counted games", () => {
    const series = {
      record: { wins: 1, losses: 1 },
      pointsFor: 55,
      pointsAgainst: 40,
      streak: null,
      longestWinStreak: 1,
      firstMeeting: null,
      lastMeeting: null,
      nextMeeting: null,
      biggestWin: null,
      biggestLoss: null,
    };
    expect(averageScore(series)).toBe("27.5–20.0");
    expect(averageScore({ ...series, record: { wins: 0, losses: 0 } })).toBe("—");
  });

  it("signs margins", () => {
    expect(signed(1.5)).toBe("+1.5");
    expect(signed(-0.5)).toBe("−0.5");
    expect(signed(0)).toBe("0.0");
    expect(signed(null)).toBe("—");
  });
});
