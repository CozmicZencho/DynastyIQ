import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { getPlayerProfiles } from "@/services/playerProfiles";
import { listSeasons } from "@/services/schedule";
import { getSeasonTotals } from "@/services/seasonStats";
import { useDynastyStore } from "@/stores/dynastyStore";
import { maryland, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { PlayerMeasure, PlayerProfile, PlayerProfiles } from "@/types/playerProfiles";
import type { SeasonPlayerLines, SeasonTotals } from "@/types/seasonStats";
import { defaultPlayer, playerBasis } from "./PlayerAnalyticsPage";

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
vi.mock("@/services/playerProfiles", () => ({ getPlayerProfiles: vi.fn() }));
vi.mock("@/services/teamEfficiency", () => ({ getTeamEfficiency: vi.fn() }));
vi.mock("@/services/seasonStats", () => ({
  getSeasonTotals: vi.fn(),
  saveSeasonTotals: vi.fn(),
  saveSeasonPlayerTotals: vi.fn(),
}));
vi.mock("@/services/teamTrends", () => ({ getTeamTrends: vi.fn().mockResolvedValue({ seasons: [] }) }));

function measure(key: string, label: string, value: number | null, fromSeasonTotals = false): PlayerMeasure {
  return {
    key,
    label,
    description: `${label}.`,
    unit: "yards",
    value,
    score: value === null ? null : Math.min(100, (value - 5) * 20),
    worst: 5,
    best: 10,
    games: fromSeasonTotals ? 0 : 3,
    fromSeasonTotals,
  };
}

function player(playerId: number, lastName: string, position: string | null, volume: number, ypa: number): PlayerProfile {
  return {
    playerId,
    firstName: "Alex",
    lastName,
    position,
    volume,
    measures: [measure("yardsPerAttempt", "Yards per attempt", ypa, playerId === 1), measure("tdRate", "TD rate", null)],
  };
}

function profiles(overrides: Partial<PlayerProfiles> = {}): PlayerProfiles {
  return {
    seasonId: 2,
    year: 2027,
    team: maryland,
    quarterbacks: [player(2, "Runner", "HB", 60, 6), player(1, "Lopez", "QB", 40, 11)],
    runningBacks: [],
    receivers: [],
    ...overrides,
  };
}

const noLines: SeasonPlayerLines = { passing: [], rushing: [], receiving: [], defense: [] };

function totals(seasonId: number, players: Partial<SeasonPlayerLines>, gameTotals: Partial<SeasonPlayerLines> = {}): SeasonTotals {
  const empty = Object.fromEntries(
    ["games", "points", "totalYards", "passYards", "passTds", "rushYards", "rushTds", "firstDowns", "pointsAllowed",
      "yardsAllowed", "passYardsAllowed", "rushYardsAllowed", "sacks", "interceptionsThrown", "fumblesLost",
      "interceptions", "fumblesRecovered"].map((k) => [k, null]),
  ) as unknown as SeasonTotals["stats"];
  return {
    seasonId,
    team: maryland,
    stats: empty,
    players: { ...noLines, ...players },
    gameTotals: { ...noLines, ...gameTotals },
    teamGameTotals: empty,
    roster: [
      { id: 1, playerId: 1, teamSeasonId: seasonId, jerseyNumber: 7, classYear: "JR", redshirting: false, redshirted: false,
        position: "HB", overall: 85, nil: null, devTrait: null, firstName: "Alex", lastName: "Runner" },
      { id: 2, playerId: 2, teamSeasonId: seasonId, jerseyNumber: 4, classYear: "SR", redshirting: false, redshirted: false,
        position: "WR", overall: 82, nil: null, devTrait: null, firstName: "Sam", lastName: "Catcher" },
    ],
    returning: [],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
  vi.mocked(listDynasties).mockResolvedValue([summary]);
  vi.mocked(listSeasons).mockResolvedValue(seasons);
  vi.mocked(getSeasonTotals).mockImplementation(async (id) => totals(id, {}));
});

describe("player profiles", () => {
  it("opens on the busiest player at the position and compares with another", async () => {
    vi.mocked(getPlayerProfiles).mockResolvedValue(profiles());
    renderApp("/analytics/players");

    const table = await screen.findByRole("table", { name: "Quarterback measures, Alex Lopez, 2027" });
    const row = within(table).getByRole("row", { name: /Yards per attempt/ });
    // Past the top of the scale: a star, and the season totals named as the source.
    expect(within(row).getByLabelText("Past the top of the scale")).toBeInTheDocument();
    expect(row).toHaveTextContent("11.0 yds");
    expect(row).toHaveTextContent("Season totals.");
    expect(await screen.findByRole("figure", { name: "Quarterback profile, Alex Lopez, 2027" })).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Compare with"), "Alex Runner, HB (60 attempts)");
    const compared = screen.getByRole("table", { name: "Quarterback measures, Alex Lopez, 2027" });
    expect(within(compared).getByRole("columnheader", { name: "Alex Runner" })).toBeInTheDocument();
    expect(within(compared).getByRole("row", { name: /Yards per attempt/ })).toHaveTextContent("6.0 yds");

    // Nothing recorded for the other cards.
    expect(screen.getByText(/No rushing recorded for Maryland in 2027 yet/)).toBeInTheDocument();
    expect(screen.getByText(/No receiving recorded for Maryland in 2027 yet/)).toBeInTheDocument();
  });

  it("is reached from the Analytics page's Players tab", async () => {
    vi.mocked(getPlayerProfiles).mockResolvedValue(profiles());
    renderApp("/analytics/players");
    const nav = await screen.findByRole("navigation", { name: "Analytics" });
    expect(within(nav).getByRole("link", { name: "Players" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Team" })).toHaveAttribute("href", "/analytics");
  });

  it("says when the coach had no team", async () => {
    vi.mocked(getPlayerProfiles).mockResolvedValue(profiles({ team: null, quarterbacks: [] }));
    renderApp("/analytics/players");
    expect(await screen.findByText("The coach had no team in 2027.")).toBeInTheDocument();
  });
});

describe("player dependency", () => {
  it("shows each player's share of yards and touchdowns, and shares season by season", async () => {
    vi.mocked(getPlayerProfiles).mockResolvedValue(profiles());
    vi.mocked(getSeasonTotals).mockImplementation(async (id) =>
      id === 2
        ? totals(2, {
            rushing: [{ playerId: 1, values: { yards: 900, tds: 9 } }],
            receiving: [
              { playerId: 2, values: { yards: 600, tds: 1 } },
              { playerId: 1, values: { yards: 0, tds: 0 } },
            ],
          })
        : totals(1, {}, { receiving: [{ playerId: 2, values: { games: 3, yards: 200, tds: 2 } }] }),
    );
    renderApp("/analytics/players");

    const table = await screen.findByRole("table", { name: "Player shares of yards and touchdowns, 2027" });
    const cells = (name: RegExp) =>
      within(within(table).getByRole("row", { name })).getAllByRole("cell").map((cell) => cell.textContent);
    // Rush, Rec, Yards, Share, TD, Share.
    expect(cells(/Alex Runner/)).toEqual(["900", "0", "900", "60%", "9", "90%"]);
    expect(cells(/Sam Catcher/)).toEqual(["0", "600", "600", "40%", "1", "10%"]);
    expect(screen.getByText("Alex Runner, 60%")).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText("Share of"), "tds");
    expect(screen.getByText("Alex Runner, 90%")).toBeInTheDocument();

    const history = screen.getByRole("table", { name: "Share of touchdowns by season, top players of the dynasty" });
    expect(within(history).getByRole("row", { name: /Sam Catcher/ })).toHaveTextContent("100%10%");
    expect(within(history).getByRole("row", { name: /Alex Runner/ })).toHaveTextContent("–90%");
  });

  it("says when no rushing or receiving is recorded", async () => {
    vi.mocked(getPlayerProfiles).mockResolvedValue(profiles());
    renderApp("/analytics/players");
    expect(await screen.findByText(/No rushing or receiving recorded in 2027 yet/)).toBeInTheDocument();
  });
});

describe("defaultPlayer", () => {
  it("prefers the card's positions, then the busiest player", () => {
    const list = [player(2, "Runner", "HB", 60, 6), player(1, "Lopez", "QB", 40, 8)];
    expect(defaultPlayer(list, ["QB"])?.playerId).toBe(1);
    expect(defaultPlayer(list, ["WR"])?.playerId).toBe(2);
    expect(defaultPlayer([], ["QB"])).toBeNull();
  });
});

describe("playerBasis", () => {
  it("names season totals or counts the games", () => {
    expect(playerBasis(measure("a", "A", 1, true))).toBe("Season totals.");
    expect(playerBasis({ ...measure("a", "A", 1), games: 1 })).toBe("1 game.");
    expect(playerBasis(measure("a", "A", 1))).toBe("3 games.");
  });
});
