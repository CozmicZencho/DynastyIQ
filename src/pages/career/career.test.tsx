import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getCareer, getCareerDashboard, leaveJob, recordNewJob, undoJobChange } from "@/services/career";
import { listDynasties } from "@/services/dynasties";
import { getSeasonCalendar, listSeasons, listTeams } from "@/services/schedule";
import { getTeamTrends } from "@/services/teamTrends";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import { renderApp } from "@/test/renderApp";
import type { Career, CareerDashboard, CareerJob, CoachingStint } from "@/types/career";
import type { DynastySummary, Team } from "@/types/dynasty";
import type { CalendarWeek } from "@/types/schedule";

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
vi.mock("@/services/teamTrends", () => ({ getTeamTrends: vi.fn() }));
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

function team(id: number, schoolName: string, conference: string | null, fcs = false): Team {
  return { id, dynastyId: 1, schoolName, nickname: null, abbreviation: null, conference, fcs, replacedSchool: null };
}
const maryland = team(1, "Maryland", "Big Ten");
const oregon = team(2, "Oregon", "Big Ten");
const byu = team(3, "BYU", "Big 12");
const fcs = team(4, "FCS", null, true);

const coach = { id: 7, dynastyId: 1, firstName: "Cam", lastName: "Cosmic", archetype: null, notes: null };
const summary: DynastySummary = {
  dynasty: { id: 1, name: "Terps", gameTitle: "College Football 26", startYear: 2026, createdAt: "", updatedAt: "" },
  coach,
  currentJob: { team: maryland, role: "offensive_coordinator", sinceYear: 2026 },
  seasonCount: 2,
  latestSeasonYear: 2027,
  record: { wins: 10, losses: 3 },
};

const calendar: CalendarWeek[] = [
  ...Array.from({ length: 16 }, (_, week) => ({ week, label: `Week ${week}`, kind: "regular_season" as const })),
  { week: 16, label: "Conference Championship", kind: "conference_championship" },
  ...[1, 2, 3, 4].map((n) => ({ week: 16 + n, label: `Bowl Week ${n}`, kind: "bowl" as const })),
];

function stint(overrides: Partial<CoachingStint>): CoachingStint {
  return {
    id: 1,
    coachId: 7,
    teamId: 1,
    role: "offensive_coordinator",
    startSeasonId: 1,
    startWeek: 0,
    endSeasonId: null,
    endWeek: null,
    endReason: null,
    startYear: 2026,
    endYear: null,
    ...overrides,
  };
}

function job(t: Team, s: Partial<CoachingStint>, wins: number, losses: number): CareerJob {
  return { team: t, stint: stint({ teamId: t.id, ...s }), record: { wins, losses } };
}

const oneJob: Career = {
  coach,
  jobs: [job(maryland, {}, 10, 3)],
  record: { wins: 10, losses: 3 },
  lastChange: null,
};

const moved: Career = {
  coach,
  jobs: [
    job(maryland, { endSeasonId: 2, endWeek: 20, endReason: "hired_away", endYear: 2027 }, 10, 3),
    job(oregon, { id: 2, role: "head_coach", startSeasonId: 3, startYear: 2028 }, 0, 0),
  ],
  record: { wins: 10, losses: 3 },
  lastChange: "Undo the move to Oregon",
};

function jobsTable() {
  return screen.getByRole("table", { name: "Coaching jobs" });
}

