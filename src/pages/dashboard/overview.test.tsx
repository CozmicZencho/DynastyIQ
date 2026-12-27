import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getDynastyOverview } from "@/services/career";
import { listDynasties } from "@/services/dynasties";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, calendar, coach, maryland, oregon, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { CoachingStint, DynastyOverview } from "@/types/career";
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

function schedule(seasonIndex: number, games: Record<number, ScheduleGame>, wins: number, losses: number): Schedule {
  return {
    season: seasons[seasonIndex],
    team: maryland,
    role: "head_coach",
    weeks: calendar.map((w) => ({ ...w, game: games[w.week] ?? null })),
    wins,
    losses,
  };
}

function stint(overrides: Partial<CoachingStint>): CoachingStint {
  return {
    id: 1, coachId: 7, teamId: 1, role: "offensive_coordinator", startSeasonId: 1, startWeek: 0,
    endSeasonId: null, endWeek: null, endReason: null, startYear: 2026, endYear: null, ...overrides,
  };
}

const overview: DynastyOverview = {
  coach,
  record: { wins: 2, losses: 1 },
  jobs: [
    {
      job: {
        team: maryland,
        stint: stint({ endReason: "promoted", endYear: 2026, endWeek: 20 }),
        record: { wins: 2, losses: 0 },
      },
      seasons: [
        {
          ranks: [{ teamSeasonId: 1, poll: "ap", moment: "final", rank: 14 }],
          schedule: schedule(
            0,
            {
              1: game({ simulated: true }),
              18: game({
                id: 2, opponent: oregon, phase: "bowl", name: "Rose Bowl", location: "neutral",
                teamScore: 24, opponentScore: 21, teamRank: 9, opponentRank: 6,
              }),
            },
            2,
            0,
          ),
        },
      ],
    },
    {
      job: { team: maryland, stint: stint({ id: 2, role: "head_coach", startYear: 2027 }), record: { wins: 0, losses: 1 } },
      seasons: [
        {
          ranks: [],
          schedule: schedule(
            1,
            {
              1: game({ id: 3, opponent: oregon, teamScore: 10, opponentScore: 14, outcome: "loss", conferenceGame: true }),
              2: game({ id: 4, teamScore: null, opponentScore: null, outcome: null }),
            },
            0,
            1,
          ),
        },
      ],
    },
  ],
};

