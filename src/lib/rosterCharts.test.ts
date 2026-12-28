import { describe, expect, it } from "vitest";

import { maryland } from "@/test/fixtures";
import type { RosterEntry } from "@/types/roster";
import type { Schedule, ScheduleWeek } from "@/types/schedule";
import type { SeasonPlayerLines, SeasonTotals } from "@/types/seasonStats";
import {
  careerTotals,
  devTraits,
  LEADER_STATS,
  leaders,
  overallBins,
  overallChanges,
  rosterWaterfall,
  scoreSpread,
} from "./rosterCharts";

function p(playerId: number, overall: number | null, more: Partial<RosterEntry> = {}): RosterEntry {
  return {
    id: playerId,
    playerId,
    teamSeasonId: 1,
    jerseyNumber: null,
    classYear: "JR",
    redshirting: false,
    redshirted: false,
    position: "WR",
    overall,
    nil: null,
    devTrait: null,
    firstName: "Alex",
    lastName: `P${playerId}`,
    ...more,
  };
}

const noLines: SeasonPlayerLines = { passing: [], rushing: [], receiving: [], defense: [] };
function totals(players: Partial<SeasonPlayerLines>, gameTotals: Partial<SeasonPlayerLines> = {}): SeasonTotals {
  return {
    seasonId: 1,
    team: maryland,
    stats: {} as SeasonTotals["stats"],
    players: { ...noLines, ...players },
    gameTotals: { ...noLines, ...gameTotals },
    teamGameTotals: {} as SeasonTotals["stats"],
    roster: [p(1, 80), p(2, 75)],
    returning: [],
  };
}
const stat = (key: string) => LEADER_STATS.find((s) => s.key === key)!;

describe("roster charts", () => {
  it("bins overalls by five, keeping empty bins between", () => {
    expect(overallBins([p(1, 71), p(2, 74), p(3, 86), p(4, null)])).toEqual([
      { label: "70–74", low: 70, count: 2 },
      { label: "75–79", low: 75, count: 0 },
      { label: "80–84", low: 80, count: 0 },
      { label: "85–89", low: 85, count: 1 },
    ]);
    expect(overallBins([p(1, null)])).toEqual([]);
  });

  it("counts dev traits best first, leaving out traits nobody has", () => {
    const slices = devTraits([p(1, 80, { devTrait: "star" }), p(2, 70, { devTrait: "normal" }), p(3, 70, { devTrait: "normal" }), p(4, 70)]);
    expect(slices.map((s) => [s.label, s.count, Math.round(s.share * 100)])).toEqual([
      ["Star", 1, 33],
      ["Normal", 2, 67],
    ]);
  });

  it("walks last season's roster to this season's", () => {
    const last = [p(1, 80, { classYear: "SR" }), p(2, 70), p(3, 70)];
    const now = [p(2, 74), p(4, 60, { classYear: "FR" }), p(5, 72, { classYear: "SO" }), p(6, 61, { classYear: "FR" })];
    expect(rosterWaterfall(last, now).map((s) => [s.label, s.change, s.from, s.to])).toEqual([
      ["Last year", 3, 0, 3],
      ["Seniors out", -1, 3, 2],
      ["Others out", -1, 2, 1],
      ["Freshmen in", 2, 1, 3],
      ["Others in", 1, 3, 4],
      ["This year", 4, 0, 4],
    ]);
    expect(overallChanges(last, now).map((c) => [c.playerId, c.before, c.after])).toEqual([[2, 70, 74]]);
  });

  it("ranks leaders from saved totals, else game lines", () => {
    const saved = totals({ rushing: [{ playerId: 1, values: { yards: 300 } }, { playerId: 2, values: { yards: 900 } }] });
    expect(leaders(saved, stat("rushYards")).map((l) => [l.name, l.value])).toEqual([
      ["Alex P2", 900],
      ["Alex P1", 300],
    ]);
    const games = totals({}, { defense: [], receiving: [{ playerId: 1, values: { receptions: 4 } }] });
    expect(leaders(games, stat("receptions"))).toEqual([{ playerId: 1, name: "Alex P1", value: 4 }]);
    expect(leaders(games, stat("tackles"))).toEqual([]);
  });

  it("runs career totals season by season", () => {
    const first = totals({ passing: [{ playerId: 1, values: { yards: 2000 } }] });
    const second = totals({ passing: [{ playerId: 1, values: { yards: 3000 } }, { playerId: 2, values: { yards: 100 } }] });
    const series = careerTotals([{ year: 2027, totals: second }, { year: 2026, totals: first }], stat("passYards"));
    expect(series.map((s) => [s.name, s.career, [...s.totals]])).toEqual([
      ["Alex P1", 5000, [[2026, 2000], [2027, 5000]]],
      ["Alex P2", 100, [[2027, 100]]],
    ]);
  });

  it("spreads a season's coached scores into a box", () => {
    const week = (i: number, teamScore: number | null, coached = true): ScheduleWeek => ({
      week: i,
      label: `Week ${i}`,
      kind: "regular_season",
      game: {
        id: i,
        opponent: maryland,
        location: "home",
        phase: "regular_season",
        name: null,
        teamRank: null,
        opponentRank: null,
        teamScore,
        opponentScore: 10,
        outcome: teamScore === null ? null : "win",
        simulated: false,
        conferenceGame: false,
        hasStats: false,
        hasPeriodScores: false,
        coached,
      },
    });
    const schedule = {
      season: { id: 1, dynastyId: 1, year: 2026, dynastyYear: 1, hasWeek15: true },
      weeks: [week(1, 10), week(2, 20), week(3, 30), week(4, 40), week(5, 50), week(6, null), week(7, 99, false)],
    } as Schedule;
    expect(scoreSpread([schedule], "scored")).toEqual([{ year: 2026, games: 5, min: 10, q1: 20, median: 30, q3: 40, max: 50 }]);
    expect(scoreSpread([schedule], "allowed")[0].median).toBe(10);
  });
});
