import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getCareerDashboard } from "@/services/career";
import { listDynasties } from "@/services/dynasties";
import { getPlayerProfiles } from "@/services/playerProfiles";
import { listSeasons } from "@/services/schedule";
import { getOffensiveIdentity } from "@/services/situations";
import { getTeamEfficiency } from "@/services/teamEfficiency";
import { getTeamTrends } from "@/services/teamTrends";
import { useDynastyStore } from "@/stores/dynastyStore";
import { coach, maryland, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { CareerDashboard, CoachingSeason } from "@/types/career";
import type { PlayerProfile, PlayerProfiles } from "@/types/playerProfiles";
import type { TeamEfficiency } from "@/types/teamEfficiency";
import type { SeasonTrend } from "@/types/teamTrends";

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
vi.mock("@/services/career", () => ({
  getCareer: vi.fn(),
  advanceSeason: vi.fn(),
  getSeasonDeletion: vi.fn(),
  deleteSeason: vi.fn(),
  recordNewJob: vi.fn(),
  leaveJob: vi.fn(),
  undoJobChange: vi.fn(),
  getDynastyOverview: vi.fn(),
  getCareerDashboard: vi.fn(),
}));
vi.mock("@/services/playerProfiles", () => ({ getPlayerProfiles: vi.fn() }));
vi.mock("@/services/teamEfficiency", () => ({ getTeamEfficiency: vi.fn() }));
vi.mock("@/services/teamTrends", () => ({ getTeamTrends: vi.fn() }));
vi.mock("@/services/situations", () => ({ getSituations: vi.fn(), getOffensiveIdentity: vi.fn() }));

function coaching(seasonId: number, year: number, wins: number, losses: number): CoachingSeason {
  return {
    seasonId,
    year,
    team: maryland,
    role: "head_coach",
    record: { wins, losses },
    conferenceRecord: { wins: 6, losses: 3 },
    finalRank: null,
    conferenceTitle: false,
    nationalTitle: false,
    leftDuringSeason: false,
  };
}

function trend(seasonId: number, year: number, points: number): SeasonTrend {
  const v = (value: number | null) => ({ value, games: 12, source: value === null ? null : ("games" as const) });
  return {
    seasonId,
    year,
    team: maryland,
    wins: 0,
    losses: 0,
    points: v(points),
    pointsAllowed: v(20),
    yards: v(null),
    yardsAllowed: v(null),
    passYards: v(null),
    rushYards: v(null),
    turnoverMargin: v(null),
  };
}

function efficiency(seasonId: number, year: number, games: number): TeamEfficiency {
  return {
    seasonId,
    year,
    team: maryland,
    games,
    measures: [
      {
        key: "passing",
        label: "Passing efficiency",
        description: "Passing yards per attempt.",
        unit: "yards",
        value: games === 0 ? null : 7 + seasonId,
        score: games === 0 ? null : 50,
        worst: 5,
        best: 10,
        games,
      },
    ],
    byGame: [],
    typicalYardsPerPlay: 5.8,
    advanced: [],
  };
}

function qb(playerId: number, lastName: string, volume: number, ypa: number): PlayerProfile {
  return {
    playerId,
    firstName: "Alex",
    lastName,
    position: "QB",
    volume,
    measures: [
      {
        key: "yardsPerAttempt",
        label: "Yards per attempt",
        description: "Passing yards per pass attempt.",
        unit: "yards",
        value: ypa,
        score: 50,
        worst: 5,
        best: 10,
        games: 3,
        fromSeasonTotals: false,
      },
    ],
  };
}

function profiles(seasonId: number, year: number, quarterbacks: PlayerProfile[]): PlayerProfiles {
  return { seasonId, year, team: maryland, quarterbacks, runningBacks: [], receivers: [] };
}

const dashboard = {
  coach,
  seasons: [coaching(1, 2026, 7, 5), coaching(2, 2027, 11, 2)],
} as unknown as CareerDashboard;

beforeEach(() => {
  vi.clearAllMocks();
  useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
  vi.mocked(listDynasties).mockResolvedValue([summary]);
  vi.mocked(listSeasons).mockResolvedValue(seasons);
  vi.mocked(getCareerDashboard).mockResolvedValue(dashboard);
  vi.mocked(getTeamTrends).mockResolvedValue({ seasons: [trend(1, 2026, 24), trend(2, 2027, 31.5)] });
  vi.mocked(getOffensiveIdentity).mockResolvedValue({ seasons: [], runFirstShare: 55, passFirstShare: 45 });
  vi.mocked(getTeamEfficiency).mockImplementation(async (id) => efficiency(id, id === 1 ? 2026 : 2027, 4));
  vi.mocked(getPlayerProfiles).mockImplementation(async (id) =>
    id === 2
      ? profiles(2, 2027, [qb(1, "Lopez", 300, 8.4), qb(3, "Backup", 40, 6)])
      : profiles(1, 2026, [qb(1, "Lopez", 250, 7.1)]),
  );
});

describe("compare tab", () => {
  it("puts the latest season beside the one before, with the change", async () => {
    renderApp("/analytics/compare");
    const table = await screen.findByRole("table", { name: "2027 compared with 2026" });
    const row = (name: string) => within(table).getByRole("row", { name: new RegExp(`^${name}`) });
    expect(row("Record")).toHaveTextContent("11–2 (better)7–5+.263");
    expect(row("Points scored")).toHaveTextContent("31.5 (better)24.0+7.5");
    expect(row("Passing efficiency")).toHaveTextContent("9.0 (better)8.0+1.0");
    expect(row("Total yards")).toHaveTextContent("——");
    expect(await screen.findByRole("figure", { name: "Team efficiency profile, 2027 against 2026" })).toBeInTheDocument();

    // Picking the other season for the first column swaps the two.
    await userEvent.selectOptions(screen.getByLabelText("Season"), "2026");
    expect(await screen.findByRole("table", { name: "2026 compared with 2027" })).toBeInTheDocument();
    expect(screen.getByLabelText("Against")).toHaveValue("2");
  });

  it("compares a player with the same player the season before, or another player", async () => {
    renderApp("/analytics/compare");
    const table = await screen.findByRole("table", {
      name: "Quarterback measures, Alex Lopez, 2027 against Alex Lopez, 2026",
    });
    expect(within(table).getByRole("row", { name: /Yards per attempt/ })).toHaveTextContent("8.4 yds");
    expect(within(table).getByRole("row", { name: /Yards per attempt/ })).toHaveTextContent("7.1 yds");

    await userEvent.selectOptions(screen.getByLabelText("Against season"), "2027");
    await userEvent.selectOptions(screen.getByLabelText("Against, quarterback"), "Alex Backup, QB (40 attempts)");
    expect(
      screen.getByRole("table", { name: "Quarterback measures, Alex Lopez, 2027 against Alex Backup, 2027" }),
    ).toBeInTheDocument();
    // The first player is not offered again in the same season.
    expect(within(screen.getByLabelText("Against, quarterback")).queryByText(/Lopez/)).not.toBeInTheDocument();
  });

  it("says when a category has nothing recorded", async () => {
    renderApp("/analytics/compare");
    await screen.findByRole("table", { name: /Quarterback measures/ });
    await userEvent.selectOptions(screen.getByLabelText("Profile"), "runningBacks");
    expect(await screen.findByText(/No rushing recorded in 2027 yet/)).toBeInTheDocument();
  });

  it("is reached from the Analytics tabs and waits for a second season to compare seasons", async () => {
    vi.mocked(listSeasons).mockResolvedValue([seasons[0]]);
    vi.mocked(getPlayerProfiles).mockResolvedValue(profiles(1, 2026, [qb(1, "Lopez", 250, 7.1)]));
    renderApp("/analytics/compare");
    const nav = await screen.findByRole("navigation", { name: "Analytics" });
    expect(within(nav).getByRole("link", { name: "Compare" })).toHaveAttribute("aria-current", "page");
    expect(await screen.findByText(/Seasons are compared once the dynasty has two/)).toBeInTheDocument();
    expect(await screen.findByRole("table", { name: "Quarterback measures, Alex Lopez, 2026" })).toBeInTheDocument();
  });
});