describe("career", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
    vi.mocked(listSeasons).mockResolvedValue([
      { id: 1, dynastyId: 1, year: 2026, dynastyYear: 1, hasWeek15: true },
      { id: 2, dynastyId: 1, year: 2027, dynastyYear: 2, hasWeek15: true },
    ]);
    vi.mocked(listTeams).mockResolvedValue([byu, fcs, maryland, oregon]);
    vi.mocked(getSeasonCalendar).mockResolvedValue(calendar);
    vi.mocked(getTeamTrends).mockResolvedValue({ seasons: [] });
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("lists the coach's jobs and record", async () => {
    vi.mocked(getCareer).mockResolvedValue(moved);
    renderApp("/career");

    expect(await screen.findByText("Coach Cam Cosmic · 10–3 career")).toBeInTheDocument();
    const rows = within(jobsTable()).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("2026–2027MarylandOffensive coordinator10–3Hired away after 2027");
    expect(rows[2]).toHaveTextContent("2028–presentOregonHead coach0–0Current");
  });

  it("shows records by kind of game, role, school, and season, with titles", async () => {
    const r = (wins: number, losses: number) => ({ wins, losses });
    const none = r(0, 0);
    const dashboard: CareerDashboard = {
      coach,
      splits: {
        overall: r(5, 2),
        conference: r(2, 1),
        regularSeason: r(2, 2),
        conferenceChampionship: r(1, 0),
        bowl: r(1, 0),
        playoff: r(1, 0),
        vsRanked: r(1, 1),
        vsTop10: r(1, 1),
        home: r(2, 0),
        away: r(0, 1),
        neutral: r(3, 1),
        ranksRecorded: true,
      },
      byRole: [
        { role: "head_coach", seasons: 1, record: r(1, 1), conferenceTitles: 0, nationalTitles: 1 },
        { role: "offensive_coordinator", seasons: 1, record: r(4, 1), conferenceTitles: 1, nationalTitles: 0 },
      ],
      bySchool: [
        {
          team: maryland,
          roles: ["offensive_coordinator", "head_coach"],
          firstYear: 2026,
          lastYear: null,
          seasons: 2,
          record: r(5, 2),
          conferenceTitles: 1,
          nationalTitles: 1,
        },
      ],
      seasons: [
        {
          seasonId: 1,
          year: 2026,
          team: maryland,
          role: "offensive_coordinator",
          record: r(4, 1),
          conferenceRecord: r(2, 1),
          finalRank: null,
          conferenceTitle: true,
          nationalTitle: false,
          leftDuringSeason: false,
        },
        {
          seasonId: 2,
          year: 2027,
          team: maryland,
          role: "head_coach",
          record: r(1, 1),
          conferenceRecord: none,
          finalRank: { teamSeasonId: 9, poll: "ap", moment: "final", rank: 1 },
          conferenceTitle: false,
          nationalTitle: true,
          leftDuringSeason: false,
        },
      ],
      postseason: [
        {
          gameId: 40,
          year: 2026,
          team: maryland,
          role: "offensive_coordinator",
          phase: "bowl",
          name: "Pinstripe Bowl",
          opponent: byu,
          teamRank: null,
          opponentRank: 12,
          teamScore: 17,
          opponentScore: 14,
          outcome: "win",
        },
      ],
    };
    vi.mocked(getCareer).mockResolvedValue(oneJob);
    vi.mocked(getCareerDashboard).mockResolvedValue(dashboard);
    renderApp("/career");

    const tile = await screen.findByRole("group", { name: "Career record" });
    expect(tile).toHaveTextContent("5–2.714");
    expect(screen.getByRole("group", { name: "National titles" })).toHaveTextContent("1");

    const splits = screen.getByRole("table", { name: "Records by kind of game" });
    expect(within(splits).getByRole("row", { name: /Against ranked teams/ })).toHaveTextContent("1–1.500");
    expect(within(splits).getByRole("row", { name: /Bowl games/ })).toHaveTextContent("1–01.000");

    const roles = within(screen.getByRole("table", { name: "Records by role" })).getAllByRole("row");
    expect(roles[1]).toHaveTextContent("Head coach11–1.500National");
    expect(roles[2]).toHaveTextContent("Offensive coordinator14–1.800Conference");

    const schools = within(screen.getByRole("table", { name: "Records by school" })).getAllByRole("row");
    expect(schools[1]).toHaveTextContent("MarylandOC, HC2026–present5–2.714");

    const seasons = within(screen.getByRole("table", { name: "Season by season" })).getAllByRole("row");
    expect(seasons[2]).toHaveTextContent("2027MarylandHead coach1–10–0#1APNational");

    const bowl = within(screen.getByRole("table", { name: "Postseason games" })).getAllByRole("row")[1];
    expect(bowl).toHaveTextContent("2026Pinstripe BowlMaryland#12 BYUW 17–14");
    expect(within(bowl).getByRole("link")).toHaveAttribute("href", "/games/40");

    // The trophy case: newest first, the bowl linked to its game.
    const trophies = within(screen.getByRole("list", { name: "Trophies" })).getAllByRole("listitem");
    expect(trophies.map((t) => t.textContent)).toEqual([
      "2027 National championshipMaryland",
      "2026 Big Ten championshipMaryland",
      "2026 Pinstripe BowlMaryland · Beat BYU 17–14",
    ]);

    // Seasons ranked: 2027 (1–1, No. 1, national title) scores above 2026 (4–1, conference title).
    const ranked = within(await screen.findByRole("table", { name: "Your seasons ranked" })).getAllByRole("row");
    expect(ranked[1]).toHaveTextContent("12027 Maryland1–1No. 1–National52.0");
    expect(ranked[2]).toHaveTextContent("22026 Maryland4–1––Conference40.0");

    // Coaching progression: the career record after each season, and the role change marked as a new job.
    const progression = within(screen.getByRole("table", { name: "Coaching progression by season" })).getAllByRole("row");
    expect(progression[1]).toHaveTextContent("2026Maryland, offensive coordinator4–180%4–180%—");
    expect(progression[2]).toHaveTextContent("2027Maryland, head coachNew job1–150%5–271%No. 1");
    expect(screen.getByText(/Down 30 points since 2026\./)).toBeInTheDocument();
  });

  it("says ranked records need ranks when no game has one", async () => {
    const r = (wins: number, losses: number) => ({ wins, losses });
    const none = r(0, 0);
    const dashboard: CareerDashboard = {
      coach,
      splits: {
        overall: r(12, 0),
        conference: r(8, 0),
        regularSeason: r(12, 0),
        conferenceChampionship: none,
        bowl: none,
        playoff: none,
        vsRanked: none,
        vsTop10: none,
        home: r(6, 0),
        away: r(6, 0),
        neutral: none,
        ranksRecorded: false,
      },
      byRole: [],
      bySchool: [],
      seasons: [],
      postseason: [],
    };
    vi.mocked(getCareer).mockResolvedValue(oneJob);
    vi.mocked(getCareerDashboard).mockResolvedValue(dashboard);
    renderApp("/career");

    expect(await screen.findByRole("group", { name: "Against ranked teams" })).toHaveTextContent("—No ranks entered");
    const splits = screen.getByRole("table", { name: "Records by kind of game" });
    expect(within(splits).getByRole("row", { name: /Against the top 10/ })).toHaveTextContent("Against the top 10——");
    expect(within(splits).getByRole("link", { name: "Schedule" })).toHaveAttribute("href", "/schedule");
  });

  it("records a new job that starts the next season", async () => {
    const user = userEvent.setup();
    vi.mocked(getCareer).mockResolvedValueOnce(oneJob).mockResolvedValue(moved);
    vi.mocked(recordNewJob).mockResolvedValue(moved);
    renderApp("/career");

    await user.click(await screen.findByRole("button", { name: "Record a new job" }));
    const form = screen.getByRole("form", { name: "Record a new job" });
    expect(within(form).getByText("Starts in Week 0 of 2028.")).toBeInTheDocument();
    // The FCS opponent cannot be the coach's team.
    expect(within(form).queryByRole("option", { name: "FCS" })).toBeNull();

    await user.selectOptions(within(form).getByLabelText("New team"), "Oregon");
    await user.click(within(form).getByLabelText("Head coach"));
    await user.click(within(form).getByRole("button", { name: "Record new job" }));

    expect(recordNewJob).toHaveBeenCalledWith(7, { hiredInSeasonId: 2, teamId: 2, role: "head_coach" });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Recorded the move to Oregon. The new job starts in Week 0 of 2028.",
    );
  });

  it("asks for a team before saving", async () => {
    const user = userEvent.setup();
    vi.mocked(getCareer).mockResolvedValue(oneJob);
    renderApp("/career");

    await user.click(await screen.findByRole("button", { name: "Record a new job" }));
    await user.click(screen.getByRole("button", { name: "Record new job" }));
    expect(screen.getByText("Choose a team.")).toBeInTheDocument();
    expect(recordNewJob).not.toHaveBeenCalled();
  });

  it("records a firing in the middle of a season", async () => {
    const user = userEvent.setup();
    const fired: Career = {
      ...oneJob,
      jobs: [job(maryland, { endSeasonId: 2, endWeek: 8, endReason: "fired", endYear: 2027 }, 10, 3)],
      lastChange: "Undo leaving Maryland",
    };
    vi.mocked(getCareer).mockResolvedValueOnce(oneJob).mockResolvedValue(fired);
    vi.mocked(leaveJob).mockResolvedValue(fired);
    renderApp("/career");

    await user.click(await screen.findByRole("button", { name: "Leave Maryland" }));
    const form = screen.getByRole("form", { name: "Leave Maryland" });
    await user.selectOptions(within(form).getByLabelText("Last week coached"), "Week 8");
    await user.click(within(form).getByRole("button", { name: "Record leaving" }));

    expect(leaveJob).toHaveBeenCalledWith(7, { seasonId: 2, week: 8, reason: "fired" });
    expect(await within(jobsTable()).findByText("Fired after Week 8, 2027")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Leave Maryland" })).toBeNull();
  });

  it("undoes the last change after confirming", async () => {
    const user = userEvent.setup();
    vi.mocked(getCareer).mockResolvedValueOnce(moved).mockResolvedValue(oneJob);
    vi.mocked(undoJobChange).mockResolvedValue(oneJob);
    renderApp("/career");

    await user.click(await screen.findByRole("button", { name: "Undo the move to Oregon" }));
    expect(screen.getByRole("group", { name: "Confirm" })).toHaveTextContent("Seasons and games you entered are kept.");
    await user.click(screen.getByRole("button", { name: "Yes, undo" }));

    expect(undoJobChange).toHaveBeenCalledWith(7);
    expect(await screen.findByRole("status")).toHaveTextContent("Undone.");
    expect(within(jobsTable()).getAllByRole("row")).toHaveLength(2);
  });

  it("shows the backend's message", async () => {
    const user = userEvent.setup();
    vi.mocked(getCareer).mockResolvedValue(oneJob);
    vi.mocked(recordNewJob).mockRejectedValue(
      new CommandError("The coach is already offensive coordinator at Maryland.", "validation", "role"),
    );
    renderApp("/career");

    await user.click(await screen.findByRole("button", { name: "Record a new job" }));
    await user.selectOptions(screen.getByLabelText("New team"), "Maryland");
    await user.click(screen.getByRole("button", { name: "Record new job" }));
    expect(await screen.findByText("The coach is already offensive coordinator at Maryland.")).toBeInTheDocument();
  });
});
