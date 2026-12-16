import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { listSeasons } from "@/services/schedule";
import { getTeamEfficiency } from "@/services/teamEfficiency";
import { useDynastyStore } from "@/stores/dynastyStore";
import { maryland, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { EfficiencyMeasure, TeamEfficiency } from "@/types/teamEfficiency";
import { beyondBest, measureText } from "./efficiencyFormat";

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

function measure(key: string, label: string, value: number | null, score: number | null): EfficiencyMeasure {
  return { key, label, description: `${label}.`, unit: "yards", value, score, worst: 5, best: 10, games: 3 };
}

function profile(seasonId: number, games: number, passing: number | null): TeamEfficiency {
  return {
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
    const row = within(screen.getByRole("table")).getByText("Passing efficiency").closest("tr")!;
    expect(within(row).getByText("6.5 yds")).toBeInTheDocument();
    expect(within(row).getByText("30")).toBeInTheDocument();
  });

  it("explains an empty season", async () => {
    vi.mocked(getTeamEfficiency).mockResolvedValue(profile(2, 0, null));
    renderApp("/analytics");
    expect(await screen.findByText(/No box scores recorded for Maryland in 2027 yet/)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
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
