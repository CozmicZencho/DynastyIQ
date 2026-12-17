import { describe, expect, it } from "vitest";

import { byu, fcs, maryland } from "@/test/fixtures";
import type { CoachingSeason, PostseasonGame } from "@/types/career";
import type { SeasonTrend, TrendValue } from "@/types/teamTrends";
import { rankSeasons, trophies } from "./seasonRankings";

function season(seasonId: number, wins: number, losses: number, more: Partial<CoachingSeason> = {}): CoachingSeason {
  return {
    seasonId,
    year: 2025 + seasonId,
    team: maryland,
    role: "head_coach",
    record: { wins, losses },
    conferenceRecord: { wins: 0, losses: 0 },
    finalRank: null,
    conferenceTitle: false,
    nationalTitle: false,
    leftDuringSeason: false,
    ...more,
  };
}

const value = (v: number | null): TrendValue => ({ value: v, games: 12, source: v === null ? null : "games" });

function trend(seasonId: number, points: number | null, allowed: number | null): SeasonTrend {
  const none = value(null);
  return {
    seasonId,
    year: 2025 + seasonId,
    team: maryland,
    wins: 0,
    losses: 0,
    points: value(points),
    pointsAllowed: value(allowed),
    yards: none,
    yardsAllowed: none,
    passYards: none,
    rushYards: none,
    turnoverMargin: none,
  };
}

describe("rankSeasons", () => {
  it("scores winning, final rank, margin and titles out of 100", () => {
    const best = season(1, 12, 0, {
      finalRank: { teamSeasonId: 1, poll: "ap", moment: "final", rank: 1 },
      conferenceTitle: true,
      nationalTitle: true,
    });
    const [top] = rankSeasons([best], [trend(1, 45, 10)]);
    expect(top.score).toBe(100);
    expect(top.marginPerGame).toBe(35);

    const middling = rankSeasons([season(2, 6, 6, { finalRank: { teamSeasonId: 2, poll: "ap", moment: "final", rank: 25 } })], [trend(2, 28, 21)]);
    // 20 for winning half, 0.8 for No. 25, a +7 margin scores 10.
    expect(middling[0].parts).toEqual({ winning: 20, finalRank: 0.8, margin: 10, titles: 0 });
    expect(middling[0].score).toBe(30.8);
  });

  it("orders best first, shares ranks on a tie, and leaves out seasons with no games", () => {
    const ranked = rankSeasons(
      [season(1, 6, 6), season(2, 9, 3), season(3, 6, 6), season(4, 0, 0)],
      [],
    );
    expect(ranked.map((r) => [r.season.year, r.rank, r.score])).toEqual([
      [2027, 1, 30],
      [2026, 2, 20],
      [2028, 2, 20],
    ]);
    expect(ranked[0].marginPerGame).toBeNull();
  });
});

describe("trophies", () => {
  const game = (gameId: number, year: number, phase: PostseasonGame["phase"], name: string | null, won = true): PostseasonGame => ({
    gameId,
    year,
    team: maryland,
    role: "head_coach",
    phase,
    name,
    opponent: gameId === 3 ? fcs : byu,
    teamRank: null,
    opponentRank: null,
    teamScore: won ? 31 : 10,
    opponentScore: won ? 24 : 20,
    outcome: won ? "win" : "loss",
  });

  it("lists titles and bowl wins, newest first, linked to the games that won them", () => {
    const list = trophies(
      [season(1, 11, 2, { conferenceTitle: true }), season(2, 14, 1, { nationalTitle: true, conferenceTitle: true })],
      [
        game(1, 2026, "conference_championship", "Big Ten Championship"),
        game(2, 2026, "bowl", "Rose Bowl", false),
        game(3, 2026, "bowl", "Citrus Bowl"),
        game(4, 2027, "playoff", null),
        game(5, 2027, "playoff", "National Championship"),
      ],
    );
    expect(list.map((t) => [t.year, t.kind, t.title, t.detail, t.gameId])).toEqual([
      [2027, "national", "National championship", "Beat BYU 31–24", 5],
      [2027, "conference", "Big Ten championship", null, null],
      [2026, "conference", "Big Ten championship", "Beat BYU 31–24", 1],
      [2026, "bowl", "Citrus Bowl", "Beat the FCS opponent 31–24", 3],
    ]);
  });
});
