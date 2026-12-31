import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  deleteAllAmericanList,
  getAllAmericans,
  getPlayerAwards,
  saveAllAmericanList,
  savePlayerAwards,
} from "@/services/awards";
import { listDynasties } from "@/services/dynasties";
import { readAllAmericanScreenshots } from "@/services/recognition";
import { getRoster } from "@/services/roster";
import { listSeasons } from "@/services/schedule";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import { maryland, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { AllAmerican, RecognizedAllAmericans, SeasonAllAmericans, SeasonPlayerAwards } from "@/types/awards";
import type { RosterEntry, SeasonRoster } from "@/types/roster";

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
vi.mock("@/services/recognition", () => ({
  getRecognitionStatus: vi.fn(),
  readScreenshots: vi.fn(),
  readScheduleScreenshots: vi.fn(),
  readSeasonScreenshots: vi.fn(),
  readRosterScreenshots: vi.fn(),
  readAllAmericanScreenshots: vi.fn(),
  recordScreenshotImports: vi.fn(),
}));
vi.mock("@/services/roster", () => ({
  getRoster: vi.fn(),
  addRosterPlayer: vi.fn(),
  saveRosterEntry: vi.fn(),
  renamePlayer: vi.fn(),
  removeRosterEntry: vi.fn(),
  saveRosterImport: vi.fn(),
}));
vi.mock("@/services/awards", () => ({
  getAllAmericans: vi.fn(),
  saveAllAmericanList: vi.fn(),
  deleteAllAmericanList: vi.fn(),
  getPlayerAwards: vi.fn(),
  savePlayerAwards: vi.fn(),
}));

function row(id: number, position: string, name: string): AllAmerican {
  return { id, position, name, rank: 1, classYear: "SR", redshirted: true };
}

const empty: SeasonAllAmericans = { seasonId: 2, team: maryland, lists: [] };
const saved: SeasonAllAmericans = {
  seasonId: 2,
  team: maryland,
  lists: [
    {
      scope: "National",
      team: "first",
      rows: [row(1, "QB", "Alex Lopez"), { ...row(2, "WR", "Storm Turbin"), rank: null, redshirted: false }],
    },
    { scope: "ACC", team: "freshman", rows: [row(3, "HB", "Lester Boren")] },
  ],
};

function player(playerId: number, firstName: string, lastName: string, position: string): RosterEntry {
  return {
    id: playerId,
    playerId,
    teamSeasonId: 2,
    jerseyNumber: null,
    classYear: "SR",
    redshirting: false,
    redshirted: false,
    position,
    overall: 90,
    nil: null,
    devTrait: null,
    firstName,
    lastName,
  };
}

const roster: SeasonRoster = {
  season: seasons[1],
  team: maryland,
  players: [player(7, "Alex", "Lopez", "QB"), player(8, "Storm", "Turbin", "WR")],
  returning: [],
  ratings: { overall: null, offense: null, defense: null },
};
const noAwards: SeasonPlayerAwards = { seasonId: 2, team: maryland, awards: [] };

describe("awards", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
    vi.mocked(listSeasons).mockResolvedValue(seasons);
    vi.mocked(getPlayerAwards).mockResolvedValue(noAwards);
    vi.mocked(getRoster).mockResolvedValue(roster);
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("shows the season's lists of your players", async () => {
    vi.mocked(getAllAmericans).mockResolvedValue(saved);
    renderApp("/awards");

    const national = await screen.findByRole("table", { name: "National 1st Team" });
    const rows = within(national).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("QBAlex Lopez1SR (RS)");
    expect(rows[2]).toHaveTextContent("WRStorm Turbin—SR");
    expect(screen.getByRole("table", { name: "ACC Freshman" })).toBeInTheDocument();

    vi.mocked(deleteAllAmericanList).mockResolvedValue({ ...saved, lists: [saved.lists[0]] });
    await userEvent.click(screen.getByRole("button", { name: "Delete ACC Freshman" }));
    expect(deleteAllAmericanList).toHaveBeenCalledWith(2, "ACC", "freshman");
    expect(await screen.findByRole("table", { name: "National 1st Team" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "ACC Freshman" })).not.toBeInTheDocument();
  });

  it("has nothing to record in a season without a team", async () => {
    vi.mocked(getAllAmericans).mockResolvedValue({ seasonId: 2, team: null, lists: [] });
    renderApp("/awards");
    expect(await screen.findByText(/The coach had no team in 2027/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Import" })).not.toBeInTheDocument();
  });

  it("reads lists from screenshots for review and saves each one", async () => {
    const user = userEvent.setup();
    const read: RecognizedAllAmericans = {
      screens: [
        {
          name: "aa.png",
          screenType: null,
          imageHash: null,
          problem: null,
          earlierGameIds: [],
          readBefore: false,
          summary: { values: 10, fairlySure: 1, unclear: 1 },
        },
      ],
      lists: [
        {
          scope: "National",
          scopeShown: "NATIONAL",
          team: "first",
          rows: [
            {
              row: { position: "QB", name: "Alex Lopez", rank: 1, classYear: "FR", redshirted: true },
              schoolShown: "Maryland",
              schoolUnmatched: false,
              confidence: { position: 1, name: 1, school: 0.95, rank: 0.95, classYear: 1 },
              issues: [],
            },
            {
              row: { position: "RT", name: "Tim Hutton", rank: 1, classYear: "SR", redshirted: true },
              schoolShown: "Mryland",
              schoolUnmatched: true,
              confidence: { name: 1 },
              issues: [
                {
                  field: null,
                  message: 'The school "Mryland" didn\'t match a team. Remove this player unless they play for Maryland.',
                },
              ],
            },
            {
              row: { position: "C", name: "", rank: 1, classYear: "SR", redshirted: false },
              schoolShown: "Maryland",
              schoolUnmatched: false,
              confidence: {},
              issues: [],
            },
          ],
          issues: ["aa.png: 9 players from other schools left out; only Maryland's players are kept."],
        },
      ],
    };
    vi.mocked(getAllAmericans).mockResolvedValue(empty);
    vi.mocked(readAllAmericanScreenshots).mockResolvedValue(read);
    vi.mocked(saveAllAmericanList)
      .mockRejectedValueOnce(new CommandError("Enter the player's name.", "validation", "rows.2.name"))
      .mockResolvedValue(saved);
    renderApp("/awards");

    const file = new File(["png"], "aa.png", { type: "image/png" });
    await user.click(await screen.findByRole("button", { name: "Import" }));
    await user.upload(screen.getByLabelText("Screenshots"), file);
    await user.click(screen.getByRole("button", { name: "Read 1 screenshot" }));
    expect(readAllAmericanScreenshots).toHaveBeenCalledWith(2, [file]);
    expect(
      await screen.findByText("1 list with 3 of your players read. Check them below, then save each list."),
    ).toBeInTheDocument();

    const review = screen.getByRole("table", { name: "National 1st Team read from screenshots" });
    expect(screen.getByLabelText("List scope")).toHaveValue("National");
    expect(screen.getByLabelText("List team")).toHaveValue("first");
    expect(within(review).getByLabelText("Alex Lopez rank")).toHaveAttribute("data-unsure", "true");
    expect(within(review).getByLabelText("Tim Hutton name")).toHaveAttribute("data-flagged", "true");
    expect(within(review).getByText(/"Mryland" didn't match a team/)).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "List notes" })).toHaveTextContent("9 players from other schools left out");

    await user.click(screen.getByRole("button", { name: "Save list" }));
    expect(await within(review).findByText("Enter the player's name.")).toBeInTheDocument();
    expect(within(review).getByLabelText("Row 3 name")).toHaveAttribute("aria-invalid", "true");

    await user.click(within(review).getByRole("button", { name: "Remove Row 3" }));
    await user.click(screen.getByRole("button", { name: "Save list" }));
    expect(saveAllAmericanList).toHaveBeenLastCalledWith({
      seasonId: 2,
      scope: "National",
      team: "first",
      rows: [
        { position: "QB", name: "Alex Lopez", rank: 1, classYear: "FR", redshirted: true },
        { position: "RT", name: "Tim Hutton", rank: 1, classYear: "SR", redshirted: true },
      ],
    });
    expect(await screen.findByRole("table", { name: "National 1st Team" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "National 1st Team read from screenshots" })).not.toBeInTheDocument();
  });

  it("adds a list by hand", async () => {
    const user = userEvent.setup();
    vi.mocked(getAllAmericans).mockResolvedValue(empty);
    vi.mocked(saveAllAmericanList).mockResolvedValue(saved);
    renderApp("/awards");

    expect(await screen.findByText(/No All-Americans for Maryland this season yet/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "New All-American list" }));
    await user.selectOptions(screen.getByLabelText("List scope"), "SEC");
    await user.selectOptions(screen.getByLabelText("List team"), "second");
    await user.type(screen.getByLabelText("Row 1 position"), "k");
    await user.type(screen.getByLabelText("Row 1 name"), "Ramon Ficken");
    await user.click(screen.getByRole("button", { name: "Save list" }));
    expect(saveAllAmericanList).toHaveBeenCalledWith({
      seasonId: 2,
      scope: "SEC",
      team: "second",
      rows: [{ position: "K", name: "Ramon Ficken", rank: null, classYear: null, redshirted: false }],
    });
  });
});

describe("individual awards", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
    vi.mocked(listSeasons).mockResolvedValue(seasons);
    vi.mocked(getAllAmericans).mockResolvedValue(empty);
    vi.mocked(getRoster).mockResolvedValue(roster);
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("shows the awards your players won", async () => {
    vi.mocked(getPlayerAwards).mockResolvedValue({
      ...noAwards,
      awards: [{ award: "heisman", playerId: 7, firstName: "Alex", lastName: "Lopez", position: "QB" }],
    });
    renderApp("/awards");

    const won = await screen.findByRole("list", { name: "Individual awards won" });
    expect(within(won).getByRole("listitem")).toHaveTextContent("Heisman TrophyAlex Lopez · QB");
    expect(screen.getByRole("button", { name: "Edit awards" })).toBeInTheDocument();
  });

  it("adds awards by hand, winners chosen from the roster", async () => {
    const user = userEvent.setup();
    vi.mocked(getPlayerAwards).mockResolvedValue(noAwards);
    vi.mocked(savePlayerAwards).mockResolvedValue({
      ...noAwards,
      awards: [
        { award: "heisman", playerId: 7, firstName: "Alex", lastName: "Lopez", position: "QB" },
        { award: "biletnikoff", playerId: 8, firstName: "Storm", lastName: "Turbin", position: "WR" },
      ],
    });
    renderApp("/awards");

    expect(await screen.findByText("No individual awards recorded for this season yet.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add awards" }));
    await user.selectOptions(screen.getByLabelText("Award 1"), "heisman");
    await user.selectOptions(screen.getByLabelText("Heisman Trophy winner"), "Alex Lopez (QB)");
    await user.click(screen.getByRole("button", { name: "Add an award" }));
    // An award already given can't be picked twice.
    expect(screen.getByRole("option", { name: "Heisman Trophy · Most outstanding player", selected: false })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Award 2"), "biletnikoff");
    await user.selectOptions(screen.getByLabelText("Biletnikoff Award winner"), "Storm Turbin (WR)");
    await user.click(screen.getByRole("button", { name: "Save awards" }));

    expect(savePlayerAwards).toHaveBeenCalledWith(2, [
      { award: "heisman", playerId: 7 },
      { award: "biletnikoff", playerId: 8 },
    ]);
    const won = await screen.findByRole("list", { name: "Individual awards won" });
    expect(within(won).getAllByRole("listitem")).toHaveLength(2);
  });

  it("asks for a winner before saving, and shows the backend's message by its row", async () => {
    const user = userEvent.setup();
    vi.mocked(getPlayerAwards).mockResolvedValue(noAwards);
    vi.mocked(savePlayerAwards).mockRejectedValue(
      new CommandError("Choose a player on the 2027 roster. Add them to the roster first.", "validation", "awards.0.playerId"),
    );
    renderApp("/awards");

    await user.click(await screen.findByRole("button", { name: "Add awards" }));
    await user.selectOptions(screen.getByLabelText("Award 1"), "outland");
    await user.click(screen.getByRole("button", { name: "Save awards" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose the player who won it.");
    expect(savePlayerAwards).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText("Outland Trophy winner"), "Storm Turbin (WR)");
    await user.click(screen.getByRole("button", { name: "Save awards" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Choose a player on the 2027 roster.");
    expect(screen.getByLabelText("Outland Trophy winner")).toHaveAttribute("aria-invalid", "true");
  });
});
