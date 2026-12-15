import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { readSeasonScreenshots } from "@/services/recognition";
import { listSeasons } from "@/services/schedule";
import { getSeasonTotals, saveSeasonTotals } from "@/services/seasonStats";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import { maryland, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { RecognizedSeasonTotals } from "@/types/recognition";
import type { SeasonTotals, TeamSeasonStats } from "@/types/seasonStats";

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
vi.mock("@/services/seasonStats", () => ({ getSeasonTotals: vi.fn(), saveSeasonTotals: vi.fn() }));
vi.mock("@/services/recognition", () => ({
  getRecognitionStatus: vi.fn(),
  readScreenshots: vi.fn(),
  readScheduleScreenshots: vi.fn(),
  readSeasonScreenshots: vi.fn(),
  recordScreenshotImports: vi.fn(),
}));

const empty: TeamSeasonStats = {
  games: null,
  points: null,
  totalYards: null,
  passYards: null,
  passTds: null,
  rushYards: null,
  rushTds: null,
  firstDowns: null,
  pointsAllowed: null,
  yardsAllowed: null,
  passYardsAllowed: null,
  rushYardsAllowed: null,
  sacks: null,
  interceptionsThrown: null,
  fumblesLost: null,
  interceptions: null,
  fumblesRecovered: null,
};

function totals(stats: Partial<TeamSeasonStats> = {}, seasonId = 2): SeasonTotals {
  return { seasonId, team: maryland, stats: { ...empty, ...stats } };
}

const read: RecognizedSeasonTotals = {
  screens: [
    {
      name: "offense.png",
      screenType: null,
      imageHash: "a".repeat(64),
      problem: null,
      earlierGameIds: [],
      readBefore: false,
      summary: { values: 6, fairlySure: 1, unclear: 0 },
    },
    {
      name: "defense.png",
      screenType: null,
      imageHash: "b".repeat(64),
      problem:
        "Maryland's row isn't on this screenshot. Scroll the table until it shows, then take the screenshot again.",
      earlierGameIds: [],
      readBefore: false,
      summary: null,
    },
  ],
  stats: { games: 11, points: 739, totalYards: 6234, interceptions: 10, fumblesRecovered: 6, fumblesLost: 0 },
  confidence: { games: 0.99, points: 0.95, totalYards: 0.99, interceptions: 1, fumblesRecovered: 1, fumblesLost: 0.62 },
  issues: [
    { field: "fumblesLost", message: "Turnovers: FUM LOST: not read clearly: '0'." },
    {
      field: null,
      message: "Turnovers: Takeaways should be interceptions plus fumbles recovered (17 shown, 16 added up).",
    },
  ],
};

describe("season stats", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
    vi.mocked(listSeasons).mockResolvedValue(seasons);
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("shows the saved totals with per-game values", async () => {
    vi.mocked(getSeasonTotals).mockResolvedValue(totals({ games: 10, points: 400, interceptions: 8 }));
    renderApp("/season-stats");

    expect(await screen.findByLabelText("Points")).toHaveValue("400");
    expect(getSeasonTotals).toHaveBeenCalledWith(2);
    expect(screen.getByText("40.0 per game")).toBeInTheDocument();
    expect(screen.getByLabelText("Interceptions")).toHaveValue("8");
  });

  it("fills the form from the national tables for review and saves on Save", async () => {
    const user = userEvent.setup();
    vi.mocked(getSeasonTotals).mockResolvedValue(totals());
    vi.mocked(readSeasonScreenshots).mockResolvedValue(read);
    vi.mocked(saveSeasonTotals).mockResolvedValue(totals(read.stats));
    renderApp("/season-stats");

    const file = new File(["png"], "offense.png", { type: "image/png" });
    await user.upload(await screen.findByLabelText("Screenshots"), file);
    await user.click(screen.getByRole("button", { name: "Read 1 screenshot" }));

    expect(readSeasonScreenshots).toHaveBeenCalledWith(2, [file]);
    expect(
      await screen.findByText(
        "6 values read. They are tinted gold below; check them against the screenshots, then save.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Maryland's row isn't on this screenshot/)).toBeInTheDocument();
    const points = screen.getByLabelText("Points");
    expect(points).toHaveValue("739");
    expect(points).toHaveAttribute("data-read", "true");
    expect(points).toHaveAttribute("data-unsure", "true");
    expect(screen.getByLabelText("Fumbles lost")).toHaveAttribute("data-flagged", "true");
    expect(screen.getByLabelText("Fumbles lost")).not.toHaveAttribute("data-unsure");
    expect(screen.getByRole("list", { name: "Values to check" })).toHaveTextContent("17 shown, 16 added up");
    // Interceptions thrown wasn't read, so there is no margin to work out yet.
    expect(screen.queryByText(/Turnover margin/)).toBeNull();
    await user.type(screen.getByLabelText("Interceptions thrown"), "5");
    expect(screen.getByText("Turnover margin: +11")).toBeInTheDocument();
    expect(saveSeasonTotals).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Save season totals" }));
    expect(saveSeasonTotals).toHaveBeenCalledWith(2, {
      ...empty,
      games: 11,
      points: 739,
      totalYards: 6234,
      interceptions: 10,
      fumblesRecovered: 6,
      fumblesLost: 0,
      interceptionsThrown: 5,
    });
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    expect(screen.getByLabelText("Points")).not.toHaveAttribute("data-read");
  });

  it("puts the backend's message on its field", async () => {
    const user = userEvent.setup();
    vi.mocked(getSeasonTotals).mockResolvedValue(totals());
    vi.mocked(saveSeasonTotals).mockRejectedValue(
      new CommandError("Games played must be between 0 and 20.", "validation", "games"),
    );
    renderApp("/season-stats");

    await user.type(await screen.findByLabelText("Games played"), "30");
    await user.click(screen.getByRole("button", { name: "Save season totals" }));
    expect(await screen.findByText("Games played must be between 0 and 20.")).toBeInTheDocument();
    expect(screen.getByLabelText("Games played")).toHaveAttribute("aria-invalid", "true");
  });

  it("catches values that aren't whole numbers before saving", async () => {
    const user = userEvent.setup();
    vi.mocked(getSeasonTotals).mockResolvedValue(totals());
    renderApp("/season-stats");

    await user.type(await screen.findByLabelText("Sacks"), "4.5");
    await user.click(screen.getByRole("button", { name: "Save season totals" }));
    expect(screen.getByText("Enter a whole number.")).toBeInTheDocument();
    expect(saveSeasonTotals).not.toHaveBeenCalled();
    // Thousands separators are fine.
    await user.clear(screen.getByLabelText("Sacks"));
    await user.type(screen.getByLabelText("Total yards"), "6,234");
    vi.mocked(saveSeasonTotals).mockResolvedValue(totals({ totalYards: 6234 }));
    await user.click(screen.getByRole("button", { name: "Save season totals" }));
    expect(vi.mocked(saveSeasonTotals).mock.calls[0][1].totalYards).toBe(6234);
  });

  it("says so when the coach had no team that season", async () => {
    vi.mocked(getSeasonTotals).mockResolvedValue({ seasonId: 2, team: null, stats: empty });
    renderApp("/season-stats");
    expect(await screen.findByText(/Your coach had no team in 2027/)).toBeInTheDocument();
    expect(within(document.body).queryByRole("form")).toBeNull();
  });
});
