import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { listSeasons } from "@/services/schedule";
import { getTeamEfficiency } from "@/services/teamEfficiency";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, maryland, oregon, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { AdvancedMeasure, EfficiencyMeasure, GameEfficiency, TeamEfficiency } from "@/types/teamEfficiency";
import { advancedEdge, advancedEdgeText, advancedText, beyondBest, measureText } from "./efficiencyFormat";
import { quadrant, resultText, shortWeek } from "./gameFormat";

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
vi.mock("@/services/teamTrends", () => ({ getTeamTrends: vi.fn().mockResolvedValue({ seasons: [] }) }));

function measure(key: string, label: string, value: number | null, score: number | null): EfficiencyMeasure {
  return { key, label, description: `${label}.`, unit: "yards", value, score, worst: 5, best: 10, games: 3 };
}

function game(week: number, scores: [number, number] | null, ypp: number | null, allowed: number | null): GameEfficiency {
  return {
    gameId: week,
    week,
    weekLabel: `Week ${week}`,
    opponent: week === 1 ? byu : oregon,
    teamScore: scores?.[0] ?? null,
    opponentScore: scores?.[1] ?? null,
    yardsPerPlay: ypp,
    yardsPerPlayAllowed: allowed,
    measures: [
      measure("passing", "Passing efficiency", 9, 80),
      measure("rushing", "Rushing efficiency", null, null),
    ],
  };
}

function advanced(
  key: string,
  unit: AdvancedMeasure["unit"],
  value: number | null,
  allowed: number | null,
  higherIsBetter: boolean | null = true,
): AdvancedMeasure {
  const group = key === "tempo" ? "possession" : "scoring";
  return { key, group, label: key, description: `${key}.`, unit, higherIsBetter, value, games: 4, allowed, allowedGames: 3 };
}

function profile(seasonId: number, games: number, passing: number | null, byGame: GameEfficiency[] = []): TeamEfficiency {
  return {
    typicalYardsPerPlay: 5.8,
    advanced: [
      advanced("Points per play", "hundredths", 0.512, 0.31),
      advanced("Yards per point", "tenths", 14.2, 12, false),
      advanced("tempo", "hundredths", 2.5, 2.2, null),
    ],
    byGame,
    seasonId,
    year: seasonId === 1 ? 2026 : 2027,
    team: maryland,
    games,
    measures: [
      measure("passing", "Passing efficiency", passing, passing === null ? null : Math.min(100, (passing - 5) * 20)),
      measure("rushing", "Rushing efficiency", null, null),
    ],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
  vi.mocked(listDynasties).mockResolvedValue([summary]);
  vi.mocked(listSeasons).mockResolvedValue(seasons);
});

