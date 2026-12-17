import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { readSeasonScreenshots } from "@/services/recognition";
import { listSeasons } from "@/services/schedule";
import { getSeasonTotals, saveSeasonPlayerTotals, saveSeasonTotals } from "@/services/seasonStats";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import { maryland, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { RecognizedLine, RecognizedSeasonTotals } from "@/types/recognition";
import type { RosterEntry } from "@/types/roster";
import type { SeasonPlayerLines, SeasonTotals, TeamSeasonStats } from "@/types/seasonStats";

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
vi.mock("@/services/recognition", () => ({
  getRecognitionStatus: vi.fn(),
  readScreenshots: vi.fn(),
  readScheduleScreenshots: vi.fn(),
  readSeasonScreenshots: vi.fn(),
  readRosterScreenshots: vi.fn(),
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

const noLines: SeasonPlayerLines = { passing: [], rushing: [], receiving: [], defense: [] };
const noReadLines: RecognizedSeasonTotals["players"] = { passing: [], rushing: [], receiving: [], defense: [] };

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
const roster = [entry(1, "Alex", "Lopez", "QB"), entry(2, "Darius", "Key", "FS")];

function totals(stats: Partial<TeamSeasonStats> = {}, seasonId = 2, more: Partial<SeasonTotals> = {}): SeasonTotals {
  return {
    seasonId,
    team: maryland,
    stats: { ...empty, ...stats },
    players: noLines,
    gameTotals: noLines,
    teamGameTotals: empty,
    roster,
    returning: [],
    ...more,
  };
}

function readLine(screenName: string, playerId: number | null, values: RecognizedLine["values"]): RecognizedLine {
  return {
    screenName,
    player: playerId === null ? { kind: "none" } : { kind: "roster", playerId },
    values,
    issues: [],
    confidence: Object.fromEntries(Object.keys(values).map((k) => [k, 0.99])),
  };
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
  players: noReadLines,
};

async function openImport(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Import" }));
}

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
    await user.click(await screen.findByRole("button", { name: "Import" }));
    await user.upload(screen.getByLabelText("Screenshots"), file);
    await user.click(screen.getByRole("button", { name: "Read 1 screenshot" }));

    expect(readSeasonScreenshots).toHaveBeenCalledWith(2, [file]);
    expect(
      await screen.findByText(
        "6 team values read. They are tinted gold below; check them against the screenshots, then save.",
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
    vi.mocked(getSeasonTotals).mockResolvedValue(totals({}, 2, { team: null, roster: [] }));
    renderApp("/season-stats");
    expect(await screen.findByText(/Your coach had no team in 2027/)).toBeInTheDocument();
    expect(within(document.body).queryByRole("form")).toBeNull();
  });

  it("fills player totals from the season player tables and saves them on their own Save", async () => {
    const user = userEvent.setup();
    vi.mocked(getSeasonTotals).mockResolvedValue(totals());
    const lopez = readLine("A.Lopez", 1, {
      games: 11,
      completions: 145,
      attempts: 193,
      yards: 2822,
      tds: 36,
      interceptions: 4,
    });
    lopez.issues = [{ field: "yards", message: "YARDS: not read clearly: '2,822'." }];
    const playersRead: RecognizedSeasonTotals = {
      screens: [{ ...read.screens[0], name: "passing.png" }],
      stats: {},
      confidence: {},
      issues: [],
      players: {
        ...noReadLines,
        passing: [lopez, readLine("V.Clausen", null, { games: 0, attempts: 0 })],
        defense: [readLine("D.Key", 2, { games: 11, solo: 44, assists: 39, sacks: 0.5 })],
      },
    };
    vi.mocked(readSeasonScreenshots).mockResolvedValue(playersRead);
    vi.mocked(saveSeasonPlayerTotals).mockResolvedValue(totals());
    renderApp("/season-stats");

    await user.upload(
      (await openImport(user), screen.getByLabelText("Screenshots")),
      new File(["png"], "passing.png", { type: "image/png" }),
    );
    await user.click(screen.getByRole("button", { name: "Read 1 screenshot" }));

    expect(await screen.findByText(/3 player rows read/)).toBeInTheDocument();
    const yards = screen.getByLabelText("Alex Lopez Yards");
    expect(yards).toHaveValue("2822");
    expect(yards).toHaveAttribute("data-flagged", "true");
    expect(screen.getByLabelText("Alex Lopez Completions")).toHaveAttribute("data-read", "true");
    // Calculated columns are worked out: 145 of 193 is 75.1%.
    expect(within(screen.getByRole("region", { name: "Passing" })).getByText("75.1")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Defense" })).getByText("83")).toBeInTheDocument();
    expect(screen.getByText(/No player on the 2027 roster fits/)).toBeInTheDocument();
    // The team totals weren't read.
    expect(screen.getByLabelText("Points")).not.toHaveAttribute("data-read");

    // The unmatched row needs a player; take it out and save.
    await user.click(screen.getByRole("button", { name: "Save player totals" }));
    expect(screen.getByText("Choose a player.")).toBeInTheDocument();
    expect(saveSeasonPlayerTotals).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Remove Passing row 2 from passing" }));
    await user.click(screen.getByRole("button", { name: "Save player totals" }));
    const sent = vi.mocked(saveSeasonPlayerTotals).mock.calls[0][1];
    expect(sent.passing).toEqual([
      {
        playerId: 1,
        values: { games: 11, completions: 145, attempts: 193, yards: 2822, tds: 36, interceptions: 4 },
      },
    ]);
    expect(sent.defense[0].values).toMatchObject({ solo: 44, assists: 39, sacks: 0.5, interceptions: null });
    expect(saveSeasonTotals).not.toHaveBeenCalled();
  });

  it("compares player totals with the recorded games", async () => {
    vi.mocked(getSeasonTotals).mockResolvedValue(
      totals({}, 2, {
        players: { ...noLines, rushing: [{ playerId: 1, values: { games: 11, carries: 45, yards: 435, tds: 7 } }] },
        gameTotals: { ...noLines, rushing: [{ playerId: 1, values: { games: 10, carries: 40, yards: 400, tds: 7 } }] },
      }),
    );
    renderApp("/season-stats");

    expect(await screen.findByLabelText("Alex Lopez Carries")).toHaveValue("45");
    expect(screen.getByText("The 10 games recorded add up to 40 carries, 400 yards, 7 TD.")).toBeInTheDocument();
  });

  it("shows what the recorded games add up to where nothing is saved", async () => {
    vi.mocked(getSeasonTotals).mockResolvedValue(
      totals({ passYards: 3410 }, 2, {
        teamGameTotals: { ...empty, games: 4, points: 140, passYards: 1200 },
        gameTotals: { ...noLines, receiving: [{ playerId: 2, values: { games: 4, receptions: 12, yards: 180, tds: 2 } }] },
      }),
    );
    renderApp("/season-stats");

    // Empty boxes show the games' sum, which isn't a value to save.
    const points = await screen.findByLabelText("Points");
    expect(points).toHaveValue("");
    expect(points).toHaveAttribute("placeholder", "140");
    expect(points).toHaveAccessibleDescription("Recorded games add up to 140.");
    // A saved total keeps its value, with the games so far beside it.
    expect(screen.getByLabelText("Passing yards")).toHaveValue("3410");
    expect(screen.getByText("Recorded games: 1,200")).toBeInTheDocument();
    expect(screen.getByLabelText("First downs")).not.toHaveAttribute("placeholder");

    const fromGames = screen.getByRole("table", { name: "Receiving from recorded games" });
    expect(within(fromGames).getByRole("row", { name: /Darius Key/ })).toHaveTextContent("Darius Key412 180".replace(" ", "") );
  });

  it("puts the backend's message on the player row it names", async () => {
    const user = userEvent.setup();
    vi.mocked(getSeasonTotals).mockResolvedValue(
      totals({}, 2, { players: { ...noLines, defense: [{ playerId: 2, values: { sacks: 1.25 } }] } }),
    );
    vi.mocked(saveSeasonPlayerTotals).mockRejectedValue(
      new CommandError("Sacks come in whole and half sacks, like 1.5.", "validation", "defense.0.sacks"),
    );
    renderApp("/season-stats");

    await user.click(await screen.findByRole("button", { name: "Save player totals" }));
    expect(await screen.findByText("Sacks come in whole and half sacks, like 1.5.")).toBeInTheDocument();
    expect(screen.getByLabelText("Darius Key Sacks")).toHaveAttribute("aria-invalid", "true");
  });
});
