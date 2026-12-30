import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { advanceSeason, deleteSeason, getSeasonDeletion } from "@/services/career";
import { listDynasties } from "@/services/dynasties";
import { readScheduleScreenshots } from "@/services/recognition";
import { getSchedule, listSeasons, listTeams, saveSchedule } from "@/services/schedule";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import { useUiStore } from "@/stores/uiStore";
import { renderApp } from "@/test/renderApp";
import type { DynastySummary, Team } from "@/types/dynasty";
import type { RecognizedSchedule, RecognizedWeek } from "@/types/recognition";
import type { Schedule, ScheduleGame, ScheduleWeek } from "@/types/schedule";

vi.mock("@/services/dynasties", () => ({
  listFbsTeams: vi.fn(),
  listDynasties: vi.fn(),
  startDynasty: vi.fn(),
  selectDynasty: vi.fn(),
  updateDynasty: vi.fn(),
  deleteDynasty: vi.fn(),
}));
vi.mock("@/services/career", () => ({
  getCareer: vi.fn(),
  advanceSeason: vi.fn(),
  getSeasonDeletion: vi.fn(),
  deleteSeason: vi.fn(),
  recordNewJob: vi.fn(),
  leaveJob: vi.fn(),
  undoJobChange: vi.fn(),
  getCareerDashboard: vi.fn(),
}));
vi.mock("@/services/recognition", () => ({
  getRecognitionStatus: vi.fn(),
  readScreenshots: vi.fn(),
  readScheduleScreenshots: vi.fn(),
  readRosterScreenshots: vi.fn(),
  recordScreenshotImports: vi.fn(),
}));
vi.mock("@/services/schedule", () => ({
  listSeasons: vi.fn(),
  listTeams: vi.fn(),
  getSchedule: vi.fn(),
  saveSchedule: vi.fn(),
}));

function team(id: number, schoolName: string, conference: string | null, fcs = false): Team {
  return { id, dynastyId: 1, schoolName, nickname: null, abbreviation: null, conference, fcs, replacedSchool: null };
}

const maryland = { ...team(1, "Maryland", "Big Ten"), abbreviation: "UMD" };
const byu = team(2, "BYU", "Big 12");
const michigan = team(3, "Michigan", "Big Ten");
const fcs = team(4, "FCS", null, true);

const terps: DynastySummary = {
  dynasty: { id: 1, name: "Terps", gameTitle: "College Football 26", startYear: 2026, createdAt: "", updatedAt: "" },
  coach: { id: 1, dynastyId: 1, firstName: "Cam", lastName: "Cosmic", archetype: null, notes: null },
  currentJob: { team: maryland, role: "head_coach", sinceYear: 2026 },
  seasonCount: 1,
  latestSeasonYear: 2026,
  record: { wins: 0, losses: 0 },
};

function calendar(): ScheduleWeek[] {
  const weeks: ScheduleWeek[] = [];
  for (let week = 0; week <= 15; week++) weeks.push({ week, label: `Week ${week}`, kind: "regular_season", game: null });
  weeks.push({ week: 16, label: "Conference Championship", kind: "conference_championship", game: null });
  for (let n = 1; n <= 4; n++) weeks.push({ week: 16 + n, label: `Bowl Week ${n}`, kind: "bowl", game: null });
  return weeks;
}

function game(id: number, opponent: Team, overrides: Partial<ScheduleGame> = {}): ScheduleGame {
  return {
    id,
    opponent,
    location: "home",
    phase: "regular_season",
    name: null,
    teamRank: null,
    opponentRank: null,
    teamScore: null,
    opponentScore: null,
    outcome: null,
    simulated: false,
    conferenceGame: false,
    hasStats: false,
    hasPeriodScores: false,
    coached: true,
    ...overrides,
  };
}

