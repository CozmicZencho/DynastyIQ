import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { getGame, getGameMoments, saveBoxScores, saveGameScore, savePlayerLines } from "@/services/games";
import { readScreenshots, recordScreenshotImports } from "@/services/recognition";
import { addRosterPlayer, saveRosterEntry } from "@/services/roster";
import { CommandError } from "@/services/tauri";
import { useCornerStore } from "@/stores/cornerStore";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, maryland, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { GamePage, RushingLine, TeamGameStats } from "@/types/games";
import type { GameMoment } from "@/types/moments";
import type { RecognizedGame } from "@/types/recognition";
import type { RosterEntry } from "@/types/roster";

vi.mock("@/services/dynasties", () => ({
  listFbsTeams: vi.fn(),
  listDynasties: vi.fn(),
  startDynasty: vi.fn(),
  selectDynasty: vi.fn(),
  updateDynasty: vi.fn(),
  deleteDynasty: vi.fn(),
}));
vi.mock("@/services/games", () => ({
  getGame: vi.fn(),
  saveGameScore: vi.fn(),
  saveBoxScores: vi.fn(),
  savePlayerLines: vi.fn(),
  getGameMoments: vi.fn(),
}));
vi.mock("@/services/recognition", () => ({
  getRecognitionStatus: vi.fn(),
  readScreenshots: vi.fn(),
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
}));

