import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { readRosterScreenshots } from "@/services/recognition";
import {
  addRosterPlayer,
  getRoster,
  removeRosterEntry,
  renamePlayer,
  saveRosterEntry,
  saveRosterImport,
  saveTeamRatings,
} from "@/services/roster";
import { listSeasons } from "@/services/schedule";
import { CommandError } from "@/services/tauri";
import { getAllAmericans, getPlayerAwards } from "@/services/awards";
import { getSeasonTotals } from "@/services/seasonStats";
import { useDynastyStore } from "@/stores/dynastyStore";
import { useUiStore } from "@/stores/uiStore";
import { maryland, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { RecognizedRoster } from "@/types/recognition";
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
  recordScreenshotImports: vi.fn(),
}));
vi.mock("@/services/roster", () => ({
  getRoster: vi.fn(),
  addRosterPlayer: vi.fn(),
  saveRosterEntry: vi.fn(),
  renamePlayer: vi.fn(),
  removeRosterEntry: vi.fn(),
  saveRosterImport: vi.fn(),
  saveTeamRatings: vi.fn(),
}));

vi.mock("@/services/awards", () => ({
  getAllAmericans: vi.fn(),
  saveAllAmericanList: vi.fn(),
  deleteAllAmericanList: vi.fn(),
  getPlayerAwards: vi.fn(),
  savePlayerAwards: vi.fn(),
}));
vi.mock("@/services/seasonStats", () => ({
  getSeasonTotals: vi.fn(),
  saveSeasonTotals: vi.fn(),
  saveSeasonPlayerTotals: vi.fn(),
}));

function entry(id: number, lastName: string, overrides: Partial<RosterEntry> = {}): RosterEntry {
  return {
    id,
    playerId: id,
    teamSeasonId: 1,
    jerseyNumber: id,
    classYear: "FR",
    redshirting: false,
    redshirted: false,
    position: "QB",
    overall: 70,
    nil: null,
    devTrait: null,
    firstName: null,
    lastName,
    ...overrides,
  };
}

const washington = entry(7, "Washington", { firstName: "Malik", redshirting: true });
const hemby = entry(1, "Hemby", { firstName: "Roman", classYear: "JR", position: "HB" });

function roster(players: RosterEntry[], returning: SeasonRoster["returning"] = []): SeasonRoster {
  return { season: seasons[1], team: maryland, players, returning, ratings: { overall: null, offense: null, defense: null } };
}

function rosterTable() {
  return screen.getByRole("table", { name: "Roster" });
}

