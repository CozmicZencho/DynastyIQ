import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getCareerDashboard, getDynastyOverview } from "@/services/career";
import { listDynasties } from "@/services/dynasties";
import { getRecordsBook } from "@/services/records";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, calendar, coach, maryland, oregon, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { CareerDashboard, CoachingStint, DynastyOverview } from "@/types/career";
import type { RecordsBook } from "@/types/records";
import type { Schedule, ScheduleGame } from "@/types/schedule";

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
  getDynastyOverview: vi.fn(),
}));
vi.mock("@/services/records", () => ({ getRecordsBook: vi.fn() }));

function game(overrides: Partial<ScheduleGame>): ScheduleGame {
  return {
    id: 1,
    opponent: byu,
    location: "home",
    phase: "regular_season",
    name: null,
    teamRank: null,
    opponentRank: null,
    teamScore: 31,
    opponentScore: 28,
    outcome: "win",
    simulated: false,
    conferenceGame: false,
    hasStats: false,
    hasPeriodScores: false,
    coached: true,
    ...overrides,
  };
}

function schedule(i: number, games: Record<number, ScheduleGame>, wins: number, losses: number): Schedule {
  return {
    season: seasons[i],
    team: i === 0 ? maryland : oregon,
    role: "head_coach",
    weeks: calendar.map((w) => ({ ...w, game: games[w.week] ?? null })),
    wins,
    losses,
  };
}

function stint(overrides: Partial<CoachingStint>): CoachingStint {
  return {
    id: 1, coachId: 7, teamId: 1, role: "head_coach", startSeasonId: 1, startWeek: 0,
    endSeasonId: null, endWeek: null, endReason: null, startYear: 2026, endYear: null, ...overrides,
  };
}

const bowl = game({ id: 2, opponent: oregon, phase: "bowl", name: "Rose Bowl", location: "neutral", opponentRank: 6 });

const overview: DynastyOverview = {
  coach,
  record: { wins: 2, losses: 1 },
  jobs: [
    {
      job: { team: maryland, stint: stint({ endReason: "hired_away", endYear: 2026 }), record: { wins: 2, losses: 0 } },
      seasons: [
        {
          ranks: [{ teamSeasonId: 1, poll: "ap", moment: "final", rank: 8 }],
          schedule: schedule(0, { 1: game({}), 18: bowl }, 2, 0),
        },
      ],
    },
    {
      job: { team: oregon, stint: stint({ id: 2, teamId: 2, startYear: 2027 }), record: { wins: 0, losses: 1 } },
      seasons: [
        {
          ranks: [],
          schedule: schedule(1, { 1: game({ id: 3, teamScore: 10, opponentScore: 14, outcome: "loss" }) }, 0, 1),
        },
      ],
    },
  ],
};

const dashboard = {
  coach,
  splits: {},
  byRole: [],
  bySchool: [],
  seasons: [
    {
      seasonId: 1, year: 2026, team: maryland, role: "head_coach", record: { wins: 2, losses: 0 },
      conferenceRecord: { wins: 0, losses: 0 }, finalRank: { teamSeasonId: 1, poll: "ap", moment: "final", rank: 8 },
      conferenceTitle: true, nationalTitle: false, leftDuringSeason: false,
    },
    {
      seasonId: 2, year: 2027, team: oregon, role: "head_coach", record: { wins: 0, losses: 1 },
      conferenceRecord: { wins: 0, losses: 0 }, finalRank: null, conferenceTitle: false, nationalTitle: false,
      leftDuringSeason: false,
    },
  ],
  postseason: [
    {
      gameId: 2, year: 2026, team: maryland, role: "head_coach", phase: "bowl", name: "Rose Bowl", opponent: oregon,
      teamRank: 9, opponentRank: 6, teamScore: 31, opponentScore: 28, outcome: "win",
    },
  ],
} as unknown as CareerDashboard;

const records: RecordsBook = {
  school: null,
  schools: [maryland, oregon],
  seasons: 2,
  games: 3,
  sections: [
    {
      key: "teamGame",
      title: "Team: single game",
      records: [
        {
          key: "points",
          label: "Most points scored",
          format: "count",
          lowerIsBetter: false,
          entries: [
            {
              rank: 1, value: 31, year: 2026, lastYear: null, school: maryland, player: null, note: null,
              game: {
                id: 1, weekLabel: "Week 1", opponent: byu, location: "home", teamScore: 31, opponentScore: 28,
                opponentRank: null, outcome: "win",
              },
            },
          ],
        },
      ],
    },
  ],
};

describe("dynasty timeline", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
    vi.mocked(getDynastyOverview).mockResolvedValue(overview);
    vi.mocked(getCareerDashboard).mockResolvedValue(dashboard);
    vi.mocked(getRecordsBook).mockResolvedValue(records);
  });
  afterEach(() => vi.resetAllMocks());

  it("lines up every season and opens the latest", async () => {
    renderApp("/timeline");

    const track = await screen.findByRole("list", { name: "Seasons" });
    const buttons = within(track).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "2026: Maryland, 2–0, final rank No. 8, conference champions, 5 moments",
      "2027: Oregon, 0–1, 1 moment",
    ]);
    expect(buttons[1]).toHaveAttribute("aria-pressed", "true");
    const details = screen.getByRole("heading", { name: "2027 · Oregon" });
    expect(details).toBeInTheDocument();
    const moments = screen.getByRole("list", { name: "2027 moments" });
    expect(moments).toHaveTextContent("Took over as Head coach at Oregon");
  });

  it("opens the season a chart linked to", async () => {
    renderApp("/timeline?season=2026");

    expect(await screen.findByRole("button", { name: /^2026:/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "2026 · Maryland" })).toBeInTheDocument();
  });

  it("shows a season's moments and story, with links to its games", async () => {
    const user = userEvent.setup();
    renderApp("/timeline");

    await user.click(await screen.findByRole("button", { name: /^2026:/ }));
    const moments = screen.getByRole("list", { name: "2026 moments" });
    const items = within(moments).getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual([
      "Took over as Head coach at MarylandBig Ten",
      "Won the Big Ten championship",
      "Rose Bowl: Beat #6 Oregon 31–28Ranked No. 9 at kickoffOpen game",
      "Finished No. 8 in the final AP poll",
      "Left Maryland for a new job2–0 there",
    ]);
    expect(within(moments).getByRole("link", { name: "Open game" })).toHaveAttribute("href", "/games/2");
    expect(screen.getByRole("list", { name: "2026 season, game by game" })).toBeInTheDocument();
  });

  it("hides and shows kinds of moments, records starting hidden", async () => {
    const user = userEvent.setup();
    renderApp("/timeline");

    await user.click(await screen.findByRole("button", { name: /^2026:/ }));
    expect(screen.getByText("1 more moment is hidden by the choices above.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Records set" }));
    expect(screen.getByRole("list", { name: "2026 moments" })).toHaveTextContent(
      "Set the career record: Most points scored, single game, 31",
    );
    await user.click(screen.getByRole("button", { name: "Jobs" }));
    expect(screen.getByRole("list", { name: "2026 moments" })).not.toHaveTextContent("Took over");
  });

  it("moves between seasons with the arrow keys", async () => {
    const user = userEvent.setup();
    renderApp("/timeline");

    const latest = await screen.findByRole("button", { name: /^2027:/ });
    latest.focus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("button", { name: /^2026:/ })).toHaveFocus();
    expect(screen.getByRole("heading", { name: "2026 · Maryland" })).toBeInTheDocument();
  });
});
