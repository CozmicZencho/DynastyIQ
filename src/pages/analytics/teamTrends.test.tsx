import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { listSeasons } from "@/services/schedule";
import { getTeamEfficiency } from "@/services/teamEfficiency";
import { getTeamTrends } from "@/services/teamTrends";
import { useDynastyStore } from "@/stores/dynastyStore";
import { maryland, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { SeasonTrend, TrendValue } from "@/types/teamTrends";
import { hasTrendValues, sourceText, trendRows, trendText } from "./trendsFormat";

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
vi.mock("@/services/teamEfficiency", () => ({ getTeamEfficiency: vi.fn() }));
vi.mock("@/services/teamTrends", () => ({ getTeamTrends: vi.fn() }));

const none: TrendValue = { value: null, games: 0, source: null };
const games = (value: number, n = 2): TrendValue => ({ value, games: n, source: "games" });
const totals = (value: number): TrendValue => ({ value, games: 12, source: "seasonTotals" });

function trend(year: number, values: Partial<SeasonTrend> = {}): SeasonTrend {
  return {
    seasonId: year - 2025,
    year,
    team: maryland,
    wins: 0,
    losses: 0,
    points: none,
    pointsAllowed: none,
    yards: none,
    yardsAllowed: none,
    passYards: none,
    rushYards: none,
    turnoverMargin: none,
    ...values,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
  vi.mocked(listDynasties).mockResolvedValue([summary]);
  vi.mocked(listSeasons).mockResolvedValue(seasons);
  vi.mocked(getTeamEfficiency).mockImplementation(async (id) => ({
    seasonId: id,
    year: id === 1 ? 2026 : 2027,
    team: maryland,
    games: 0,
    measures: [],
    byGame: [],
    typicalYardsPerPlay: 5.8,
    advanced: [],
  }));
});

describe("season trends", () => {
  it("charts each season and lists the values per game", async () => {
    vi.mocked(getTeamTrends).mockResolvedValue({
      seasons: [
        trend(2026, {
          wins: 9,
          losses: 4,
          points: games(31.46),
          pointsAllowed: games(20),
          turnoverMargin: games(-0.5),
        }),
        trend(2027, { points: totals(35), yards: games(412.4), turnoverMargin: totals(0.75) }),
      ],
    });
    renderApp("/analytics");

    const table = await screen.findByRole("table", { name: "Season trends per game" });
    expect(getTeamTrends).toHaveBeenCalledWith(summary.dynasty.id);
    const first = within(table).getByText("2026").closest("tr")!;
    expect(within(first).getByText("9–4")).toBeInTheDocument();
    expect(within(first).getByText("31.5")).toHaveAttribute("title", "From 2 games recorded");
    expect(within(first).getByText("−0.50")).toBeInTheDocument();
    const second = within(table).getByText("2027").closest("tr")!;
    expect(within(second).getByText("35.0")).toHaveAttribute("title", "From the season totals, over 12 games");
    expect(within(second).getAllByLabelText("from the season totals")).toHaveLength(2);
    expect(within(second).getByText("+0.75")).toBeInTheDocument();
    expect(within(second).getByText("412")).toBeInTheDocument();
    expect(screen.getByText("* From the saved season totals.")).toBeInTheDocument();
    expect(await screen.findByRole("figure", { name: "Scoring by season, points per game" })).toBeInTheDocument();
    expect(screen.getByRole("figure", { name: /^Turnover margin by season/ })).toBeInTheDocument();
  });

  it("explains when nothing is recorded yet", async () => {
    vi.mocked(getTeamTrends).mockResolvedValue({ seasons: [trend(2026, { wins: 1 })] });
    renderApp("/analytics");
    expect(await screen.findByText(/Nothing to chart yet/)).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Season trends per game" })).not.toBeInTheDocument();
  });
});

describe("trend formats", () => {
  it("formats values with a sign where asked", () => {
    expect(trendText(31.46, 1)).toBe("31.5");
    expect(trendText(0.5, 2, true)).toBe("+0.50");
    expect(trendText(-0.004, 2, true)).toBe("0.00");
    expect(trendText(-3, 0)).toBe("−3");
    expect(trendText(null, 1)).toBe("—");
  });

  it("says where a value came from and builds chart rows with gaps", () => {
    expect(sourceText(none)).toBe("Nothing recorded");
    expect(sourceText(games(10, 1))).toBe("From 1 game recorded");
    const rows = trendRows([trend(2026, { points: games(28) })]);
    expect(rows[0]).toMatchObject({ year: 2026, points: 28, pointsAllowed: null });
    expect(hasTrendValues([trend(2026)])).toBe(false);
    expect(hasTrendValues([trend(2026, { rushYards: games(150) })])).toBe(true);
  });
});
