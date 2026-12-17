import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { getNationalRanks, saveNationalRanks } from "@/services/nationalRanks";
import { readNationalRankScreenshots } from "@/services/recognition";
import { listSeasons } from "@/services/schedule";
import { getSeasonTotals } from "@/services/seasonStats";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import { maryland, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { NationalRanks, RecognizedNationalRanks } from "@/types/nationalRanks";
import type { RosterEntry } from "@/types/roster";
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
vi.mock("@/services/seasonStats", () => ({
  getSeasonTotals: vi.fn(),
  saveSeasonTotals: vi.fn(),
  saveSeasonPlayerTotals: vi.fn(),
}));
vi.mock("@/services/nationalRanks", () => ({
  getNationalRanks: vi.fn(),
  saveNationalRanks: vi.fn(),
}));
vi.mock("@/services/recognition", () => ({
  getRecognitionStatus: vi.fn(),
  readScreenshots: vi.fn(),
  readScheduleScreenshots: vi.fn(),
  readSeasonScreenshots: vi.fn(),
  readRosterScreenshots: vi.fn(),
  readNationalRankScreenshots: vi.fn(),
  recordScreenshotImports: vi.fn(),
}));

function entry(playerId: number, firstName: string, lastName: string, position: string): RosterEntry {
  return {
    id: playerId + 100,
    playerId,
    teamSeasonId: 1,
    jerseyNumber: null,
    classYear: null,
    redshirting: false,
    redshirted: false,
    position,
    overall: null,
    nil: null,
    devTrait: null,
    firstName,
    lastName,
  };
}
const roster = [entry(1, "Alex", "Lopez", "QB"), entry(2, "Sean", "Akbar", "MIKE")];
const noLines: SeasonPlayerLines = { passing: [], rushing: [], receiving: [], defense: [] };

const totals: SeasonTotals = {
  seasonId: 2,
  team: maryland,
  stats: {} as SeasonTotals["stats"],
  players: { ...noLines, passing: [{ playerId: 1, values: { yards: 4901 } }] },
  gameTotals: { ...noLines, passing: [{ playerId: 1, values: { yards: 4500 } }] },
  teamGameTotals: {} as SeasonTotals["stats"],
  roster,
  returning: [],
};

function ranks(list: NationalRanks["ranks"]): NationalRanks {
  return { seasonId: 2, team: maryland, ranks: list };
}

const read: RecognizedNationalRanks = {
  screens: [
    {
      name: "defense.png",
      screenType: null,
      imageHash: null,
      problem: null,
      earlierGameIds: [],
      readBefore: false,
      summary: { values: 120, fairlySure: 0, unclear: 0 },
    },
  ],
  stats: ["tackles"],
  ranks: [
    {
      stat: "tackles",
      rank: 4,
      screenName: "S.Akbar",
      position: "MIKE",
      player: { kind: "roster", playerId: 2 },
      value: 126,
      issues: ["No season totals saved to compare with, so check this is your player."],
    },
  ],
  notes: ["Ranks are counted from the top row of each list. If a screenshot didn't start at No. 1, add one that does."],
};

beforeEach(() => {
  vi.clearAllMocks();
  useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
  vi.mocked(listDynasties).mockResolvedValue([summary]);
  vi.mocked(listSeasons).mockResolvedValue(seasons);
  vi.mocked(getSeasonTotals).mockResolvedValue(totals);
});

describe("National leaders tab", () => {
  it("shows your players' national ranks with their season values", async () => {
    vi.mocked(getNationalRanks).mockResolvedValue(ranks([{ playerId: 1, stat: "passing_yards", rank: 4 }]));
    renderApp("/season-stats/leaders");

    const list = await screen.findByRole("list", { name: "Passing yards" });
    expect(within(list).getByText("No. 4")).toBeInTheDocument();
    expect(within(list).getByText("Alex Lopez")).toBeInTheDocument();
    // Season totals win over the recorded games.
    expect(within(list).getByText("4,901")).toBeInTheDocument();
    expect(screen.getByText(/No ranks recorded for passing touchdowns/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "National leaders" })).toHaveAttribute("aria-current", "page");
  });

  it("says when there are no ranks yet", async () => {
    vi.mocked(getNationalRanks).mockResolvedValue(ranks([]));
    renderApp("/season-stats/leaders");
    expect(await screen.findByText(/No national ranks yet/)).toBeInTheDocument();
  });

  it("adds a rank by hand and saves every rank", async () => {
    const user = userEvent.setup();
    vi.mocked(getNationalRanks).mockResolvedValue(ranks([{ playerId: 1, stat: "passing_yards", rank: 4 }]));
    vi.mocked(saveNationalRanks).mockResolvedValue(
      ranks([
        { playerId: 1, stat: "passing_yards", rank: 4 },
        { playerId: 2, stat: "sacks", rank: 12 },
      ]),
    );
    renderApp("/season-stats/leaders");

    await user.click(await screen.findByRole("button", { name: "Edit ranks" }));
    await user.click(screen.getByRole("button", { name: "Add a rank" }));
    await user.selectOptions(screen.getByLabelText("Passing yards rank 2: statistic"), "sacks");
    await user.selectOptions(screen.getByLabelText("Sacks rank 2: player"), "2");
    await user.type(screen.getByLabelText("Sacks rank 2: rank"), "12");
    await user.click(screen.getByRole("button", { name: "Save national ranks" }));

    expect(saveNationalRanks).toHaveBeenCalledWith(2, [
      { playerId: 1, stat: "passing_yards", rank: 4 },
      { playerId: 2, stat: "sacks", rank: 12 },
    ]);
    expect(await screen.findByRole("list", { name: "Sacks" })).toBeInTheDocument();
  });

  it("checks ranks before saving and shows the backend's message by the row", async () => {
    const user = userEvent.setup();
    vi.mocked(getNationalRanks).mockResolvedValue(ranks([{ playerId: 1, stat: "passing_yards", rank: 4 }]));
    renderApp("/season-stats/leaders");

    await user.click(await screen.findByRole("button", { name: "Edit ranks" }));
    const rank = screen.getByLabelText("Passing yards rank 1: rank");
    await user.clear(rank);
    await user.type(rank, "0");
    await user.click(screen.getByRole("button", { name: "Save national ranks" }));
    expect(screen.getByText("Enter a rank from 1 to 999.")).toBeInTheDocument();
    expect(saveNationalRanks).not.toHaveBeenCalled();

    vi.mocked(saveNationalRanks).mockRejectedValue(
      new CommandError("That player is not on the 2027 roster.", "validation", "ranks.0.playerId"),
    );
    await user.clear(rank);
    await user.type(rank, "3");
    await user.click(screen.getByRole("button", { name: "Save national ranks" }));
    expect(await screen.findByText("That player is not on the 2027 roster.")).toBeInTheDocument();
  });

  it("fills the editor from screenshots, replacing only the statistics read", async () => {
    const user = userEvent.setup();
    vi.mocked(getNationalRanks).mockResolvedValue(
      ranks([
        { playerId: 1, stat: "passing_yards", rank: 4 },
        { playerId: 2, stat: "tackles", rank: 30 },
      ]),
    );
    vi.mocked(readNationalRankScreenshots).mockResolvedValue(read);
    vi.mocked(saveNationalRanks).mockResolvedValue(ranks([]));
    renderApp("/season-stats/leaders");

    await user.click(await screen.findByRole("button", { name: "Import" }));
    const file = new File(["x"], "defense.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Screenshots"), file);
    await user.click(screen.getByRole("button", { name: /read 1 screenshot/i }));

    expect(await screen.findByText(/1 list read \(tackles\), with 1 of your players/)).toBeInTheDocument();
    const player = screen.getByLabelText("Tackles rank 2: player");
    expect(player).toHaveValue("2");
    expect(player).toHaveAttribute("data-read", "true");
    expect(player).toHaveAttribute("data-flagged", "true");
    expect(screen.getByText(/check this is your player/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save national ranks" }));
    expect(saveNationalRanks).toHaveBeenCalledWith(2, [
      { playerId: 1, stat: "passing_yards", rank: 4 },
      { playerId: 2, stat: "tackles", rank: 4 },
    ]);
  });
});
