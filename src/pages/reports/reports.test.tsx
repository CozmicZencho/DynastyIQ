import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getAllAmericans, getPlayerAwards } from "@/services/awards";
import { getCareerDashboard } from "@/services/career";
import { CommandError } from "@/services/tauri";
import { exportCsv } from "@/services/export";
import { listDynasties } from "@/services/dynasties";
import { getBracket, getRankings } from "@/services/rankings";
import { getSchedule, listSeasons } from "@/services/schedule";
import { getSeasonTotals } from "@/services/seasonStats";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, calendar, fcs, maryland, oregon, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { SeasonAllAmericans } from "@/types/awards";
import type { CareerDashboard } from "@/types/career";
import type { Schedule, ScheduleGame } from "@/types/schedule";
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
vi.mock("@/services/career", () => ({
  getCareer: vi.fn(),
  advanceSeason: vi.fn(),
  getSeasonDeletion: vi.fn(),
  deleteSeason: vi.fn(),
  recordNewJob: vi.fn(),
  leaveJob: vi.fn(),
  undoJobChange: vi.fn(),
  getDynastyOverview: vi.fn(),
  getCareerDashboard: vi.fn(),
}));
vi.mock("@/services/rankings", () => ({
  getRankings: vi.fn(),
  setTrackedPolls: vi.fn(),
  saveTeamRank: vi.fn(),
  clearTeamRank: vi.fn(),
  savePollRelease: vi.fn(),
  deletePollRelease: vi.fn(),
  getBracket: vi.fn(),
  savePlayoffSeeds: vi.fn(),
  savePlayoffResult: vi.fn(),
  clearPlayoffResult: vi.fn(),
  clearPlayoff: vi.fn(),
  saveImportedPoll: vi.fn(),
  saveImportedBracket: vi.fn(),
}));
vi.mock("@/services/awards", () => ({
  getAllAmericans: vi.fn(),
  saveAllAmericanList: vi.fn(),
  deleteAllAmericanList: vi.fn(),
  getPlayerAwards: vi.fn(),
  savePlayerAwards: vi.fn(),
}));
vi.mock("@/services/export", () => ({
  exportCsv: vi.fn(),
}));
vi.mock("@/services/seasonStats", () => ({
  getSeasonTotals: vi.fn(),
  saveSeasonTotals: vi.fn(),
  saveSeasonPlayerTotals: vi.fn(),
}));