function schedule(games: Record<number, ScheduleGame>, wins = 0, losses = 0): Schedule {
  return {
    season: { id: 10, dynastyId: 1, year: 2026, dynastyYear: 1, hasWeek15: true },
    team: maryland,
    role: "head_coach",
    weeks: calendar().map((w) => ({ ...w, game: games[w.week] ?? null })),
    wins,
    losses,
  };
}

const played = schedule(
  {
    1: game(100, fcs, { teamScore: 52, opponentScore: 3, outcome: "win" }),
    2: game(101, michigan, {
      location: "away",
      opponentRank: 8,
      teamScore: 17,
      opponentScore: 24,
      outcome: "loss",
      simulated: true,
      conferenceGame: true,
    }),
    3: game(102, byu),
    17: game(103, byu, { location: "neutral", phase: "playoff", name: "Rose Bowl" }),
  },
  1,
  1,
);

function rowOf(label: string) {
  return screen.getByRole("rowheader", { name: label }).closest("tr") as HTMLElement;
}

describe("schedule", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    useUiStore.setState({ showScheduleRanks: false });
    vi.mocked(listDynasties).mockResolvedValue([terps]);
    vi.mocked(listSeasons).mockResolvedValue([{ id: 10, dynastyId: 1, year: 2026, dynastyYear: 1, hasWeek15: true }]);
    vi.mocked(listTeams).mockResolvedValue([byu, fcs, maryland, michigan]);
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("shows games, results, and byes for the coach's team", async () => {
    vi.mocked(getSchedule).mockResolvedValue(played);
    renderApp("/schedule");

    expect(await screen.findByText("2026 · Maryland · Head coach · 1–1 (0–1 conference)")).toBeInTheDocument();
    expect(rowOf("Week 0")).toHaveTextContent("Bye");
    expect(rowOf("Week 1")).toHaveTextContent("vsFCS opponent");
    expect(rowOf("Week 1")).toHaveTextContent("W52–3");
    expect(rowOf("Week 2")).toHaveTextContent("@#8 Michigan");
    expect(rowOf("Week 2")).toHaveTextContent("L17–24");
    expect(within(rowOf("Week 2")).getByText("Simulated")).toBeInTheDocument();
    expect(within(rowOf("Week 2")).getByText("Conf")).toBeInTheDocument();
    expect(rowOf("Week 3")).toHaveTextContent("Not played yet");
    expect(rowOf("Bowl Week 1")).toHaveTextContent("Rose Bowl");
    expect(within(rowOf("Bowl Week 1")).getByText("CFP")).toBeInTheDocument();
    // Each game has a Box Score button that opens it; byes don't.
    expect(screen.getByRole("link", { name: "Box Score, Week 2" })).toHaveAttribute("href", "/games/101");
    expect(within(rowOf("Week 0")).queryByRole("link")).toBeNull();
    // Empty postseason weeks are left out of the schedule.
    expect(screen.queryByRole("rowheader", { name: "Conference Championship" })).toBeNull();
  });

  it("leaves Week 15 out of a season that skips it", async () => {
    const skips = schedule({});
    skips.season = { ...skips.season, hasWeek15: false };
    vi.mocked(getSchedule).mockResolvedValue(skips);
    renderApp("/schedule");

    expect(await screen.findByRole("rowheader", { name: "Week 14" })).toBeInTheDocument();
    expect(screen.queryByRole("rowheader", { name: "Week 15" })).toBeNull();
  });

  it("fills in the season from the grid", async () => {
    const user = userEvent.setup();
    vi.mocked(getSchedule).mockResolvedValue(schedule({}));
    vi.mocked(saveSchedule).mockResolvedValue(
      schedule({ 1: game(100, byu, { teamScore: 31, opponentScore: 28, outcome: "win" }) }, 1, 0),
    );
    renderApp("/schedule");

    await user.click(await screen.findByRole("button", { name: "Edit schedule" }));
    const form = screen.getByRole("form", { name: "Edit schedule" });
    // The coach's own team is not an opponent; FCS is.
    const opponent = within(form).getByLabelText("Week 1 opponent");
    expect(within(opponent).queryByRole("option", { name: "Maryland" })).toBeNull();
    expect(within(opponent).getByRole("option", { name: "FCS" })).toBeInTheDocument();
    // Score fields stay off until there is an opponent.
    expect(within(form).getByLabelText("Week 1 UMD score")).toBeDisabled();

    await user.selectOptions(opponent, "BYU");
    await user.type(within(form).getByLabelText("Week 1 UMD score"), "31");
    await user.type(within(form).getByLabelText("Week 1 opponent score"), "28");
    await user.click(within(form).getByLabelText("Week 1 simulated"));
    await user.click(within(form).getByRole("button", { name: "Save schedule" }));

    const [seasonId, rows] = vi.mocked(saveSchedule).mock.calls[0];
    expect(seasonId).toBe(10);
    expect(rows).toHaveLength(21);
    expect(rows[1]).toEqual({
      week: 1,
      opponentId: 2,
      location: "home",
      phase: "regular_season",
      name: null,
      teamRank: null,
      opponentRank: null,
      teamScore: 31,
      opponentScore: 28,
      simulated: true,
    });
    expect(rows[0].opponentId).toBeNull();
    expect(rows[17].phase).toBe("bowl");
    expect(await screen.findByText("2026 · Maryland · Head coach · 1–0")).toBeInTheDocument();
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("shows ranks only when asked", async () => {
    const user = userEvent.setup();
    vi.mocked(getSchedule).mockResolvedValue(played);
    renderApp("/schedule");

    await user.click(await screen.findByRole("button", { name: "Edit schedule" }));
    expect(screen.queryByLabelText("Week 2 opponent rank")).toBeNull();
    await user.click(screen.getByLabelText("Show ranks"));
    expect(screen.getByLabelText("Week 2 opponent rank")).toHaveValue("8");
    expect(useUiStore.getState().showScheduleRanks).toBe(true);
  });

  it("puts the backend's message on the week it names", async () => {
    const user = userEvent.setup();
    vi.mocked(getSchedule).mockResolvedValue(played);
    vi.mocked(saveSchedule).mockRejectedValue(
      new CommandError("Week 3: college football games cannot end in a tie.", "validation", "week3.opponentScore"),
    );
    renderApp("/schedule");

    await user.click(await screen.findByRole("button", { name: "Edit schedule" }));
    await user.type(screen.getByLabelText("Week 3 UMD score"), "21");
    await user.type(screen.getByLabelText("Week 3 opponent score"), "21");
    await user.click(screen.getByRole("button", { name: "Save schedule" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Week 3: college football games cannot end in a tie.");
    expect(screen.getByLabelText("Week 3 opponent score")).toHaveAttribute("aria-invalid", "true");
  });

  it("catches scores that are not numbers before saving", async () => {
    const user = userEvent.setup();
    vi.mocked(getSchedule).mockResolvedValue(played);
    renderApp("/schedule");

    await user.click(await screen.findByRole("button", { name: "Edit schedule" }));
    await user.type(screen.getByLabelText("Week 3 UMD score"), "ten");
    await user.click(screen.getByRole("button", { name: "Save schedule" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Week 3: scores must be whole numbers.");
    expect(saveSchedule).not.toHaveBeenCalled();
  });

  it("lets a game with statistics get a new opponent without asking", async () => {
    const user = userEvent.setup();
    vi.mocked(getSchedule).mockResolvedValue(schedule({ 3: game(102, byu, { hasStats: true }) }));
    vi.mocked(saveSchedule).mockResolvedValue(schedule({ 3: game(102, michigan, { hasStats: true }) }));
    renderApp("/schedule");

    await user.click(await screen.findByRole("button", { name: "Edit schedule" }));
    const form = screen.getByRole("form", { name: "Edit schedule" });
    const opponent = within(form).getByLabelText("Week 3 opponent");
    expect(opponent).toBeEnabled();
    await user.selectOptions(opponent, "Michigan");
    await user.click(within(form).getByRole("button", { name: "Save schedule" }));

    expect(screen.queryByRole("group", { name: "Confirm schedule changes" })).toBeNull();
    const [, rows, , discard] = vi.mocked(saveSchedule).mock.calls[0];
    expect(rows[3].opponentId).toBe(3);
    expect(discard).toBe(false);
  });

  it("asks before removing a game with statistics or clearing quarter scores", async () => {
    const user = userEvent.setup();
    vi.mocked(getSchedule).mockResolvedValue(
      schedule({
        3: game(102, byu, { hasStats: true }),
        4: game(103, michigan, { teamScore: 24, opponentScore: 21, outcome: "win", hasPeriodScores: true }),
      }),
    );
    vi.mocked(saveSchedule).mockResolvedValue(schedule({}));
    renderApp("/schedule");

    await user.click(await screen.findByRole("button", { name: "Edit schedule" }));
    const form = screen.getByRole("form", { name: "Edit schedule" });
    await user.selectOptions(within(form).getByLabelText("Week 3 opponent"), "Bye");
    const score = within(form).getByLabelText("Week 4 UMD score");
    await user.clear(score);
    await user.type(score, "27");
    await user.click(within(form).getByRole("button", { name: "Save schedule" }));

    const confirm = screen.getByRole("group", { name: "Confirm schedule changes" });
    expect(confirm).toHaveTextContent("Week 3: the game against BYU is removed, with its box score and player stats.");
    expect(confirm).toHaveTextContent("Week 4: the new final score clears the quarter-by-quarter scores");
    expect(saveSchedule).not.toHaveBeenCalled();

    // Going back keeps the edits; saving again asks again.
    await user.click(within(confirm).getByRole("button", { name: "Keep editing" }));
    expect(within(form).getByLabelText("Week 4 UMD score")).toHaveValue("27");
    await user.click(within(form).getByRole("button", { name: "Save schedule" }));
    await user.click(screen.getByRole("button", { name: "Save anyway" }));

    const [, rows, , discard] = vi.mocked(saveSchedule).mock.calls[0];
    expect(rows[3].opponentId).toBeNull();
    expect(rows[4].teamScore).toBe(27);
    expect(discard).toBe(true);
  });

  it("greys out games after the coach was fired and leaves them out of the record", async () => {
    vi.mocked(getSchedule).mockResolvedValue(
      schedule(
        {
          1: game(100, byu, { teamScore: 31, opponentScore: 28, outcome: "win" }),
          9: game(101, michigan, { teamScore: 35, opponentScore: 7, outcome: "win", conferenceGame: true, coached: false }),
        },
        1,
        0,
      ),
    );
    renderApp("/schedule");

    expect(await screen.findByText("2026 · Maryland · Head coach · 1–0")).toBeInTheDocument();
    expect(rowOf("Week 9")).toHaveClass("opacity-50");
    expect(within(rowOf("Week 9")).getByText("Not coaching")).toBeInTheDocument();
    expect(rowOf("Week 1")).not.toHaveClass("opacity-50");
  });

  it("advances to the next season", async () => {
    const user = userEvent.setup();
    const season2027 = { id: 11, dynastyId: 1, year: 2027, dynastyYear: 2, hasWeek15: true };
    vi.mocked(getSchedule).mockImplementation(async (id) =>
      id === 11 ? { ...schedule({}), season: season2027 } : played,
    );
    vi.mocked(advanceSeason).mockResolvedValue(season2027);
    renderApp("/schedule");

    await user.click(await screen.findByRole("button", { name: "Advance to 2027" }));
    expect(advanceSeason).toHaveBeenCalledWith(1);

    // The new season opens once the dynasty reports two seasons.
    vi.mocked(listSeasons).mockResolvedValue([{ id: 10, dynastyId: 1, year: 2026, dynastyYear: 1, hasWeek15: true }, season2027]);
    vi.mocked(listDynasties).mockResolvedValue([{ ...terps, seasonCount: 2, latestSeasonYear: 2027 }]);
    await useDynastyStore.getState().load();

    expect(await screen.findByText("2027 · Maryland · Head coach")).toBeInTheDocument();
    expect(screen.getByLabelText("Season")).toHaveValue("11");
    expect(screen.getByRole("button", { name: "Advance to 2028" })).toBeInTheDocument();
  });

  it("deletes the latest season after showing what goes with it", async () => {
    const user = userEvent.setup();
    const season2026 = { id: 10, dynastyId: 1, year: 2026, dynastyYear: 1, hasWeek15: true };
    const season2027 = { id: 11, dynastyId: 1, year: 2027, dynastyYear: 2, hasWeek15: true };
    vi.mocked(listSeasons).mockResolvedValue([season2026, season2027]);
    vi.mocked(listDynasties).mockResolvedValue([{ ...terps, seasonCount: 2, latestSeasonYear: 2027 }]);
    vi.mocked(getSchedule).mockImplementation(async (id) =>
      id === 11 ? { ...schedule({}), season: season2027 } : played,
    );
    const deletion = {
      season: season2027,
      games: 2,
      rosterPlayers: 5,
      playersRemoved: 1,
      polls: 0,
      allAmericans: 0,
      playoff: false,
      seasonTotals: false,
      scoutedRosters: 0,
      jobChanges: ["The move to Michigan is undone, so the coach is back at Maryland."],
    };
    vi.mocked(getSeasonDeletion).mockResolvedValue(deletion);
    vi.mocked(deleteSeason).mockResolvedValue(deletion);
    renderApp("/schedule");

    await user.click(await screen.findByRole("button", { name: "Delete 2027" }));
    const confirm = await screen.findByRole("group", { name: "Delete 2027" });
    expect(getSeasonDeletion).toHaveBeenCalledWith(11);
    const removed = await within(confirm).findByRole("list", { name: "What is deleted" });
    expect(within(removed).getByText("2 games on the schedule, with their box scores and player stats")).toBeInTheDocument();
    expect(
      within(removed).getByText(
        "The roster of 5 players; 1 player who appears in no other season is removed from the dynasty",
      ),
    ).toBeInTheDocument();
    expect(within(confirm).getByText(deletion.jobChanges[0])).toBeInTheDocument();
    expect(deleteSeason).not.toHaveBeenCalled();

    vi.mocked(listSeasons).mockResolvedValue([season2026]);
    vi.mocked(listDynasties).mockResolvedValue([terps]);
    await user.click(within(confirm).getByRole("button", { name: "Delete 2027" }));
    expect(deleteSeason).toHaveBeenCalledWith(11);
    expect(await screen.findByRole("status")).toHaveTextContent("Deleted the 2027 season.");
    expect(await screen.findByRole("button", { name: "Advance to 2027" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete 2026" })).not.toBeInTheDocument();
  });

  it("does not offer to delete the dynasty's only season", async () => {
    renderApp("/schedule");
    expect(await screen.findByRole("button", { name: "Advance to 2027" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete 2026" })).not.toBeInTheDocument();
  });

  describe("reading schedule screenshots", () => {
    function readWeek(week: number, overrides: Partial<RecognizedWeek> = {}): RecognizedWeek {
      return {
        week,
        bye: false,
        opponentShown: null,
        opponentId: null,
        location: "home",
        teamScore: null,
        opponentScore: null,
        phase: null,
        confidence: { opponentId: 0.99, location: 1, score: 0.99 },
        issues: [],
        ...overrides,
      };
    }

    function readResult(weeks: RecognizedWeek[], overrides: Partial<RecognizedSchedule> = {}): RecognizedSchedule {
      return {
        screens: [
          {
            name: "Pasted screenshot 1.png",
            screenType: null,
            imageHash: "a".repeat(64),
            problem: null,
            earlierGameIds: [],
            readBefore: false,
            summary: { values: 9, fairlySure: 1, unclear: 0 },
          },
        ],
        weeks,
        issues: [],
        teamNote: null,
        hasWeek15: null,
        summary: null,
        ...overrides,
      };
    }

    async function readInto(read: RecognizedSchedule, games: Record<number, ScheduleGame> = {}) {
      const user = userEvent.setup();
      vi.mocked(getSchedule).mockResolvedValue(schedule(games));
      vi.mocked(readScheduleScreenshots).mockResolvedValue(read);
      renderApp("/schedule");
      // Import opens the editor with its screenshot reader.
      await user.click(await screen.findByRole("button", { name: "Import" }));
      expect(screen.getByRole("region", { name: "Import screenshots" })).toBeVisible();
      const file = new File(["png"], "schedule.png", { type: "image/png" });
      await user.upload(screen.getByLabelText("Screenshots"), file);
      await user.click(screen.getByRole("button", { name: "Read 1 screenshot" }));
      const form = screen.getByRole("form", { name: "Edit schedule" });
      return { user, form, file };
    }

    it("fills the grid for review and saves only on Save", async () => {
      const read = readResult([
        readWeek(0, { bye: true, confidence: {} }),
        readWeek(1, { opponentShown: "BYU", opponentId: 2, teamScore: 49, opponentScore: 10 }),
        readWeek(2, {
          opponentShown: "Michigan",
          opponentId: 3,
          location: "away",
          teamScore: 17,
          opponentScore: 24,
          confidence: { opponentId: 0.99, location: 1, score: 0.93 },
        }),
        readWeek(3, { opponentShown: "BYU", opponentId: 2 }),
      ]);
      vi.mocked(saveSchedule).mockResolvedValue(schedule({}));
      const { user, form, file } = await readInto(read);

      expect(readScheduleScreenshots).toHaveBeenCalledWith(10, [file]);
      expect(await screen.findByText(/4 weeks read \(3 games\)/)).toBeInTheDocument();
      expect(within(form).getByLabelText("Week 1 opponent")).toHaveValue("2");
      expect(within(form).getByLabelText("Week 1 opponent")).toHaveAttribute("data-read", "true");
      expect(within(form).getByLabelText("Week 1 UMD score")).toHaveValue("49");
      expect(within(form).getByLabelText("Week 1 opponent score")).toHaveValue("10");
      expect(within(form).getByLabelText("Week 2 site")).toHaveValue("away");
      // Only fairly sure of week 2's score: a dashed outline and how sure it was.
      expect(within(form).getByLabelText("Week 2 UMD score")).toHaveAttribute("data-unsure", "true");
      expect(within(form).getByLabelText("Week 2 UMD score")).toHaveAttribute("title", "Read with 93% confidence.");
      // A game not played yet has no score.
      expect(within(form).getByLabelText("Week 3 UMD score")).toHaveValue("");
      expect(saveSchedule).not.toHaveBeenCalled();

      await user.click(within(form).getByRole("button", { name: "Save schedule" }));
      const rows = vi.mocked(saveSchedule).mock.calls[0][1];
      expect(rows[1]).toMatchObject({ week: 1, opponentId: 2, location: "home", teamScore: 49, opponentScore: 10 });
      expect(rows[2]).toMatchObject({ week: 2, opponentId: 3, location: "away", teamScore: 17, opponentScore: 24 });
      expect(rows[3]).toMatchObject({ week: 3, opponentId: 2, teamScore: null, opponentScore: null });
    });

    it("flags what it couldn't settle instead of guessing", async () => {
      const read = readResult(
        [
          readWeek(1, {
            opponentShown: "Wake Forrest",
            issues: [
              {
                field: "opponentId",
                message: '"Wake Forrest" isn\'t a team in this dynasty. Pick the opponent, or add the name to its team on the Teams page.',
              },
            ],
          }),
          readWeek(2, { bye: true, confidence: {} }),
          readWeek(3, { opponentShown: "Michigan", opponentId: 3 }),
        ],
        { teamNote: "These screenshots show Michigan's schedule, not Maryland's. Check that you picked the right season." },
      );
      const { form } = await readInto(read, {
        2: game(101, michigan),
        3: game(102, byu, { hasStats: true }),
      });

      expect(await screen.findByText(/These screenshots show Michigan's schedule/)).toBeInTheDocument();
      // No match: left empty and flagged, with the reason.
      expect(within(form).getByLabelText("Week 1 opponent")).toHaveValue("");
      expect(within(form).getByLabelText("Week 1 opponent")).toHaveAttribute("data-flagged", "true");
      expect(screen.getByRole("list", { name: "Week 1 notes" })).toHaveTextContent("Wake Forrest");
      // A bye on the screenshot doesn't delete the game already there.
      expect(within(form).getByLabelText("Week 2 opponent")).toHaveValue("3");
      expect(screen.getByRole("list", { name: "Week 2 notes" })).toHaveTextContent("shows a bye");
      // A game with statistics keeps its opponent until the user picks the new one.
      expect(within(form).getByLabelText("Week 3 opponent")).toHaveValue("2");
      expect(screen.getByRole("list", { name: "Week 3 notes" })).toHaveTextContent("the box score moves with it");
    });

    it("fills the national championship as a neutral-site playoff game", async () => {
      const read = readResult([
        readWeek(17, { bye: true, confidence: {} }),
        readWeek(18, { opponentShown: "BYU", opponentId: 2, teamScore: 59, opponentScore: 10 }),
        readWeek(20, {
          opponentShown: "Michigan",
          opponentId: 3,
          location: "neutral",
          phase: "playoff",
          teamScore: 45,
          opponentScore: 7,
        }),
      ]);
      const { form } = await readInto(read);

      expect(await within(form).findByLabelText("Bowl Week 4 opponent")).toHaveValue("3");
      expect(within(form).getByLabelText("Bowl Week 4 site")).toHaveValue("neutral");
      expect(within(form).getByLabelText("Bowl Week 4 game type")).toHaveValue("playoff");
      // Other bowl weeks keep the default game type, to change by hand when it was a playoff game.
      expect(within(form).getByLabelText("Bowl Week 2 game type")).toHaveValue("bowl");
      expect(within(form).getByLabelText("Bowl Week 1 opponent")).toHaveValue("");
    });

    it("hides Week 15 when the screenshots show the season skips it", async () => {
      const read = readResult(
        [readWeek(13, { opponentShown: "BYU", opponentId: 2 }), readWeek(16, { bye: true, confidence: {} })],
        { hasWeek15: false },
      );
      vi.mocked(saveSchedule).mockResolvedValue(schedule({}));
      const { user, form } = await readInto(read);

      expect(await within(form).findByLabelText("Week 13 opponent")).toHaveValue("2");
      expect(within(form).queryByLabelText("Week 15 opponent")).not.toBeInTheDocument();
      const week15 = within(form).getByRole("checkbox", { name: "Week 15" });
      expect(week15).not.toBeChecked();
      expect(screen.getByText(/this season skips that week/)).toBeInTheDocument();

      // Ticking it brings the week back.
      await user.click(week15);
      expect(within(form).getByLabelText("Week 15 opponent")).toBeInTheDocument();
      await user.click(week15);

      await user.click(screen.getByRole("button", { name: "Save schedule" }));
      expect(vi.mocked(saveSchedule).mock.calls[0][2]).toBe(false);
    });
  });
});