describe("dynasty overview", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
    vi.mocked(getDynastyOverview).mockResolvedValue(overview);
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("opens the current job, with each job's seasons and record", async () => {
    renderApp("/");

    const current = await screen.findByRole("region", { name: "Maryland · Head coach, 2027" });
    const banner = within(current).getByRole("button", { name: /^Head coach · 2027 – now/ });
    expect(banner).toHaveAttribute("aria-expanded", "true");
    expect(banner).toHaveTextContent("Current");
    expect(banner).toHaveTextContent("Record0–1");
    expect(banner).toHaveTextContent("Seasons1");
    expect(banner).toHaveTextContent("Best finish—");
    expect(within(current).getByRole("button", { name: /^2027/ })).toHaveTextContent("20270–1 (0–1 conference)");

    const first = screen.getByRole("region", { name: "Maryland · Offensive coordinator, 2026" });
    const header = within(first).getByRole("button");
    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(header).toHaveTextContent("Promoted after 2026");
    expect(header).toHaveTextContent("Record2–0");
    expect(header).toHaveTextContent("Best finishNo. 14 (2026)");
    expect(header).not.toHaveTextContent("Current");
  });

  it("lists the newest job first", async () => {
    renderApp("/");
    await screen.findByRole("region", { name: "Maryland · Head coach, 2027" });
    const jobs = screen.getAllByRole("region", { name: /^Maryland · / }).map((r) => r.getAttribute("aria-label"));
    expect(jobs).toEqual(["Maryland · Head coach, 2027", "Maryland · Offensive coordinator, 2026"]);
  });

  it("expands a season to its games, and a game to its details", async () => {
    const user = userEvent.setup();
    renderApp("/");

    const first = await screen.findByRole("region", { name: "Maryland · Offensive coordinator, 2026" });
    await user.click(within(first).getByRole("button", { name: /^Offensive coordinator/ }));
    const season = within(first).getByRole("button", { name: /^2026/ });
    expect(season).toHaveTextContent("No. 14 in the final AP poll");
    expect(season).toHaveTextContent("Rose Bowl: W 24–21");

    await user.click(season);
    const games = within(first).getByRole("list", { name: "2026 games" });
    // Byes are left out.
    expect(within(games).getAllByRole("listitem")).toHaveLength(2);
    await user.click(within(games).getByRole("button", { name: /Bowl Week 2/ }));
    const details = within(games).getAllByRole("listitem")[1];
    expect(within(details).getByText("Bowl game · Rose Bowl")).toBeInTheDocument();
    expect(within(details).getByText("Maryland 24, Oregon 21")).toBeInTheDocument();
    expect(within(details).getByText("Maryland No. 9, Oregon No. 6")).toBeInTheDocument();
    expect(within(details).getByText("Neutral site")).toBeInTheDocument();
  });

  it("marks simulated and unplayed games", async () => {
    const user = userEvent.setup();
    renderApp("/");
    const current = await screen.findByRole("region", { name: "Maryland · Head coach, 2027" });
    await user.click(within(current).getByRole("button", { name: /^2027/ }));
    await user.click(within(current).getByRole("button", { name: /Week 2/ }));
    expect(within(current).getAllByText("Not played yet").length).toBeGreaterThan(0);
    expect(within(within(current).getByRole("list", { name: "2027 games" })).getByText("—")).toBeInTheDocument();
  });

  it("heads the page with a banner for the current school and season", async () => {
    renderApp("/");
    await screen.findByText("2027 record");
    const banner = screen.getByRole("heading", { level: 1, name: "Dashboard" }).closest("header")!;
    expect(within(banner).getByText("2027 record").nextSibling).toHaveTextContent("0–1");
    expect(within(banner).getByText("Career").nextSibling).toHaveTextContent("10–3");
    expect(within(banner).getByText("Next").nextSibling).toHaveTextContent("vs BYU");
    expect(within(banner).queryByLabelText(/Ranked/)).not.toBeInTheDocument();
  });

  it("shows the team's rank at kickoff of the next game", async () => {
    const ranked = structuredClone(overview);
    ranked.jobs[1].seasons[0].schedule.weeks[2].game!.teamRank = 12;
    vi.mocked(getDynastyOverview).mockResolvedValue(ranked);
    renderApp("/");
    expect(await screen.findByLabelText("Ranked No. 12")).toBeInTheDocument();
  });

  it("tells the current season game by game, each tile opening its game", async () => {
    renderApp("/");

    const story = await screen.findByRole("region", { name: "2027 season story" });
    expect(story).toHaveTextContent("0–1 · Lost 1 straight");
    const strip = within(story).getByRole("list", { name: "2027 season, game by game" });
    const tiles = within(strip).getAllByRole("link");
    expect(tiles.map((t) => t.getAttribute("aria-label"))).toEqual([
      "Week 1: L 10–14 vs Oregon",
      "Week 2: vs BYU, not played yet",
    ]);
    expect(tiles[0]).toHaveAttribute("href", "/games/3");
  });

  it("shows career stat tiles with their final values", async () => {
    renderApp("/");
    const rate = await screen.findByRole("group", { name: "Win rate" });
    expect(within(rate).getAllByText(".667")).toHaveLength(2);
    expect(rate).toHaveTextContent("2–1 over 2 seasons");

    const rank = screen.getByRole("group", { name: "Best final rank" });
    expect(within(rank).getAllByText("No. 14").length).toBeGreaterThan(0);
    expect(rank).toHaveTextContent("2026 AP poll");

    const ranked = screen.getByRole("group", { name: "Wins over ranked teams" });
    expect(ranked).toHaveTextContent("1–0 against the Top 25");

    const postseason = screen.getByRole("group", { name: "Bowl and playoff wins" });
    expect(postseason).toHaveTextContent("1–0 in the postseason");
  });

  it("says what is missing instead of a number", async () => {
    const bare = structuredClone(overview);
    bare.jobs[0].seasons[0].ranks = [];
    bare.jobs[0].seasons[0].schedule.weeks[18].game = null;
    vi.mocked(getDynastyOverview).mockResolvedValue(bare);
    renderApp("/");
    const rank = await screen.findByRole("group", { name: "Best final rank" });
    expect(rank).toHaveTextContent("No final poll entered yet");
    expect(screen.getByRole("group", { name: "Wins over ranked teams" })).toHaveTextContent("No ranks entered yet");
    expect(screen.getByRole("group", { name: "Bowl and playoff wins" })).toHaveTextContent("No bowl games yet");
  });
});
