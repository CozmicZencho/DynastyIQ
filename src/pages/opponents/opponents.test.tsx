import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { getOpponentReport, getOpponents } from "@/services/opponents";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, maryland, oregon, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { OpponentMeeting, OpponentReport, Opponents, Series } from "@/types/opponents";

vi.mock("@/services/dynasties", () => ({
  listFbsTeams: vi.fn(),
  listDynasties: vi.fn(),
  startDynasty: vi.fn(),
  selectDynasty: vi.fn(),
  updateDynasty: vi.fn(),
  deleteDynasty: vi.fn(),
}));
vi.mock("@/services/opponents", () => ({ getOpponents: vi.fn(), getOpponentReport: vi.fn() }));

function meeting(gameId: number, year: number, ours: number | null, theirs: number | null): OpponentMeeting {
  return {
    gameId,
    seasonId: year - 2025,
    year,
    week: 1,
    weekLabel: "Week 1",
    team: maryland,
    role: "head_coach",
    location: "home",
    phase: "regular_season",
    name: null,
    teamRank: null,
    opponentRank: null,
    teamScore: ours,
    opponentScore: theirs,
    outcome: ours === null || theirs === null ? null : ours > theirs ? "win" : "loss",
    coached: true,
    hasStats: false,
  };
}

const first = meeting(1, 2026, 10, 24);
const second = meeting(2, 2027, 31, 28);
const next = meeting(3, 2028, null, null);

const byuSeries: Series = {
  record: { wins: 1, losses: 1 },
  pointsFor: 41,
  pointsAgainst: 52,
  streak: { outcome: "win", games: 1 },
  longestWinStreak: 1,
  firstMeeting: first,
  lastMeeting: second,
  nextMeeting: next,
  biggestWin: second,
  biggestLoss: first,
};

const empty: Series = {
  record: { wins: 0, losses: 0 },
  pointsFor: 0,
  pointsAgainst: 0,
  streak: null,
  longestWinStreak: 0,
  firstMeeting: null,
  lastMeeting: null,
  nextMeeting: null,
  biggestWin: null,
  biggestLoss: null,
};

const data: Opponents = {
  rivalries: [
    { name: "Holy War", team: maryland, opponent: byu, opponentName: "BYU", current: true, series: byuSeries },
    { name: "Old Rivalry", team: maryland, opponent: null, opponentName: "Navy", current: true, series: empty },
  ],
  opponents: [
    { opponent: byu, series: byuSeries, meetings: 3, rivalries: ["Holy War"] },
    { opponent: oregon, series: { ...empty, nextMeeting: next }, meetings: 1, rivalries: [] },
  ],
};

const report: OpponentReport = {
  opponent: byu,
  series: byuSeries,
  meetings: [first, second, next],
  bySchool: [{ team: maryland, record: { wins: 1, losses: 1 } }],
  rivalries: [data.rivalries[0]],
  averages: { games: 1, yardsFor: 420, yardsAgainst: 250, turnoverGames: 1, turnoverMargin: 2 },
  scouting: {
    seasonId: 2,
    year: 2027,
    ratings: { overall: 91, offense: 93, defense: 88 },
    players: [
      { name: "C.Henry", classYear: "JR", redshirted: true, redshirting: false, position: "LB", overall: 97 },
    ],
    rosterSize: 70,
  },
};

describe("Opponents page", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("lists rivalries and every opponent with the series", async () => {
    vi.mocked(getOpponents).mockResolvedValue(data);
    renderApp("/opponents");

    const holyWar = await screen.findByRole("listitem", { name: "Holy War" });
    expect(within(holyWar).getByText("1–1")).toBeInTheDocument();
    expect(within(holyWar).getByText("Won 1")).toBeInTheDocument();
    expect(within(holyWar).getByRole("link", { name: "2027 · W 31–28" })).toHaveAttribute("href", "/games/2");
    expect(within(screen.getByRole("listitem", { name: "Old Rivalry" })).getByText("Not played yet.")).toBeInTheDocument();

    const rows = within(screen.getByRole("table", { name: "Opponents" })).getAllByRole("row");
    expect(within(rows[1]).getByRole("link", { name: "BYU" })).toHaveAttribute("href", "/opponents/3");
    expect(rows[1]).toHaveTextContent("Holy War");
    expect(rows[1]).toHaveTextContent(".500");
    expect(rows[1]).toHaveTextContent("2027 · Week 1 · W 31–28");
    expect(rows[2]).toHaveTextContent("Oregon0–0—");
    expect(rows[2]).toHaveTextContent("2028 · Week 1");
    expect(getOpponents).toHaveBeenCalledWith(1);
  });

  it("shows an opponent's report with key games and their scouted roster", async () => {
    vi.mocked(getOpponentReport).mockResolvedValue(report);
    renderApp("/opponents/3");

    expect(await screen.findByRole("heading", { name: "vs BYU" })).toBeInTheDocument();
    expect(getOpponentReport).toHaveBeenCalledWith(1, 3);
    const tiles = screen.getByRole("region", { name: "Series" });
    expect(tiles).toHaveTextContent("Series record1–1.500");
    expect(tiles).toHaveTextContent("Average score20.5–26.0");
    expect(screen.getByText("Biggest win").nextSibling).toHaveTextContent("2027 · Week 1 · W 31–28");
    expect(screen.getByText("Turnover margin per game").nextSibling).toHaveTextContent("+2.0");
    expect(within(screen.getByRole("table", { name: "Meetings" })).getAllByRole("row")).toHaveLength(4);
    const best = screen.getByRole("table", { name: "Best players" });
    expect(best).toHaveTextContent("C.Henry");
    expect(best).toHaveTextContent("JR (RS)");
    expect(screen.getByText("70 players on the saved list.", { exact: false })).toBeInTheDocument();
  });

  it("asks for a roster read when none is saved", async () => {
    vi.mocked(getOpponentReport).mockResolvedValue({ ...report, scouting: null, rivalries: [] });
    renderApp("/opponents/3");
    expect(await screen.findByText(/Read their roster on the Scouting page/)).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Best players" })).not.toBeInTheDocument();
  });
});