function game(overrides: Partial<ScheduleGame>): ScheduleGame {
  return {
    id: 1,
    opponent: oregon,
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

const games: Record<number, ScheduleGame> = {
  1: game({ id: 11, opponent: oregon, conferenceGame: true, teamRank: 12, opponentRank: 5, teamScore: 31, opponentScore: 28, outcome: "win" }),
  2: game({ id: 12, opponent: fcs, teamRank: 9, teamScore: 52, opponentScore: 3, outcome: "win" }),
  3: game({ id: 13, opponent: byu, location: "away", teamScore: 17, opponentScore: 20, outcome: "loss" }),
  18: game({ id: 14, opponent: byu, location: "neutral", phase: "bowl", name: "Holiday Bowl" }),
};

const schedule: Schedule = {
  season: seasons[1],
  team: maryland,
  role: "head_coach",
  weeks: calendar.map((w) => ({ ...w, game: games[w.week] ?? null })),
  wins: 2,
  losses: 1,
};

const emptyStats = Object.fromEntries(
  ["games", "points", "totalYards", "passYards", "passTds", "rushYards", "rushTds", "firstDowns", "pointsAllowed",
    "yardsAllowed", "passYardsAllowed", "rushYardsAllowed", "sacks", "interceptionsThrown", "fumblesLost",
    "interceptions", "fumblesRecovered"].map((k) => [k, null]),
) as unknown as TeamSeasonStats;

function rosterEntry(playerId: number, firstName: string, lastName: string, position: string) {
  return {
    id: playerId,
    playerId,
    teamSeasonId: 2,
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

const totals: SeasonTotals = {
  seasonId: 2,
  team: maryland,
  stats: { ...emptyStats, points: 100, pointsAllowed: 51, interceptions: 4, fumblesRecovered: 2, interceptionsThrown: 1, fumblesLost: 1 },
  players: {
    passing: [{ playerId: 1, values: { games: 3, completions: 60, attempts: 90, yards: 820, tds: 7, interceptions: 1 } }],
    rushing: [],
    receiving: [],
    defense: [],
  },
  gameTotals: {
    passing: [],
    rushing: [
      { playerId: 2, values: { games: 3, carries: 40, yards: 210, tds: 2 } },
      { playerId: 3, values: { games: 3, carries: 30, yards: 260, tds: 3 } },
    ],
    receiving: [],
    defense: [],
  },
  teamGameTotals: emptyStats,
  roster: [rosterEntry(1, "Alex", "Lopez", "QB"), rosterEntry(2, "Devin", "Brooks", "HB"), rosterEntry(3, "Isaiah", "Reed", "HB")],
  returning: [],
};

const allAmericans = (seasonId: number): SeasonAllAmericans => ({
  seasonId,
  team: maryland,
  lists:
    seasonId === 2
      ? [
          {
            scope: "National",
            team: "first",
            rows: [{ id: 5, position: "QB", name: "Alex Lopez", rank: null, classYear: "SO", redshirted: true }],
          },
          {
            scope: "National",
            team: "preseason_first",
            rows: [{ id: 6, position: "HB", name: "Devin Brooks", rank: null, classYear: "JR", redshirted: false }],
          },
        ]
      : [],
});

const dashboard: CareerDashboard = {
  coach: summary.coach!,
  splits: {
    overall: { wins: 11, losses: 4 },
    conference: { wins: 6, losses: 3 },
    regularSeason: { wins: 10, losses: 3 },
    conferenceChampionship: { wins: 1, losses: 0 },
    bowl: { wins: 0, losses: 1 },
    playoff: { wins: 0, losses: 0 },
    vsRanked: { wins: 0, losses: 0 },
    vsTop10: { wins: 0, losses: 0 },
    home: { wins: 6, losses: 1 },
    away: { wins: 4, losses: 2 },
    neutral: { wins: 1, losses: 1 },
    ranksRecorded: false,
  },
  byRole: [],
  bySchool: [
    {
      team: maryland,
      roles: ["head_coach"],
      firstYear: 2026,
      lastYear: null,
      seasons: 2,
      record: { wins: 11, losses: 4 },
      conferenceTitles: 1,
      nationalTitles: 0,
    },
  ],
  seasons: [
    {
      seasonId: 1,
      year: 2026,
      team: maryland,
      role: "head_coach",
      record: { wins: 9, losses: 3 },
      conferenceRecord: { wins: 6, losses: 3 },
      finalRank: { teamSeasonId: 1, poll: "cfp", moment: "final", rank: 11 },
      conferenceTitle: true,
      nationalTitle: false,
      leftDuringSeason: false,
    },
    {
      seasonId: 2,
      year: 2027,
      team: maryland,
      role: "head_coach",
      record: { wins: 2, losses: 1 },
      conferenceRecord: { wins: 1, losses: 0 },
      finalRank: null,
      conferenceTitle: false,
      nationalTitle: false,
      leftDuringSeason: false,
    },
  ],
  postseason: [
    {
      gameId: 9,
      year: 2026,
      team: maryland,
      role: "head_coach",
      phase: "bowl",
      name: "Rose Bowl",
      opponent: oregon,
      teamRank: 10,
      opponentRank: 4,
      teamScore: 20,
      opponentScore: 27,
      outcome: "loss",
    },
  ],
};

beforeEach(() => {
  useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
  vi.mocked(listDynasties).mockResolvedValue([summary]);
  vi.mocked(listSeasons).mockResolvedValue(seasons);
  vi.mocked(getSchedule).mockResolvedValue(schedule);
  vi.mocked(getRankings).mockResolvedValue({
    season: seasons[1],
    team: maryland,
    polls: [{ poll: "ap", finalTop25: false }],
    teamRanks: [{ teamSeasonId: 2, poll: "ap", moment: "preseason", rank: 14 }],
    releases: [],
  });
  vi.mocked(getBracket).mockResolvedValue({ seeds: [{ seed: 6, teamId: maryland.id }], games: [] });
  vi.mocked(getAllAmericans).mockImplementation(async (id) => allAmericans(id));
  vi.mocked(getPlayerAwards).mockImplementation(async (id) => ({
    seasonId: id,
    team: maryland,
    awards:
      id === 2
        ? [
            { award: "heisman", playerId: 7, firstName: "Alex", lastName: "Lopez", position: "QB" },
            { award: "davey_obrien", playerId: 7, firstName: "Alex", lastName: "Lopez", position: "QB" },
          ]
        : [],
  }));
  vi.mocked(getSeasonTotals).mockResolvedValue(totals);
  vi.mocked(getCareerDashboard).mockResolvedValue(dashboard);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Season report", () => {
  it("sums up the latest season: record, ranks, results, scoring, leaders and All-Americans", async () => {
    renderApp("/reports");
    const report = await screen.findByRole("article", { name: "2027 season report" });
    expect(within(report).getByRole("heading", { name: "2027 Maryland" })).toBeInTheDocument();

    const facts = within(report).getByLabelText("Season at a glance");
    expect(facts).toHaveTextContent("Record2–1.667");
    expect(facts).toHaveTextContent("Conference1–0");
    expect(facts).toHaveTextContent("Preseason rank#14AP");
    expect(facts).toHaveTextContent("Highest rank#9Week 2");

    const results = within(report).getByRole("table", { name: "Results" });
    expect(within(results).getByRole("row", { name: /Week 1 vs #5 Oregon W 31–28 Ranked #12/ })).toBeInTheDocument();
    expect(within(results).getByRole("row", { name: /Week 3 @ BYU L 17–20/ })).toBeInTheDocument();
    expect(within(results).getByRole("row", { name: /Bowl Week 2 vs BYU Not played Holiday Bowl/ })).toBeInTheDocument();

    expect(within(report).getByText("College Football Playoff: No. 6 seed.")).toBeInTheDocument();
    const scoring = within(report).getByRole("table", { name: "Scoring" });
    expect(within(scoring).getByRole("row", { name: /Points scored 100 \(33\.3 a game\)/ })).toBeInTheDocument();
    expect(within(scoring).getByRole("row", { name: /Biggest win 52–3 vs FCS opponent/ })).toBeInTheDocument();
    expect(within(scoring).getByRole("row", { name: /Closest loss 17–20 @ BYU/ })).toBeInTheDocument();

    const teamTotals = within(report).getByRole("table", { name: "Team totals" });
    expect(within(teamTotals).getByRole("row", { name: /Turnover margin \+4/ })).toBeInTheDocument();

    const passing = within(report).getByRole("table", { name: "Passing leaders" });
    expect(within(passing).getByRole("row", { name: /Alex Lopez, QB 60\/90 820 7 1/ })).toBeInTheDocument();
    // Rushing has no season totals, so the game lines are added up, best first.
    const rushing = within(report).getByRole("table", { name: "Rushing leaders" });
    const rows = within(rushing).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.textContent)).toEqual(["Isaiah Reed, HB302608.73", "Devin Brooks, HB402105.32"]);
    expect(within(report).getByText("Recorded games")).toBeInTheDocument();
    expect(within(report).queryByRole("table", { name: "Defense leaders" })).not.toBeInTheDocument();

    const trophies = within(report).getByRole("table", { name: "Individual awards" });
    expect(within(trophies).getByRole("row", { name: "Heisman Trophy QB Alex Lopez" })).toBeInTheDocument();
    expect(within(trophies).getByRole("row", { name: "Davey O'Brien Award QB Alex Lopez" })).toBeInTheDocument();

    const honors = within(report).getByRole("table", { name: "All-Americans" });
    expect(within(honors).getByRole("row", { name: /National 1st Team QB Alex Lopez Sophomore \(RS\)/ })).toBeInTheDocument();
  });

  it("switches seasons and prints", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    renderApp("/reports");
    await screen.findByRole("article", { name: "2027 season report" });
    await userEvent.selectOptions(screen.getByLabelText("Season"), "1");
    expect(vi.mocked(getSchedule)).toHaveBeenLastCalledWith(1);
    await userEvent.click(screen.getByRole("button", { name: "Print or save as PDF" }));
    expect(print).toHaveBeenCalled();
  });
});

describe("Career report", () => {
  it("lists the career record, stops, seasons, postseason and National All-Americans", async () => {
    renderApp("/reports/career");
    const report = await screen.findByRole("article", { name: "Career report" });
    expect(within(report).getByRole("heading", { name: "Coach Cam Cosmic" })).toBeInTheDocument();
    expect(within(report).getByText("Head coach at Maryland since 2026")).toBeInTheDocument();

    const facts = within(report).getByLabelText("Career at a glance");
    expect(facts).toHaveTextContent("Career record11–4.733");
    expect(facts).toHaveTextContent("Conference titles1");

    const stops = within(report).getByRole("table", { name: "Coaching stops" });
    expect(within(stops).getByRole("row", { name: /Maryland \(HC\) 2026–present 11–4 \.733 Conference/ })).toBeInTheDocument();

    const splits = within(report).getByRole("table", { name: "Records by game" });
    expect(within(splits).getByRole("row", { name: "Against ranked teams — —" })).toBeInTheDocument();

    const bySeason = within(report).getByRole("table", { name: "Season by season" });
    expect(within(bySeason).getByRole("row", { name: /2026 Maryland HC 9–3 6–3 #11 \(CFP\) Conference 0/ })).toBeInTheDocument();
    // Preseason lists don't count as honors.
    expect(within(bySeason).getByRole("row", { name: /2027 Maryland HC 2–1 1–0 — — 1/ })).toBeInTheDocument();

    const postseason = within(report).getByRole("table", { name: "Postseason" });
    expect(within(postseason).getByRole("row", { name: /2026 Rose Bowl #10 Maryland #4 Oregon L 20–27/ })).toBeInTheDocument();

    const trophies = within(report).getByRole("table", { name: "Individual awards" });
    expect(within(trophies).getAllByRole("row")).toHaveLength(3);
    expect(within(trophies).getByRole("row", { name: "2027 Heisman Trophy QB Alex Lopez" })).toBeInTheDocument();

    const national = within(report).getByRole("table", { name: "National All-Americans" });
    expect(within(national).getAllByRole("row")).toHaveLength(2);
    expect(within(national).getByRole("row", { name: "2027 National 1st Team QB Alex Lopez" })).toBeInTheDocument();
  });

  it("says when the dynasty has no coach", async () => {
    vi.mocked(getCareerDashboard).mockResolvedValue(null);
    renderApp("/reports/career");
    expect(await screen.findByText("This dynasty has no coach.")).toBeInTheDocument();
  });
});

describe("CSV export", () => {
  it("exports the picked tables for one season and says where they went", async () => {
    const user = userEvent.setup();
    vi.mocked(exportCsv).mockResolvedValue({
      folder: "C:\\Users\\Cam\\Documents\\Terps 2026 CSV 2026-12-31",
      files: ["games.csv", "roster.csv"],
    });
    renderApp("/reports/export");
    await screen.findByText("Export to CSV");
    expect(screen.queryByRole("button", { name: "Print or save as PDF" })).not.toBeInTheDocument();

    await user.selectOptions(await screen.findByRole("combobox", { name: "Seasons" }), "2026");
    await user.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.getByRole("button", { name: "Export CSV files" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Roster" }));
    await user.click(screen.getByRole("checkbox", { name: "Schedule and results" }));
    await user.click(screen.getByRole("button", { name: "Export CSV files" }));

    expect(exportCsv).toHaveBeenCalledWith(1, 1, ["games", "roster"]);
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Saved 2 files to C:\\Users\\Cam\\Documents\\Terps 2026 CSV 2026-12-31.");
  });

  it("exports every season by default and shows a backend message", async () => {
    const user = userEvent.setup();
    vi.mocked(exportCsv).mockRejectedValue(new CommandError("The folder picked for the export can't be found.", "validation", "folder"));
    renderApp("/reports/export");
    await user.click(await screen.findByRole("button", { name: "Export CSV files" }));
    expect(exportCsv).toHaveBeenCalledWith(1, null, expect.arrayContaining(["games", "boxScores", "defenseSeasonTotals"]));
    expect(await screen.findByRole("alert")).toHaveTextContent("The folder picked for the export can't be found.");
  });

  it("says nothing when the folder window is closed", async () => {
    const user = userEvent.setup();
    vi.mocked(exportCsv).mockResolvedValue(null);
    renderApp("/reports/export");
    await user.click(await screen.findByRole("button", { name: "Export CSV files" }));
    expect(exportCsv).toHaveBeenCalled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