function entry(playerId: number, firstName: string, lastName: string, position: string): RosterEntry {
  return {
    id: playerId + 100,
    playerId,
    teamSeasonId: 1,
    jerseyNumber: null,
    classYear: "JR",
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

const washington = entry(11, "Malik", "Washington", "QB");
const hemby = entry(12, "Roman", "Hemby", "HB");

const stats = (teamId: number, values: Partial<TeamGameStats>) => ({ gameId: 5, teamId, ...values }) as TeamGameStats;

function page(overrides: Partial<GamePage> = {}): GamePage {
  return {
    season: seasons[0],
    week: 1,
    weekLabel: "Week 1",
    team: maryland,
    game: {
      id: 5,
      opponent: byu,
      location: "away",
      phase: "regular_season",
      name: null,
      teamRank: null,
      opponentRank: 12,
      teamScore: null,
      opponentScore: null,
      outcome: null,
      simulated: false,
      conferenceGame: false,
      hasStats: false,
      hasPeriodScores: false,
      coached: true,
    },
    status: "scheduled",
    overtimePeriods: 0,
    teamPeriods: [],
    opponentPeriods: [],
    teamStats: null,
    opponentStats: null,
    passing: [],
    rushing: [],
    receiving: [],
    roster: [],
    returning: [],
    checks: [],
    meetings: [],
    ...overrides,
  };
}

describe("game page", () => {
  beforeEach(() => {
    useDynastyStore.setState({
      activeId: 1,
      dynasties: [],
      status: "idle",
      error: null,
    });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
    vi.mocked(getGameMoments).mockResolvedValue([]);
    useCornerStore.setState({ messages: [] });
  });
  afterEach(() => vi.clearAllMocks());

  it("shows a corner message for each record or career high a save adds", async () => {
    const user = userEvent.setup();
    const moment = (overrides: Partial<GameMoment>): GameMoment => ({
      kind: "programRecord",
      key: "programRecord:teamGame:points",
      label: "Most points scored",
      value: 63,
      format: "count",
      previous: 56,
      tied: false,
      player: null,
      school: maryland,
      ...overrides,
    });
    const high = moment({
      kind: "careerHigh",
      key: "careerHigh:passingYards:11",
      label: "Passing yards",
      value: 412,
      previous: 380,
      player: { id: 11, firstName: "Malik", lastName: "Washington", position: "QB" },
    });
    // The career high was already held before the save, so only the record is new.
    vi.mocked(getGameMoments).mockResolvedValueOnce([high]).mockResolvedValueOnce([high, moment({})]);
    vi.mocked(getGame).mockResolvedValue(page());
    vi.mocked(saveGameScore).mockResolvedValue(page({ status: "final" }));
    renderApp("/games/5");
    const form = await screen.findByRole("form", { name: "Score" });
    await user.type(within(form).getByLabelText("Maryland final score"), "63");
    await user.type(within(form).getByLabelText("BYU final score"), "7");
    await user.click(within(form).getByRole("button", { name: "Save score" }));

    const messages = await screen.findByRole("region", { name: "Messages" });
    const message = await within(messages).findByRole("status");
    expect(message).toHaveTextContent("New Maryland record");
    expect(message).toHaveTextContent("Most points scored: 63 (was 56).");
    expect(within(messages).queryByText(/Career high/)).not.toBeInTheDocument();
    await user.click(within(message).getByRole("button", { name: "Close: New Maryland record" }));
    expect(within(messages).queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows the matchup from your team's side", async () => {
    vi.mocked(getGame).mockResolvedValue(page());
    renderApp("/games/5");
    expect(await screen.findByRole("heading", { name: "Maryland @ #12 BYU" })).toBeInTheDocument();
    expect(screen.getByText("2026 · Week 1")).toBeInTheDocument();
    expect(screen.getByText("Not played yet")).toBeInTheDocument();
    expect(getGame).toHaveBeenCalledWith(5);
  });

  it("saves the final score with optional quarters and overtimes", async () => {
    const user = userEvent.setup();
    vi.mocked(getGame).mockResolvedValue(page());
    vi.mocked(saveGameScore).mockResolvedValue(page({ status: "final" }));
    renderApp("/games/5");
    const form = await screen.findByRole("form", { name: "Score" });

    await user.selectOptions(within(form).getByLabelText("Overtimes"), "1");
    for (const [label, value] of [
      ["Maryland Q1", "7"],
      ["Maryland Q2", "7"],
      ["Maryland Q3", "7"],
      ["Maryland Q4", "3"],
      ["Maryland OT", "7"],
      ["Maryland final score", "31"],
      ["BYU final score", "24"],
    ]) {
      await user.type(within(form).getByLabelText(label), value);
    }
    await user.click(within(form).getByRole("button", { name: "Save score" }));

    expect(saveGameScore).toHaveBeenCalledWith(5, {
      teamScore: 31,
      opponentScore: 24,
      overtimePeriods: 1,
      teamPeriods: [7, 7, 7, 3, 7],
      opponentPeriods: [null, null, null, null, null],
      // The ranks already on the schedule are sent back unchanged.
      teamRank: null,
      opponentRank: 12,
    });
    expect(await within(form).findByText("Saved.")).toBeInTheDocument();
  });

  it("pops up a warning when the quarters don't add up to the final score", async () => {
    const user = userEvent.setup();
    vi.mocked(getGame).mockResolvedValue(page());
    renderApp("/games/5");
    const form = await screen.findByRole("form", { name: "Score" });
    for (const [label, value] of [
      ["Maryland Q1", "7"],
      ["Maryland Q2", "10"],
      ["Maryland Q3", "7"],
      ["Maryland Q4", "0"],
      ["Maryland final score", "31"],
      ["BYU Q1", "7"],
      ["BYU Q2", "7"],
      ["BYU Q3", "7"],
      ["BYU Q4", "3"],
      ["BYU final score", "24"],
    ]) {
      await user.type(within(form).getByLabelText(label), value);
    }
    await user.click(within(form).getByRole("button", { name: "Save score" }));

    const dialog = await screen.findByRole("alertdialog", { name: "The quarters don't add up to the final score" });
    expect(dialog).toHaveTextContent("Maryland: 7 + 10 + 7 + 0 = 24, but the final score is 31.");
    expect(dialog).not.toHaveTextContent("BYU");
    expect(saveGameScore).not.toHaveBeenCalled();
    expect(within(form).getByLabelText("Maryland Q1")).toHaveAttribute("aria-invalid", "true");
    expect(within(form).getByLabelText("BYU Q1")).toHaveAttribute("aria-invalid", "false");

    const fix = within(dialog).getByRole("button", { name: "Fix scores" });
    expect(fix).toHaveFocus();
    await user.click(fix);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    await user.clear(within(form).getByLabelText("Maryland Q4"));
    await user.type(within(form).getByLabelText("Maryland Q4"), "7");
    await user.clear(within(form).getByLabelText("Maryland final score"));
    await user.type(within(form).getByLabelText("Maryland final score"), "31");
    vi.mocked(saveGameScore).mockResolvedValue(page({ status: "final" }));
    await user.click(within(form).getByRole("button", { name: "Save score" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(saveGameScore).toHaveBeenCalledTimes(1);
  });

  it("closes the quarter warning with Escape", async () => {
    const user = userEvent.setup();
    vi.mocked(getGame).mockResolvedValue(page());
    renderApp("/games/5");
    const form = await screen.findByRole("form", { name: "Score" });
    for (const label of ["Maryland Q1", "Maryland Q2", "Maryland Q3", "Maryland Q4"]) {
      await user.type(within(form).getByLabelText(label), "7");
    }
    await user.type(within(form).getByLabelText("Maryland final score"), "27");
    await user.type(within(form).getByLabelText("BYU final score"), "24");
    await user.click(within(form).getByRole("button", { name: "Save score" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("7 + 7 + 7 + 7 = 28, but the final score is 27.");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(saveGameScore).not.toHaveBeenCalled();
  });

  it("shows score problems from the backend", async () => {
    const user = userEvent.setup();
    vi.mocked(getGame).mockResolvedValue(page());
    vi.mocked(saveGameScore).mockRejectedValue(
      new CommandError("College football games cannot end in a tie.", "validation", "teamScore"),
    );
    renderApp("/games/5");
    const form = await screen.findByRole("form", { name: "Score" });
    await user.type(within(form).getByLabelText("Maryland final score"), "21");
    await user.type(within(form).getByLabelText("BYU final score"), "21");
    await user.click(within(form).getByRole("button", { name: "Save score" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("College football games cannot end in a tie.");
    expect(within(form).getByLabelText("Maryland final score")).toHaveAttribute("aria-invalid", "true");
  });

  it("fills the box score from saved values and saves what you type", async () => {
    const user = userEvent.setup();
    vi.mocked(getGame).mockResolvedValue(
      page({
        teamStats: stats(1, {
          rushAttempts: 27,
          rushYards: 101,
          rushTds: 1,
          timeOfPossessionSeconds: 702,
        }),
      }),
    );
    vi.mocked(saveBoxScores).mockImplementation(async () => page());
    renderApp("/games/5");
    const form = await screen.findByRole("form", { name: "Box score" });

    expect(within(form).getByLabelText("Maryland Rushes - Yards - TDs")).toHaveValue("27-101-1");
    expect(within(form).getByLabelText("Maryland T.O.P")).toHaveValue("11:42");
    const perRush = within(form).getByRole("row", { name: /Yards Per Rush/ });
    expect(perRush).toHaveTextContent("3.7");

    await user.type(within(form).getByLabelText("BYU 3rd Down Conv."), "4-12 (33%)");
    await user.click(within(form).getByRole("button", { name: "Save box score" }));

    const [, team, opponent] = vi.mocked(saveBoxScores).mock.calls[0];
    expect(team).toMatchObject({
      rushAttempts: 27,
      rushYards: 101,
      timeOfPossessionSeconds: 702,
      firstDowns: null,
    });
    expect(opponent).toMatchObject({
      thirdDownConversions: 4,
      thirdDownAttempts: 12,
    });
  });

  it("explains a value it can't read, next to the field, and saves nothing", async () => {
    const user = userEvent.setup();
    vi.mocked(getGame).mockResolvedValue(page());
    renderApp("/games/5");
    const form = await screen.findByRole("form", { name: "Box score" });
    await user.type(within(form).getByLabelText("BYU T.O.P"), "11:75");
    await user.click(within(form).getByRole("button", { name: "Save box score" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("Enter a time like 11:42.");
    expect(within(form).getByLabelText("BYU T.O.P")).toHaveAttribute("aria-invalid", "true");
    expect(saveBoxScores).not.toHaveBeenCalled();
  });

  it("puts a backend message on the side and row it names", async () => {
    const user = userEvent.setup();
    vi.mocked(getGame).mockResolvedValue(page());
    vi.mocked(saveBoxScores).mockRejectedValue(
      new CommandError("Turnovers can't be negative.", "validation", "opponent.turnovers"),
    );
    renderApp("/games/5");
    const form = await screen.findByRole("form", { name: "Box score" });
    await user.type(within(form).getByLabelText("BYU Turnovers"), "-1");
    await user.click(within(form).getByRole("button", { name: "Save box score" }));
    await screen.findByText("Turnovers can't be negative.");
    expect(within(form).getByLabelText("BYU Turnovers")).toHaveAttribute("aria-invalid", "true");
  });

  it("shows saved player lines with calculated averages", async () => {
    vi.mocked(getGame).mockResolvedValue(
      page({
        roster: [washington, hemby],
        passing: [
          {
            gameId: 5,
            teamId: 1,
            playerId: 11,
            rating: 142.3,
            yards: 233,
            tds: 2,
            interceptions: 0,
            long: 41,
            sacks: 1,
            completions: 18,
            attempts: 27,
          },
        ],
      }),
    );
    renderApp("/games/5");
    const passing = await screen.findByRole("region", { name: "Passing" });
    expect(within(passing).getByLabelText("Passing player 1")).toHaveValue("p:11");
    expect(within(passing).getByLabelText("Malik Washington Passer rating")).toHaveValue("142.3");
    expect(within(passing).getByText("66.7")).toBeInTheDocument();
    expect(within(passing).getByText("12.9")).toBeInTheDocument();
  });

  it("saves lines for roster players and explains problems per cell", async () => {
    const user = userEvent.setup();
    vi.mocked(getGame).mockResolvedValue(page({ roster: [washington, hemby] }));
    vi.mocked(savePlayerLines).mockImplementation(async () => page({ roster: [washington, hemby] }));
    renderApp("/games/5");
    const form = await screen.findByRole("form", { name: "Player statistics" });
    const rushing = within(form).getByRole("region", { name: "Rushing" });

    await user.click(within(rushing).getByRole("button", { name: "Add a rusher" }));
    await user.click(within(rushing).getByRole("button", { name: "Add a rusher" }));
    await user.selectOptions(within(rushing).getByLabelText("Rushing player 1"), "p:12");
    await user.type(within(rushing).getByLabelText("Roman Hemby Carries"), "20");
    await user.type(within(rushing).getByLabelText("Roman Hemby Yards"), "88");
    expect(within(rushing).getByText("4.4")).toBeInTheDocument();
    // The second row has values but no player.
    await user.type(within(rushing).getByLabelText("Rushing row 2 Carries"), "1.5");
    await user.click(within(form).getByRole("button", { name: "Save player statistics" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("Some values need fixing");
    expect(within(rushing).getByLabelText("Rushing player 2")).toHaveAttribute("aria-invalid", "true");
    expect(within(rushing).getByLabelText("Rushing row 2 Carries")).toHaveAttribute("title", "Enter a whole number.");
    expect(savePlayerLines).not.toHaveBeenCalled();

    await user.click(within(rushing).getByRole("button", { name: "Remove Rushing row 2 from rushing" }));
    await user.click(within(form).getByRole("button", { name: "Save player statistics" }));
    expect(savePlayerLines).toHaveBeenCalledWith(5, {
      passing: [],
      rushing: [
        {
          playerId: 12,
          carries: 20,
          yards: 88,
          tds: null,
          fumbles: null,
          brokenTackles: null,
          yardsAfterContact: null,
          long: null,
          runs20Plus: null,
        },
      ],
      receiving: [],
    });
  });

  it("puts a backend message on the row it names", async () => {
    const user = userEvent.setup();
    vi.mocked(getGame).mockResolvedValue(page({ roster: [washington] }));
    vi.mocked(savePlayerLines).mockRejectedValue(
      new CommandError("Completions (30) cannot be more than attempts (20).", "validation", "passing.0.completions"),
    );
    renderApp("/games/5");
    const passing = await screen.findByRole("region", { name: "Passing" });
    await user.click(within(passing).getByRole("button", { name: "Add a passer" }));
    await user.selectOptions(within(passing).getByLabelText("Passing player 1"), "p:11");
    await user.type(within(passing).getByLabelText("Malik Washington Completions"), "30");
    await user.click(screen.getByRole("button", { name: "Save player statistics" }));
    expect(await screen.findByText("Completions (30) cannot be more than attempts (20).")).toBeInTheDocument();
    expect(within(passing).getByLabelText("Malik Washington Completions")).toHaveAttribute("aria-invalid", "true");
  });

  it("adds a new player to the roster from the game page", async () => {
    const user = userEvent.setup();
    vi.mocked(getGame)
      .mockResolvedValueOnce(page())
      .mockResolvedValue(page({ roster: [hemby] }));
    vi.mocked(addRosterPlayer).mockResolvedValue({
      season: seasons[0],
      team: maryland,
      players: [hemby],
      returning: [],
      ratings: { overall: null, offense: null, defense: null },
    });
    renderApp("/games/5");
    const receiving = await screen.findByRole("region", { name: "Receiving" });
    await user.click(within(receiving).getByRole("button", { name: "Add a receiver" }));
    await user.selectOptions(within(receiving).getByLabelText("Receiving player 1"), "new");
    const group = within(receiving).getByRole("group", { name: "New player" });
    await user.type(within(group).getByLabelText("First name"), "Roman");
    await user.type(within(group).getByLabelText("Last name"), "Hemby");
    await user.selectOptions(within(group).getByLabelText("Position"), "HB");
    await user.click(within(group).getByRole("button", { name: "Add to roster" }));

    expect(addRosterPlayer).toHaveBeenCalledWith(
      1,
      { firstName: "Roman", lastName: "Hemby", position: "HB" },
      expect.objectContaining({ position: "HB", classYear: null }),
    );
    expect(await within(receiving).findByLabelText("Receiving player 1")).toHaveValue("p:12");
    expect(within(receiving).queryByRole("group", { name: "New player" })).not.toBeInTheDocument();
  });

  it("brings back last season's player when chosen", async () => {
    const user = userEvent.setup();
    const suggested = {
      jerseyNumber: 1,
      classYear: "SR" as const,
      redshirting: false,
      redshirted: false,
      position: "HB",
      overall: null,
      nil: null,
      devTrait: null,
    };
    vi.mocked(getGame)
      .mockResolvedValueOnce(page({ returning: [{ lastSeason: hemby, suggested }] }))
      .mockResolvedValue(page({ roster: [hemby] }));
    vi.mocked(saveRosterEntry).mockResolvedValue({
      season: seasons[0],
      team: maryland,
      players: [hemby],
      returning: [],
      ratings: { overall: null, offense: null, defense: null },
    });
    renderApp("/games/5");
    const rushing = await screen.findByRole("region", { name: "Rushing" });
    await user.click(within(rushing).getByRole("button", { name: "Add a rusher" }));
    await user.selectOptions(within(rushing).getByLabelText("Rushing player 1"), "r:12");
    expect(saveRosterEntry).toHaveBeenCalledWith(1, 12, suggested);
    expect(await within(rushing).findByLabelText("Rushing player 1")).toHaveValue("p:12");
  });

  it("lists statistics to review and marks them", async () => {
    vi.mocked(getGame).mockResolvedValue(
      page({
        teamStats: stats(1, { totalOffense: 400, rushYards: 101, passingYards: 311 }),
        checks: [
          {
            area: "box_score",
            side: "team",
            field: "totalOffense",
            message: "Total offense (400) is not rushing yards (101) plus passing yards (311), which is 412.",
          },
          {
            area: "passing",
            side: "team",
            field: "completions",
            message: "The players' completions add up to 23, but the box score shows 24. A player may be missing.",
          },
        ],
      }),
    );
    renderApp("/games/5");
    const list = await screen.findByRole("list", { name: "To review" });
    expect(screen.getByText("2 things to review")).toBeInTheDocument();
    expect(within(list).getAllByRole("listitem")[0]).toHaveTextContent(
      "Maryland box score: Total offense (400) is not rushing yards (101) plus passing yards (311), which is 412.",
    );
    const totalOffense = screen.getByLabelText("Maryland Total Offense");
    expect(totalOffense).toHaveAttribute("data-flagged", "true");
    expect(totalOffense).toHaveAttribute("title", expect.stringContaining("which is 412"));
    expect(screen.getByLabelText("BYU Total Offense")).not.toHaveAttribute("data-flagged");
  });

  it("links to other games against the opponent", async () => {
    const other = {
      ...page().game,
      id: 9,
      teamScore: 24,
      opponentScore: 31,
      outcome: "loss" as const,
      location: "neutral" as const,
      name: "Holiday Bowl",
    };
    vi.mocked(getGame).mockResolvedValue(
      page({ meetings: [{ year: 2025, weekLabel: "Bowl Week 2", team: maryland, game: other }] }),
    );
    renderApp("/games/5");
    const list = await screen.findByRole("list", { name: "Other meetings" });
    expect(within(list).getByRole("link", { name: "2025 · Bowl Week 2" })).toHaveAttribute("href", "/games/9");
    expect(within(list).getByText(/Holiday Bowl/)).toBeInTheDocument();
    expect(screen.queryByText(/things? to review/)).not.toBeInTheDocument();
  });

  describe("reading screenshots", () => {
    const hash = "a".repeat(64);
    const read = (overrides: Partial<RecognizedGame> = {}): RecognizedGame => ({
      screens: [
        {
          name: "box-1.png",
          screenType: "box_score",
          imageHash: hash,
          problem: null,
          earlierGameIds: [],
          readBefore: false,
          summary: { values: 30, fairlySure: 2, unclear: 1 },
        },
        {
          name: "passing.png",
          screenType: "passing",
          imageHash: "b".repeat(64),
          problem: null,
          earlierGameIds: [7],
          readBefore: false,
          summary: null,
        },
        {
          name: "menu.png",
          screenType: null,
          imageHash: null,
          problem: "Not a recognized post-game statistics screen.",
          earlierGameIds: [],
          readBefore: false,
          summary: null,
        },
      ],
      boxScore: {
        teamScore: 56,
        opponentScore: 20,
        teamPeriods: [7, 7, 14, 28],
        opponentPeriods: [7, 3, 10, null],
        teamRank: null,
        opponentRank: null,
        team: stats(maryland.id, { rushAttempts: 16, rushYards: 202, rushTds: 2, firstDowns: 28 }),
        opponent: stats(byu.id, { firstDowns: 8, rushAttempts: null, rushYards: 101, rushTds: 1 }),
        teamConfidence: {
          score: 0.94,
          periods: [0.99, 0.99, 0.99, 0.99],
          stats: { rushAttempts: 0.99, rushYards: 0.96, rushTds: 0.99, firstDowns: 0.9999 },
        },
        opponentConfidence: { score: 0.95, periods: [0.99, 0.99, 0.99, null], stats: { firstDowns: 0.93 } },
      },
      issues: [
        {
          area: "box_score",
          side: "opponent",
          field: "rushAttempts",
          message: "No value found for Rushes - Yards - TDs.",
        },
        { area: "score", side: "opponent", field: null, message: "A period score was not found." },
      ],
      sideNote: null,
      players: { passing: [], rushing: [], receiving: [] },
      ...overrides,
    });

    it("fills the score and box score for review, and saves only when you do", async () => {
      const user = userEvent.setup();
      vi.mocked(getGame).mockResolvedValue(page());
      vi.mocked(readScreenshots).mockResolvedValue(read());
      vi.mocked(saveBoxScores).mockResolvedValue(page());
      vi.mocked(recordScreenshotImports).mockResolvedValue();
      renderApp("/games/5");
      const file = new File(["png"], "box-1.png", { type: "image/png" });
      // The reader stays out of the way until Import opens it.
      expect(screen.queryByRole("region", { name: "Import screenshots" })).toBeNull();
      await user.click(await screen.findByRole("button", { name: "Import" }));
      await user.upload(screen.getByLabelText("Screenshots"), file);
      expect(readScreenshots).not.toHaveBeenCalled();
      await user.click(screen.getByRole("button", { name: "Read 1 screenshot" }));

      expect(readScreenshots).toHaveBeenCalledWith(5, [file]);
      const score = await screen.findByRole("form", { name: "Score" });
      expect(within(score).getByLabelText("Maryland final score")).toHaveValue("56");
      expect(within(score).getByLabelText("Maryland final score")).toHaveAttribute("data-read", "true");
      expect(within(score).getByLabelText("Maryland final score")).toHaveAttribute("data-unsure", "true");
      expect(within(score).getByLabelText("Maryland Q1")).not.toHaveAttribute("data-unsure");
      // BYU's row is already flagged for a missing period, so it isn't also marked "fairly sure".
      expect(within(score).getByLabelText("BYU final score")).not.toHaveAttribute("data-unsure");
      expect(within(score).getByLabelText("BYU Q4")).toHaveValue("");
      expect(within(score).getByLabelText("BYU Q4")).toHaveAttribute("data-flagged", "true");
      expect(within(score).getByRole("list", { name: "Score to check" })).toHaveTextContent(
        "BYU: A period score was not found.",
      );

      const box = screen.getByRole("form", { name: "Box score" });
      expect(within(box).getByLabelText("Maryland Rushes - Yards - TDs")).toHaveValue("16-202-2");
      expect(within(box).getByLabelText("Maryland First Downs")).toHaveAttribute("data-read", "true");
      expect(within(box).getByLabelText("Maryland First Downs")).not.toHaveAttribute("data-unsure");
      expect(within(box).getByLabelText("Maryland First Downs")).toHaveAttribute("title", "Read with 99% confidence.");
      // "16-202-2": its least sure part (202, at 0.96) decides the row.
      expect(within(box).getByLabelText("Maryland Rushes - Yards - TDs")).toHaveAttribute("data-unsure", "true");
      // A fairly-sure BYU value is marked too; a flagged one gets only the flag.
      expect(within(box).getByLabelText("BYU First Downs")).toHaveAttribute("data-unsure", "true");
      expect(within(box).getByLabelText("BYU Rushes - Yards - TDs")).not.toHaveAttribute("data-unsure");
      // A row with a value missing is left empty and flagged, never guessed.
      expect(within(box).getByLabelText("BYU Rushes - Yards - TDs")).toHaveValue("");
      expect(within(box).getByLabelText("BYU Rushes - Yards - TDs")).toHaveAttribute("data-flagged", "true");

      const list = screen.getByRole("list", { name: "Screenshots read" });
      expect(list).toHaveTextContent("menu.png:Not a recognized post-game statistics screen.");
      expect(list).toHaveTextContent("box-1.png:Box score· 30 values, 3 read less surely");
      expect(within(list).getByRole("link", { name: "Already read into another game" })).toHaveAttribute(
        "href",
        "/games/7",
      );
      expect(saveGameScore).not.toHaveBeenCalled();
      expect(saveBoxScores).not.toHaveBeenCalled();

      await user.click(within(box).getByRole("button", { name: "Save box score" }));
      expect(saveBoxScores).toHaveBeenCalledWith(
        5,
        expect.objectContaining({ firstDowns: 28, rushAttempts: 16 }),
        expect.objectContaining({ firstDowns: 8 }),
      );
      expect(recordScreenshotImports).toHaveBeenCalledWith(5, [
        { imageHash: hash, screenType: "box_score", teamShown: null },
      ]);
      expect(within(box).getByLabelText("Maryland First Downs")).not.toHaveAttribute("data-read");
    });

    it("fills each team's rank from the box score, keeping a saved rank the screen didn't show", async () => {
      const user = userEvent.setup();
      vi.mocked(getGame).mockResolvedValue(page());
      const box = read().boxScore!;
      vi.mocked(readScreenshots).mockResolvedValue(
        read({
          boxScore: { ...box, teamRank: 5, opponentRank: null, opponentPeriods: [7, 3, 10, 0] },
          issues: [],
        }),
      );
      vi.mocked(saveGameScore).mockResolvedValue(page({ status: "final" }));
      vi.mocked(recordScreenshotImports).mockResolvedValue();
      renderApp("/games/5");
      await user.click(await screen.findByRole("button", { name: "Import" }));
      await user.upload(screen.getByLabelText("Screenshots"), new File(["png"], "box-1.png", { type: "image/png" }));
      await user.click(screen.getByRole("button", { name: "Read 1 screenshot" }));

      const score = await screen.findByRole("form", { name: "Score" });
      expect(within(score).getByLabelText("Maryland rank")).toHaveValue("5");
      expect(within(score).getByLabelText("Maryland rank")).toHaveAttribute("data-read", "true");
      // BYU showed no rank circle: the #12 on the schedule stays, unmarked.
      expect(within(score).getByLabelText("BYU rank")).toHaveValue("12");
      expect(within(score).getByLabelText("BYU rank")).not.toHaveAttribute("data-read");

      await user.click(within(score).getByRole("button", { name: "Save score" }));
      expect(saveGameScore).toHaveBeenCalledWith(5, expect.objectContaining({ teamRank: 5, opponentRank: 12 }));
    });

    it("turns away a rank that isn't a whole number", async () => {
      const user = userEvent.setup();
      vi.mocked(getGame).mockResolvedValue(page());
      renderApp("/games/5");
      const form = await screen.findByRole("form", { name: "Score" });
      await user.type(within(form).getByLabelText("Maryland rank"), "#5");
      await user.click(within(form).getByRole("button", { name: "Save score" }));
      expect(await within(form).findByRole("alert")).toHaveTextContent("Enter ranks as whole numbers");
      expect(saveGameScore).not.toHaveBeenCalled();
    });

    it("says when the teams had to be guessed, and shows a reading error", async () => {
      const user = userEvent.setup();
      vi.mocked(getGame).mockResolvedValue(page());
      vi.mocked(readScreenshots)
        .mockResolvedValueOnce(read({ sideNote: "The team names on the screenshot weren't recognized." }))
        .mockRejectedValueOnce(new CommandError("The recognition engine is not installed.", "unavailable"));
      renderApp("/games/5");
      await user.click(await screen.findByRole("button", { name: "Import" }));
      const input = screen.getByLabelText("Screenshots");

      await user.upload(input, new File(["png"], "box-1.png", { type: "image/png" }));
      await user.click(screen.getByRole("button", { name: "Read 1 screenshot" }));
      expect(await screen.findByText("The team names on the screenshot weren't recognized.")).toBeInTheDocument();

      await user.upload(input, new File(["png"], "box-2.png", { type: "image/png" }));
      await user.click(screen.getByRole("button", { name: "Read 1 screenshot" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("The recognition engine is not installed.");
      // A failed read keeps the screenshots, to try again.
      expect(screen.getByRole("list", { name: "Screenshots to read" })).toHaveTextContent("box-2.png");
    });

    it("fills player lines, matched to the roster, and asks about names it can't place", async () => {
      const user = userEvent.setup();
      const smith = entry(13, "Jalen", "Smith", "WR");
      const smith2 = entry(14, "Jordan", "Smith", "WR");
      vi.mocked(getGame).mockResolvedValue(
        page({
          roster: [washington, hemby, smith, smith2],
          rushing: [{ gameId: 5, playerId: 12, teamId: maryland.id, carries: 3, yards: 10 } as RushingLine],
        }),
      );
      vi.mocked(readScreenshots).mockResolvedValue(
        read({
          boxScore: null,
          players: {
            passing: [
              {
                screenName: "M.Washington",
                player: { kind: "roster", playerId: 11 },
                values: {
                  rating: 182.5,
                  yards: 301,
                  tds: 3,
                  interceptions: 0,
                  long: 61,
                  sacks: 1,
                  completions: 21,
                  attempts: null,
                },
                issues: [{ field: "attempts", message: "ATT value not found." }],
                confidence: { rating: 0.99, yards: 0.92, tds: 0.99 },
              },
            ],
            rushing: [
              {
                screenName: "R.Hemby",
                player: { kind: "roster", playerId: 12 },
                values: { carries: 18, yards: 122, tds: 1 },
                issues: [],
                confidence: {},
              },
            ],
            receiving: [
              {
                screenName: "J.Smith",
                player: { kind: "several", playerIds: [13, 14] },
                values: { receptions: 5, yards: 77 },
                issues: [],
                confidence: {},
              },
            ],
          },
          issues: [{ area: "receiving", side: "team", field: null, message: "Column DROPS not found." }],
        }),
      );
      vi.mocked(savePlayerLines).mockResolvedValue(page());
      vi.mocked(recordScreenshotImports).mockResolvedValue();
      renderApp("/games/5");
      await user.click(await screen.findByRole("button", { name: "Import" }));
      await user.upload(screen.getByLabelText("Screenshots"), new File(["png"], "passing.png", { type: "image/png" }));
      await user.click(screen.getByRole("button", { name: "Read 1 screenshot" }));

      const form = await screen.findByRole("form", { name: "Player statistics" });
      expect(within(form).getByLabelText("Malik Washington Yards")).toHaveValue("301");
      expect(within(form).getByLabelText("Malik Washington Yards")).toHaveAttribute("data-read", "true");
      expect(within(form).getByLabelText("Malik Washington Attempts")).toHaveAttribute("data-flagged", "true");
      expect(within(form).getByLabelText("Malik Washington Yards")).toHaveAttribute("data-unsure", "true");
      expect(within(form).getByLabelText("Malik Washington Yards")).toHaveAttribute(
        "title",
        "Read with 92% confidence.",
      );
      expect(within(form).getByLabelText("Malik Washington Passer rating")).not.toHaveAttribute("data-unsure");
      // Hemby's saved line is updated in place, not added twice.
      expect(within(form).getAllByLabelText(/^Rushing player/)).toHaveLength(1);
      expect(within(form).getByLabelText("Roman Hemby Carries")).toHaveValue("18");
      expect(within(form).getByText(/Several players fit: Jalen Smith, Jordan Smith/)).toBeInTheDocument();
      expect(within(form).getByLabelText("Receiving player 1")).toHaveValue("");
      expect(within(form).getByRole("list", { name: "Player statistics to check" })).toHaveTextContent(
        "Receiving: Column DROPS not found.",
      );

      // Nothing saves until the player is chosen.
      await user.click(within(form).getByRole("button", { name: "Save player statistics" }));
      expect(savePlayerLines).not.toHaveBeenCalled();
      await user.selectOptions(within(form).getByLabelText("Receiving player 1"), "p:13");
      await user.click(within(form).getByRole("button", { name: "Save player statistics" }));
      expect(savePlayerLines).toHaveBeenCalledWith(5, {
        passing: [expect.objectContaining({ playerId: 11, yards: 301, attempts: null })],
        rushing: [expect.objectContaining({ playerId: 12, carries: 18, yards: 122 })],
        receiving: [expect.objectContaining({ playerId: 13, receptions: 5, yards: 77 })],
      });
      expect(recordScreenshotImports).toHaveBeenCalledWith(5, [
        { imageHash: "b".repeat(64), screenType: "passing", teamShown: null },
      ]);
    });

    it("collects pasted, chosen and dropped screenshots, then reads them together", async () => {
      const user = userEvent.setup();
      vi.mocked(getGame).mockResolvedValue(page());
      vi.mocked(readScreenshots).mockResolvedValue(read());
      renderApp("/games/5");
      const input = await screen.findByLabelText("Screenshots");

      // Pasting a screenshot anywhere on the page opens the reader.
      expect(screen.getByRole("button", { name: "Import" })).toHaveAttribute("aria-expanded", "false");
      const pasted = new File(["png"], "image.png", { type: "image/png" });
      fireEvent.paste(window, { clipboardData: { files: [pasted] } });
      expect(await screen.findByRole("region", { name: "Import screenshots" })).toBeVisible();
      expect(screen.getByRole("button", { name: "Import" })).toHaveAttribute("aria-expanded", "true");
      await user.upload(input, new File(["png"], "box-2.png", { type: "image/png" }));
      fireEvent.drop(screen.getByTestId("screenshot-drop"), {
        dataTransfer: {
          files: [new File(["png"], "passing.webp", { type: "image/webp" }), new File(["x"], "notes.txt")],
        },
      });
      // Text pasted into a field is left alone.
      fireEvent.paste(window, { clipboardData: { files: [] } });

      const list = await screen.findByRole("list", { name: "Screenshots to read" });
      expect(
        within(list)
          .getAllByRole("listitem")
          .map((li) => li.textContent),
      ).toEqual(["Pasted screenshot 1.png", "box-2.png", "passing.webp"]);
      await user.click(within(list).getByRole("button", { name: "Remove box-2.png" }));
      await user.click(screen.getByRole("button", { name: "Read 2 screenshots" }));

      const sent = vi.mocked(readScreenshots).mock.calls[0][1];
      expect(sent.map((f) => f.name)).toEqual(["Pasted screenshot 1.png", "passing.webp"]);
      expect(await screen.findByRole("list", { name: "Screenshots read" })).toBeInTheDocument();
      expect(screen.queryByRole("list", { name: "Screenshots to read" })).not.toBeInTheDocument();

      // Closing hides the reader; Import shows it again with what it read.
      await user.click(screen.getByRole("button", { name: "Close import" }));
      expect(screen.queryByRole("region", { name: "Import screenshots" })).toBeNull();
      await user.click(screen.getByRole("button", { name: "Import" }));
      expect(screen.getByRole("list", { name: "Screenshots read" })).toBeVisible();
    });

    it("reads at most 12 screenshots at a time", async () => {
      const user = userEvent.setup();
      vi.mocked(getGame).mockResolvedValue(page());
      renderApp("/games/5");
      const files = Array.from({ length: 13 }, (_, i) => new File(["png"], `shot-${i}.png`, { type: "image/png" }));
      await user.click(await screen.findByRole("button", { name: "Import" }));
      await user.upload(screen.getByLabelText("Screenshots"), files);
      expect(screen.getByRole("alert")).toHaveTextContent("Read at most 12 screenshots at a time.");
      expect(screen.getByRole("button", { name: "Read 12 screenshots" })).toBeInTheDocument();
    });
  });
});