describe("team efficiency profile", () => {
  it("shows the latest season's measures and compares with another season", async () => {
    vi.mocked(getTeamEfficiency).mockImplementation(async (id) => (id === 2 ? profile(2, 3, 8) : profile(1, 13, 6.5)));
    renderApp("/analytics");

    const table = await screen.findByRole("table", { name: "Team efficiency measures, 2027" });
    expect(screen.getByText("Maryland, 2027: 3 games with a box score.")).toBeInTheDocument();
    expect(await screen.findByRole("figure", { name: "Team efficiency profile, 2027" })).toBeInTheDocument();
    const passing = within(table).getByText("Passing efficiency").closest("tr")!;
    expect(within(passing).getByText("8.0 yds")).toBeInTheDocument();
    expect(within(passing).getByText("60")).toBeInTheDocument();
    const rushing = within(table).getByText("Rushing efficiency").closest("tr")!;
    expect(within(rushing).getAllByText("—")).toHaveLength(2);

    await userEvent.selectOptions(screen.getByLabelText("Compare with"), "1");
    const compared = await screen.findByRole("columnheader", { name: "2026" });
    expect(compared).toBeInTheDocument();
    expect(getTeamEfficiency).toHaveBeenCalledWith(1);
    const row = within(screen.getByRole("table", { name: "Team efficiency measures, 2027" })).getByText("Passing efficiency").closest("tr")!;
    expect(within(row).getByText("6.5 yds")).toBeInTheDocument();
    expect(within(row).getByText("30")).toBeInTheDocument();
  });

  it("explains an empty season", async () => {
    vi.mocked(getTeamEfficiency).mockResolvedValue(profile(2, 0, null));
    renderApp("/analytics");
    expect(await screen.findByText(/No box scores recorded for Maryland in 2027 yet/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText("Advanced efficiency")).not.toBeInTheDocument();
  });

  it("lists the advanced measures beside the opponents', with the edge", async () => {
    vi.mocked(getTeamEfficiency).mockResolvedValue(profile(2, 4, 8));
    renderApp("/analytics");
    const table = await screen.findByRole("table", { name: "Advanced efficiency, 2027" });
    expect(within(table).getByRole("row", { name: /^Points per play/ })).toHaveTextContent(
      "0.51 (the edge)4 games0.313 games+0.20",
    );
    // Fewer yards per point is better, so the opponents have this edge.
    expect(within(table).getByRole("row", { name: /^Yards per point/ })).toHaveTextContent("14.24 games12.0 (the edge)3 games−2.2");
    expect(within(table).getByRole("row", { name: /^tempo/ })).toHaveTextContent("2.504 games2.203 games—");
    expect(within(table).getByRole("columnheader", { name: "Possession" })).toBeInTheDocument();
  });
});

describe("advanced formats", () => {
  it("writes values and the edge in the team's favor", () => {
    expect(advancedText(0.4567, "hundredths")).toBe("0.46");
    expect(advancedText(38.6, "percent")).toBe("39%");
    expect(advancedText(null, "tenths")).toBe("—");
    const third = advanced("x", "percent", 41, 45);
    expect([advancedEdge(third), advancedEdgeText(third)]).toEqual(["opponents", "−4 pts"]);
    const even = advanced("x", "tenths", 12.02, 11.98);
    expect([advancedEdge(even), advancedEdgeText(even)]).toEqual([null, "Even"]);
    expect(advancedEdgeText(advanced("x", "tenths", 12, null))).toBe("—");
  });
});

describe("measureText", () => {
  it("formats each unit", () => {
    expect(measureText(7.44, "yards")).toBe("7.4 yds");
    expect(measureText(42.06, "percent")).toBe("42.1%");
    expect(measureText(0.75, "perGame")).toBe("+0.8");
    expect(measureText(-1.25, "perGame")).toBe("−1.3");
    expect(measureText(0, "perGame")).toBe("0.0");
    expect(measureText(null, "percent")).toBe("—");
    expect(measureText(152.34, "rating")).toBe("152.3");
    expect(measureText(0.236, "rate")).toBe("0.24");
  });
});

describe("beyondBest", () => {
  it("marks values past the end that scores 100, whichever way the scale runs", () => {
    expect(beyondBest({ value: 12.7, worst: 5, best: 10 })).toBe(true);
    expect(beyondBest({ value: 10, worst: 5, best: 10 })).toBe(false);
    expect(beyondBest({ value: 2.1, worst: 6.5, best: 2.5 })).toBe(true);
    expect(beyondBest({ value: 3, worst: 6.5, best: 2.5 })).toBe(false);
    expect(beyondBest({ value: null, worst: 5, best: 10 })).toBe(false);
  });
});

it("stars a value past the top of the scale in the table", async () => {
  vi.mocked(getTeamEfficiency).mockResolvedValue(profile(2, 3, 12.7));
  renderApp("/analytics");
  const table = await screen.findByRole("table", { name: "Team efficiency measures, 2027" });
  const passing = within(table).getByText("Passing efficiency").closest("tr")!;
  expect(within(passing).getByLabelText("Past the top of the scale")).toBeInTheDocument();
  expect(within(passing).getByText("100")).toBeInTheDocument();
  const rushing = within(table).getByText("Rushing efficiency").closest("tr")!;
  expect(within(rushing).queryByLabelText("Past the top of the scale")).not.toBeInTheDocument();
});

describe("game charts", () => {
  it("lists each game's yards per play and scores it week by week", async () => {
    const byGame = [game(1, [31, 10], 7.2, 4.1), game(2, [17, 24], 4.9, 6.6)];
    vi.mocked(getTeamEfficiency).mockResolvedValue(profile(2, 2, 8, byGame));
    renderApp("/analytics");

    expect(await screen.findByRole("figure", { name: "Offense and defense by game, 2027" })).toBeInTheDocument();
    const games = screen.getByRole("table", { name: "Yards per play by game, 2027" });
    const first = within(games).getByText("BYU").closest("tr")!;
    expect(within(first).getByText("W 31–10")).toBeInTheDocument();
    expect(within(first).getByText("7.2")).toBeInTheDocument();
    expect(within(first).getByText("Dominant")).toBeInTheDocument();
    const second = within(games).getByText("Oregon").closest("tr")!;
    expect(within(second).getByText("Struggle")).toBeInTheDocument();
    expect(within(first).getByRole("link", { name: "BYU" })).toHaveAttribute("href", "/games/1");

    const heatmap = screen.getByRole("table", { name: "Weekly performance scores, 2027" });
    expect(within(heatmap).getByRole("columnheader", { name: /W1/ })).toBeInTheDocument();
    expect(within(heatmap).getByRole("link", { name: /W1/ })).toHaveAttribute("href", "/games/1");
    const passing = within(heatmap).getByRole("rowheader", { name: "Passing efficiency" }).closest("tr")!;
    expect(within(passing).getAllByText("80")).toHaveLength(2);
    const rushing = within(heatmap).getByRole("rowheader", { name: "Rushing efficiency" }).closest("tr")!;
    expect(within(rushing).getAllByText("—")).toHaveLength(2);
  });

  it("says when a game can't be plotted, and hides the cards without games", async () => {
    vi.mocked(getTeamEfficiency).mockResolvedValue(profile(2, 2, 8, [game(1, [31, 10], 7.2, 4.1), game(2, null, 5, null)]));
    renderApp("/analytics");
    expect(await screen.findByText("1 game isn't plotted: it needs yards per play for both teams.")).toBeInTheDocument();
    const games = screen.getByRole("table", { name: "Yards per play by game, 2027" });
    expect(within(within(games).getByText("Oregon").closest("tr")!).getByText("Not plotted")).toBeInTheDocument();
  });

  it("shows no game cards for a season without box scores", async () => {
    vi.mocked(getTeamEfficiency).mockResolvedValue(profile(2, 3, 8));
    renderApp("/analytics");
    await screen.findByRole("table", { name: "Team efficiency measures, 2027" });
    expect(screen.queryByRole("table", { name: /Weekly performance/ })).not.toBeInTheDocument();
  });
});

describe("game formats", () => {
  it("shortens week labels and writes results", () => {
    expect(shortWeek("Week 3")).toBe("W3");
    expect(shortWeek("Conference Championship")).toBe("CCG");
    expect(shortWeek("Bowl Week 2")).toBe("Bowl 2");
    expect(resultText(game(1, [17, 24], null, null))).toBe("L 17–24");
    expect(resultText(game(1, null, null, null))).toBe("—");
  });

  it("puts a game in a quadrant against the typical team, counting the line as good", () => {
    expect(quadrant(game(1, null, 5.8, 5.8), 5.8)).toBe("dominant");
    expect(quadrant(game(1, null, 4, 4), 5.8)).toBe("defensiveBattle");
    expect(quadrant(game(1, null, 7, 7), 5.8)).toBe("shootout");
    expect(quadrant(game(1, null, 4, 7), 5.8)).toBe("struggle");
    expect(quadrant(game(1, null, 4, null), 5.8)).toBeNull();
  });
});
