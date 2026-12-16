import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getCareer, leaveJob, recordNewJob, undoJobChange } from "@/services/career";
import { listDynasties } from "@/services/dynasties";
import { getSeasonCalendar, listSeasons, listTeams } from "@/services/schedule";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import { renderApp } from "@/test/renderApp";
import type { Career, CareerJob, CoachingStint } from "@/types/career";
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
vi.mock("@/services/career", () => ({
  getCareer: vi.fn(),
  advanceSeason: vi.fn(),
  recordNewJob: vi.fn(),
  leaveJob: vi.fn(),
  undoJobChange: vi.fn(),
}));

function team(id: number, schoolName: string, conference: string | null, fcs = false): Team {
  return { id, dynastyId: 1, schoolName, nickname: null, abbreviation: null, conference, fcs };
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
