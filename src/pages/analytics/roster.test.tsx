import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { getRoster } from "@/services/roster";
import { getSchedule, listSeasons } from "@/services/schedule";
import { getSeasonTotals } from "@/services/seasonStats";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, maryland, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { RosterEntry, SeasonRoster } from "@/types/roster";
import type { Schedule } from "@/types/schedule";
import type { SeasonPlayerLines, SeasonTotals } from "@/types/seasonStats";

vi.mock("@/services/dynasties", () => ({
  listFbsTeams: vi.fn(),
  listDynasties: vi.fn(),
  startDynasty: vi.fn(),
  selectDynasty: vi.fn(),
  updateDynasty: vi.fn(),
  deleteDynasty: vi.fn(),
}));
vi.mock("@/services/schedule", () => ({
  listSeasons: vi.fn(),
  listTeams: vi.fn(),
  getSchedule: vi.fn(),
  saveSchedule: vi.fn(),
  getSeasonCalendar: vi.fn(),
}));
vi.mock("@/services/roster", () => ({
  getRoster: vi.fn(),
  addRosterPlayer: vi.fn(),
  saveRosterEntry: vi.fn(),
  renamePlayer: vi.fn(),
  removeRosterEntry: vi.fn(),
  saveRosterImport: vi.fn(),
}));
vi.mock("@/services/seasonStats", () => ({
  getSeasonTotals: vi.fn(),
  saveSeasonTotals: vi.fn(),
  saveSeasonPlayerTotals: vi.fn(),
}));

function player(playerId: number, lastName: string, overall: number, more: Partial<RosterEntry> = {}): RosterEntry {
  return {
    id: playerId,
    playerId,
    teamSeasonId: 1,
    jerseyNumber: null,
    classYear: "JR",
    redshirting: false,
    redshirted: false,
    position: "QB",
    overall,
    nil: null,
    devTrait: "normal",
    firstName: "Alex",
    lastName,
    ...more,
  };
}

const rosters: Record<number, RosterEntry[]> = {
  1: [player(1, "Lopez", 80, { classYear: "SO" }), player(2, "Old", 85, { classYear: "SR", devTrait: "star" })],
  2: [player(1, "Lopez", 86, { classYear: "JR", devTrait: "star" }), player(3, "New", 66, { classYear: "FR" })],
};

const noLines: SeasonPlayerLines = { passing: [], rushing: [], receiving: [], defense: [] };
const passing: Record<number, number> = { 1: 2000, 2: 3100 };

function totals(seasonId: number): SeasonTotals {
  return {
    seasonId,
    team: maryland,
    stats: {} as SeasonTotals["stats"],
    players: { ...noLines, passing: [{ playerId: 1, values: { yards: passing[seasonId] } }] },
    gameTotals: noLines,
    teamGameTotals: {} as SeasonTotals["stats"],
    roster: rosters[seasonId],
    returning: [],
  };
}

function schedule(seasonId: number): Schedule {
  const season = seasons.find((s) => s.id === seasonId)!;
  const scores = seasonId === 1 ? [10, 20, 30] : [35, 42];
  return {
    season,
    team: maryland,
    role: "head_coach",
    wins: scores.length,
    losses: 0,
    weeks: scores.map((teamScore, i) => ({
      week: i + 1,
      label: `Week ${i + 1}`,
      kind: "regular_season",
      game: {
        id: seasonId * 10 + i,
        opponent: byu,
        location: "home",
        phase: "regular_season",
        name: null,
        teamRank: null,
        opponentRank: null,
        teamScore,
        opponentScore: 7,
        outcome: "win",
        simulated: false,
        conferenceGame: false,
        hasStats: false,
        hasPeriodScores: false,
        coached: true,
      },
    })),
  } as Schedule;
}

beforeEach(() => {
  vi.clearAllMocks();
  useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
  vi.mocked(listDynasties).mockResolvedValue([summary]);
  vi.mocked(listSeasons).mockResolvedValue(seasons);
  vi.mocked(getRoster).mockImplementation(
    async (id) =>
      ({ season: seasons.find((s) => s.id === id)!, team: maryland, players: rosters[id], returning: [], ratings: { overall: null, offense: null, defense: null } }) as SeasonRoster,
  );
  vi.mocked(getSeasonTotals).mockImplementation(async (id) => totals(id));
  vi.mocked(getSchedule).mockImplementation(async (id) => schedule(id));
});

describe("roster analytics", () => {
  it("charts the roster, its changes, leaders, career totals and consistency", async () => {
    renderApp("/analytics/roster");

    const nav = await screen.findByRole("navigation", { name: "Analytics" });
    expect(within(nav).getByRole("link", { name: "Roster" })).toHaveAttribute("aria-current", "page");

    // 2027, the latest season.
    expect(await screen.findByRole("figure", { name: "Overall ratings, 2027" })).toBeInTheDocument();
    expect(screen.getByText("2 rated players, average overall 76.0.")).toBeInTheDocument();
    const traits = screen.getByRole("table", { name: "Development traits, 2027, table" });
    expect(within(traits).getAllByRole("row").map((r) => r.textContent)).toEqual(["Star150%", "Normal150%"]);

    expect(screen.getByText(/Last year: 2, Seniors out: -1, Others out: 0, Freshmen in: 1, Others in: 0, This year: 2/)).toBeInTheDocument();
    const changes = screen.getByRole("table", { name: "Overall changes from 2026 to 2027" });
    expect(within(changes).getByRole("row", { name: /Alex Lopez/ })).toHaveTextContent("8086+6");

    expect(screen.getByRole("figure", { name: "Passing yards leaders, 2027" })).toBeInTheDocument();

    const career = screen.getByRole("table", { name: "Alex Lopez, career passing yards" });
    expect(within(career).getAllByRole("row").map((r) => r.textContent)).toEqual([
      "SeasonCareer total",
      "20262,000",
      "20275,100",
    ]);

    const spread = screen.getByRole("table", { name: "Points scored per game by season, table" });
    expect(within(spread).getByRole("row", { name: /2026/ })).toHaveTextContent("2026310203015–25");
    await userEvent.selectOptions(screen.getByLabelText("Points"), "allowed");
    expect(screen.getByRole("table", { name: "Points allowed per game by season, table" })).toBeInTheDocument();
  });

  it("says when there's no earlier roster to compare with", async () => {
    vi.mocked(listSeasons).mockResolvedValue([seasons[0]]);
    renderApp("/analytics/roster");
    expect(await screen.findByText("There's no roster from the season before 2026 to compare with.")).toBeInTheDocument();
  });
});