describe("roster", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
    vi.mocked(listSeasons).mockResolvedValue(seasons);
    // Editing happens in the table; the cards have their own tests below.
    useUiStore.setState({ rosterView: "table" });
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("shows the latest season's roster with classes as the game shows them", async () => {
    vi.mocked(getRoster).mockResolvedValue(
      roster([hemby, { ...washington, redshirting: false, redshirted: true }]),
    );
    renderApp("/roster");

    expect(await screen.findByText("2027 · Maryland · 2 players")).toBeInTheDocument();
    expect(getRoster).toHaveBeenCalledWith(2);
    const rows = within(rosterTable()).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("1Roman HembyHBJR70");
    expect(rows[2]).toHaveTextContent("7Malik WashingtonQBFR (RS)70");
  });

  it("adds a player as they show up", async () => {
    const user = userEvent.setup();
    vi.mocked(getRoster).mockResolvedValue(roster([]));
    vi.mocked(addRosterPlayer)
      .mockRejectedValueOnce(new CommandError("Enter the jersey number from 0 to 99.", "validation", "jerseyNumber"))
      .mockResolvedValue(roster([washington]));
    renderApp("/roster");

    await user.click(await screen.findByRole("button", { name: "Add player" }));
    const form = screen.getByRole("form", { name: "Add a player" });
    await user.type(within(form).getByLabelText("Last name"), "Washington");
    await user.selectOptions(within(form).getByLabelText("Position"), "QB");
    await user.type(within(form).getByLabelText("Jersey #"), "x");
    await user.click(within(form).getByRole("button", { name: "Add player" }));
    expect(within(form).getByText("Enter the jersey number as a whole number.")).toBeInTheDocument();
    expect(addRosterPlayer).not.toHaveBeenCalled();

    await user.clear(within(form).getByLabelText("Jersey #"));
    await user.type(within(form).getByLabelText("Jersey #"), "100");
    await user.click(within(form).getByRole("button", { name: "Add player" }));
    expect(await within(form).findByText("Enter the jersey number from 0 to 99.")).toBeInTheDocument();

    await user.clear(within(form).getByLabelText("Jersey #"));
    await user.type(within(form).getByLabelText("Jersey #"), "7");
    await user.selectOptions(within(form).getByLabelText("Class"), "FR");
    await user.selectOptions(within(form).getByLabelText("Redshirt"), "Redshirting this season");
    await user.click(within(form).getByRole("button", { name: "Add player" }));

    expect(addRosterPlayer).toHaveBeenLastCalledWith(
      2,
      { firstName: null, lastName: "Washington", position: "QB" },
      {
        jerseyNumber: 7,
        classYear: "FR",
        redshirting: true,
        redshirted: false,
        position: "QB",
        overall: null,
        nil: null,
        devTrait: null,
      },
    );
    expect(await within(rosterTable()).findByText("Redshirting")).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Add a player" })).toBeNull();
  });

  it("brings back last season's players with their next class", async () => {
    const user = userEvent.setup();
    const suggested = { ...washington, redshirting: false, redshirted: true, overall: null };
    vi.mocked(getRoster).mockResolvedValue(
      roster([], [{ lastSeason: { ...washington, teamSeasonId: 0 }, suggested }]),
    );
    vi.mocked(saveRosterEntry).mockResolvedValue(roster([{ ...washington, ...suggested }]));
    renderApp("/roster");

    const table = await screen.findByRole("table", { name: "Returning players" });
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Malik WashingtonQB · FR · redshirtedFR (RS)");
    await user.click(within(table).getByRole("button", { name: "Add Malik Washington" }));

    expect(saveRosterEntry).toHaveBeenCalledWith(2, 7, suggested);
    expect(within(rosterTable()).getByText("FR (RS)")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Returning players" })).toBeNull();
  });

  it("edits a player's name and entry", async () => {
    const user = userEvent.setup();
    vi.mocked(getRoster).mockResolvedValue(roster([hemby]));
    vi.mocked(renamePlayer).mockResolvedValue(roster([hemby]));
    vi.mocked(saveRosterEntry).mockResolvedValue(roster([{ ...hemby, firstName: "R.", overall: 88 }]));
    renderApp("/roster");

    await user.click(await screen.findByRole("button", { name: "Edit Roman Hemby" }));
    const form = screen.getByRole("form", { name: "Edit Roman Hemby" });
    await user.clear(within(form).getByLabelText("First name"));
    await user.type(within(form).getByLabelText("First name"), "R.");
    await user.clear(within(form).getByLabelText("Overall"));
    await user.type(within(form).getByLabelText("Overall"), "88");
    await user.click(within(form).getByRole("button", { name: "Save" }));

    expect(renamePlayer).toHaveBeenCalledWith(2, 1, { firstName: "R.", lastName: "Hemby", position: "HB" });
    expect(saveRosterEntry).toHaveBeenCalledWith(2, 1, expect.objectContaining({ overall: 88, classYear: "JR" }));
    expect(await within(rosterTable()).findByText("R. Hemby")).toBeInTheDocument();
  });

  it("explains why a player with statistics stays", async () => {
    const user = userEvent.setup();
    vi.mocked(getRoster).mockResolvedValue(roster([hemby]));
    vi.mocked(removeRosterEntry).mockRejectedValue(
      new CommandError("Hemby has statistics in 2027 games, so they stay on the 2027 roster.", "conflict"),
    );
    renderApp("/roster");

    await user.click(await screen.findByRole("button", { name: "Remove Roman Hemby" }));
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Hemby has statistics in 2027 games");
  });

  it("says when the coach had no team", async () => {
    vi.mocked(getRoster).mockResolvedValue({ ...roster([]), team: null });
    renderApp("/roster");
    expect(await screen.findByText("The coach had no team in 2027, so there is no roster.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add player" })).toBeNull();
  });

  it("imports roster screenshots for review, then saves the chosen players", async () => {
    const user = userEvent.setup();
    const read: RecognizedRoster = {
      screens: [
        {
          name: "roster.png",
          screenType: null,
          imageHash: null,
          problem: null,
          earlierGameIds: [],
          readBefore: false,
          summary: { values: 14, fairlySure: 1, unclear: 1 },
        },
      ],
      players: [
        {
          screenName: "R.Hemby",
          firstName: "R",
          lastName: "Hemby",
          player: { kind: "roster", playerId: 1 },
          entry: {
            jerseyNumber: null,
            classYear: "SR",
            redshirting: false,
            redshirted: true,
            position: "HB",
            overall: 86,
            nil: 70,
            devTrait: "star",
          },
          confidence: { name: 1, classYear: 1, position: 0.93, overall: 1, nil: 1, devTrait: 1 },
          issues: [],
        },
        {
          screenName: "G.Leamon",
          firstName: "G",
          lastName: "Leamon",
          player: { kind: "none" },
          entry: {
            jerseyNumber: null,
            classYear: "FR",
            redshirting: false,
            redshirted: false,
            position: "WR",
            overall: 72,
            nil: 10,
            devTrait: null,
          },
          confidence: { name: 1, classYear: 1, position: 1, overall: 1, nil: 1 },
          issues: [{ field: "devTrait", message: "DEV: the dev trait icon wasn't recognized." }],
        },
        {
          screenName: "K.Free",
          firstName: "K",
          lastName: "Free",
          player: { kind: "none" },
          entry: {
            jerseyNumber: null,
            classYear: "SO",
            redshirting: false,
            redshirted: true,
            position: "LEDG",
            overall: 74,
            nil: 0,
            devTrait: "normal",
          },
          confidence: {},
          issues: [],
        },
      ],
      ratings: { overall: 84, offense: null, defense: 81 },
      ratingsConfidence: { overall: 0.99, defense: 0.93 },
      issues: [],
    };
    vi.mocked(getRoster).mockResolvedValue(roster([hemby]));
    vi.mocked(readRosterScreenshots).mockResolvedValue(read);
    vi.mocked(saveRosterImport)
      .mockRejectedValueOnce(new CommandError("Leamon: Enter the overall rating from 1 to 99.", "validation", "rows.1.overall"))
      .mockResolvedValue(roster([hemby, washington]));
    renderApp("/roster");

    const file = new File(["png"], "roster.png", { type: "image/png" });
    await user.click(await screen.findByRole("button", { name: "Import" }));
    await user.upload(screen.getByLabelText("Screenshots"), file);
    await user.click(screen.getByRole("button", { name: "Read 1 screenshot" }));
    expect(readRosterScreenshots).toHaveBeenCalledWith(2, [file]);
    expect(await screen.findByText("3 players read. Check them below, then save.")).toBeInTheDocument();

    const review = screen.getByRole("table", { name: "Players read from screenshots" });
    const ratings = screen.getByRole("group", { name: "Team ratings read" });
    expect(within(ratings).getByLabelText("Team OVR read")).toHaveValue("84");
    expect(within(ratings).getByLabelText("Team DEF read")).toHaveAttribute("data-unsure", "true");
    expect(within(ratings).getByLabelText("Team OFF read")).toHaveValue("");
    expect(within(review).getByLabelText("R.Hemby player")).toHaveValue("p1");
    expect(within(review).getByLabelText("R.Hemby overall")).toHaveValue("86");
    expect(within(review).getByLabelText("R.Hemby overall")).toHaveAttribute("data-read", "true");
    expect(within(review).getByLabelText("R.Hemby position")).toHaveAttribute("data-unsure", "true");
    expect(within(review).getByLabelText("R.Hemby dev trait")).toHaveValue("star");
    expect(within(review).getByLabelText("G.Leamon player")).toHaveValue("new");
    expect(within(review).getByLabelText("G.Leamon last name")).toHaveValue("Leamon");
    expect(within(review).getByLabelText("G.Leamon dev trait")).toHaveAttribute("data-flagged", "true");
    expect(within(review).getByRole("list", { name: "G.Leamon notes" })).toHaveTextContent("wasn't recognized");

    await user.selectOptions(within(review).getByLabelText("G.Leamon dev trait"), "impact");
    await user.click(within(review).getByLabelText("Save K.Free"));
    await user.click(screen.getByRole("button", { name: "Save 2 players" }));
    expect(await within(review).findByText("Leamon: Enter the overall rating from 1 to 99.")).toBeInTheDocument();
    expect(within(review).getByLabelText("G.Leamon overall")).toHaveAttribute("aria-invalid", "true");

    await user.click(screen.getByRole("button", { name: "Save 2 players" }));
    expect(saveRosterImport).toHaveBeenLastCalledWith(2, [
      {
        playerId: 1,
        player: null,
        entry: {
          jerseyNumber: 1,
          classYear: "SR",
          redshirting: false,
          redshirted: true,
          position: "HB",
          overall: 86,
          nil: 70,
          devTrait: "star",
        },
      },
      {
        playerId: null,
        player: { firstName: "G", lastName: "Leamon", position: "WR" },
        entry: {
          jerseyNumber: null,
          classYear: "FR",
          redshirting: false,
          redshirted: false,
          position: "WR",
          overall: 72,
          nil: 10,
          devTrait: "impact",
        },
      },
    ], { overall: 84, offense: null, defense: 81 });
    expect(await within(rosterTable()).findByText("Malik Washington")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Players read from screenshots" })).toBeNull();
  });

  it("shows and edits the team's ratings", async () => {
    const user = userEvent.setup();
    vi.mocked(getRoster).mockResolvedValue({ ...roster([hemby]), ratings: { overall: 84, offense: 86, defense: null } });
    vi.mocked(saveTeamRatings)
      .mockRejectedValueOnce(new CommandError("Enter the offense rating from 1 to 99.", "validation", "ratings.offense"))
      .mockResolvedValue({ ...roster([hemby]), ratings: { overall: 85, offense: 86, defense: 80 } });
    renderApp("/roster");

    const ratings = await screen.findByLabelText("Team ratings");
    expect(ratings).toHaveTextContent("OVR84OFF86DEF–");

    await user.click(screen.getByRole("button", { name: "Edit team ratings" }));
    await user.clear(screen.getByLabelText("Team OVR"));
    await user.type(screen.getByLabelText("Team OVR"), "85");
    await user.type(screen.getByLabelText("Team DEF"), "80");
    await user.click(screen.getByRole("button", { name: "Save ratings" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter the offense rating from 1 to 99.");
    expect(screen.getByLabelText("Team OFF")).toHaveAttribute("aria-invalid", "true");

    await user.click(screen.getByRole("button", { name: "Save ratings" }));
    expect(saveTeamRatings).toHaveBeenLastCalledWith(2, { overall: 85, offense: 86, defense: 80 });
    expect(await screen.findByLabelText("Team ratings")).toHaveTextContent("OVR85OFF86DEF80");
  });

  it("opens the season and player a chart linked to", async () => {
    vi.mocked(getRoster).mockResolvedValue({ ...roster([hemby, washington]), season: seasons[0] });
    renderApp("/roster?season=2026&player=7");

    const row = await screen.findByRole("row", { current: true });
    expect(getRoster).toHaveBeenCalledWith(1);
    expect(row).toHaveTextContent("Malik Washington");
  });

  describe("player cards", () => {
    const empty = { passing: [], rushing: [], receiving: [], defense: [] };

    beforeEach(() => {
      useUiStore.setState({ rosterView: "cards", rosterCardSort: "overall" });
      vi.mocked(getSeasonTotals).mockResolvedValue({
        seasonId: 2,
        team: maryland,
        stats: {} as never,
        players: {
          ...empty,
          rushing: [{ playerId: 1, values: { games: 12, carries: 200, yards: 1040, tds: 11 } }],
        },
        gameTotals: { ...empty, passing: [{ playerId: 7, values: { games: 3, completions: 40, attempts: 60, yards: 512, tds: 4 } }] },
        teamGameTotals: {} as Awaited<ReturnType<typeof getSeasonTotals>>["stats"],
        roster: [],
        returning: [],
      });
      vi.mocked(getPlayerAwards).mockResolvedValue({
        seasonId: 2,
        team: maryland,
        awards: [{ award: "doak_walker", playerId: hemby.playerId, firstName: "Roman", lastName: "Hemby", position: "HB" }],
      });
      vi.mocked(getAllAmericans).mockResolvedValue({
        seasonId: 2,
        team: maryland,
        lists: [
          {
            scope: "National",
            team: "first",
            rows: [{ id: 1, position: "HB", name: "Roman Hemby", rank: 12, classYear: "JR", redshirted: false }],
          },
        ],
      });
    });

    it("shows a card per player, best overall first, with stat lines, awards, and the change in overall", async () => {
      vi.mocked(getRoster).mockImplementation(async (seasonId) =>
        seasonId === 2
          ? roster([washington, { ...hemby, overall: 84, devTrait: "star", nil: 1250 }])
          : { ...roster([{ ...hemby, overall: 80 }]), season: seasons[0] },
      );
      renderApp("/roster");

      const cards = within(await screen.findByRole("region", { name: "Player cards" }));
      const articles = await cards.findAllByRole("article");
      expect(articles.map((a) => a.getAttribute("aria-label"))).toEqual(["Roman Hemby", "Malik Washington"]);
      expect(getRoster).toHaveBeenCalledWith(1);

      const hembyCard = within(articles[0]);
      expect(hembyCard.getByRole("img", { name: "Overall 84" })).toBeInTheDocument();
      expect(hembyCard.getByText("Star")).toBeInTheDocument();
      expect(hembyCard.getByText("NIL")).toBeInTheDocument();
      expect(hembyCard.getByText("1,250", { selector: ".sr-only" })).toBeInTheDocument();
      expect(hembyCard.getByText("+4 since 2026")).toBeInTheDocument();
      expect(hembyCard.getByText("National 1st Team All-American")).toBeInTheDocument();
      // Individual awards come first.
      const awards = hembyCard.getByRole("list", { name: "Awards" });
      expect(within(awards).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
        "Doak Walker Award",
        "National 1st Team All-American",
      ]);
      expect(hembyCard.getByText("Season totals")).toBeInTheDocument();
      expect(hembyCard.getByText("1,040", { selector: ".sr-only" })).toBeInTheDocument();
      expect(hembyCard.getByText("5.2", { selector: ".sr-only" })).toBeInTheDocument();

      const washingtonCard = within(articles[1]);
      expect(washingtonCard.getByText("3 games recorded")).toBeInTheDocument();
      expect(washingtonCard.getByText("66.7", { selector: ".sr-only" })).toBeInTheDocument();
      expect(washingtonCard.getByText("Redshirting")).toBeInTheDocument();
      expect(washingtonCard.queryByRole("list", { name: "Awards" })).toBeNull();
      // No NIL on the roster, so none on the card.
      expect(washingtonCard.queryByText("NIL")).toBeNull();
    });

    it("switches to the table to edit, and filters cards by position", async () => {
      const user = userEvent.setup();
      vi.mocked(getRoster).mockResolvedValue(roster([washington, hemby]));
      renderApp("/roster");

      expect(await screen.findAllByRole("article")).toHaveLength(2);
      await user.selectOptions(screen.getByLabelText("Position"), "HB");
      expect(screen.getAllByRole("article").map((a) => a.getAttribute("aria-label"))).toEqual(["Roman Hemby"]);

      await user.click(screen.getByRole("button", { name: "Table" }));
      expect(rosterTable()).toBeInTheDocument();
      expect(screen.queryByRole("article")).toBeNull();
      expect(useUiStore.getState().rosterView).toBe("table");
    });

    it("sorts cards by overall, position, class, or name, and remembers the choice", async () => {
      const user = userEvent.setup();
      const adams = entry(3, "Adams", { firstName: "Tai", classYear: "SR", position: "WR", overall: 60 });
      vi.mocked(getRoster).mockResolvedValue(roster([adams, washington, { ...hemby, overall: 84 }]));
      renderApp("/roster");

      const order = () => screen.getAllByRole("article").map((a) => a.getAttribute("aria-label"));
      await screen.findAllByRole("article");
      expect(screen.getByLabelText("Sort by")).toHaveValue("overall");
      expect(order()).toEqual(["Roman Hemby", "Malik Washington", "Tai Adams"]);

      await user.selectOptions(screen.getByLabelText("Sort by"), "position");
      expect(order()).toEqual(["Malik Washington", "Roman Hemby", "Tai Adams"]);
      await user.selectOptions(screen.getByLabelText("Sort by"), "class");
      expect(order()).toEqual(["Tai Adams", "Roman Hemby", "Malik Washington"]);
      await user.selectOptions(screen.getByLabelText("Sort by"), "name");
      expect(order()).toEqual(["Tai Adams", "Roman Hemby", "Malik Washington"]);
      expect(useUiStore.getState().rosterCardSort).toBe("name");
    });
  });
});
