import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import {
  clearTeamRank,
  getBracket,
  getRankings,
  savePlayoffResult,
  savePlayoffSeeds,
  saveImportedBracket,
  saveImportedPoll,
  savePollRelease,
  saveTeamRank,
  setTrackedPolls,
} from "@/services/rankings";
import { readRankingsScreenshots } from "@/services/recognition";
import { getSeasonCalendar, listSeasons, listTeams } from "@/services/schedule";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, calendar, fcs, maryland, oregon, seasons, summary, team } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { Bracket, BracketGame, PlayoffRound, SeasonRankings } from "@/types/rankings";
import type { RecognizedRankings } from "@/types/recognition";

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
vi.mock("@/services/recognition", () => ({
  readRankingsScreenshots: vi.fn(),
}));

// Twelve FBS teams for a full bracket.
const extra = Array.from({ length: 9 }, (_, i) => team(10 + i, `School ${i + 1}`, "SEC"));
const teams = [byu, fcs, maryland, oregon, ...extra];

function rankings(overrides: Partial<SeasonRankings> = {}): SeasonRankings {
  return {
    season: seasons[1],
    team: maryland,
    polls: [{ poll: "ap", finalTop25: false }],
    teamRanks: [],
    releases: [],
    ...overrides,
  };
}

const ROUNDS: [PlayoffRound, number][] = [
  ["first_round", 4],
  ["quarterfinal", 4],
  ["semifinal", 2],
  ["championship", 1],
];
function emptyBracket(): Bracket {
  const games: BracketGame[] = ROUNDS.flatMap(([round, count]) =>
    Array.from({ length: count }, (_, i) => ({ round, slot: i + 1, teams: [null, null], result: null }) as BracketGame),
  );
  return { seeds: [], games };
}

describe("rankings", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
    vi.mocked(listSeasons).mockResolvedValue(seasons);
    vi.mocked(listTeams).mockResolvedValue(teams);
    vi.mocked(getSeasonCalendar).mockResolvedValue(calendar);
    vi.mocked(getBracket).mockResolvedValue(emptyBracket());
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("records the team's preseason and final rank", async () => {
    const user = userEvent.setup();
    vi.mocked(getRankings).mockResolvedValue(
      rankings({ teamRanks: [{ teamSeasonId: 1, poll: "ap", moment: "final", rank: 9 }] }),
    );
    vi.mocked(saveTeamRank).mockResolvedValue(rankings());
    vi.mocked(clearTeamRank).mockResolvedValue(rankings());
    renderApp("/rankings");

    const final = await screen.findByLabelText("AP poll final rank");
    expect(final).toHaveValue("9");
    await user.selectOptions(screen.getByLabelText("AP poll preseason rank"), "Unranked");
    expect(saveTeamRank).toHaveBeenCalledWith(2, "ap", "preseason", null);
    await user.selectOptions(final, "Not recorded");
    expect(clearTeamRank).toHaveBeenCalledWith(2, "ap", "final");
  });

  it("chooses polls, and opens the settings when there are none", async () => {
    const user = userEvent.setup();
    vi.mocked(getRankings).mockResolvedValueOnce(rankings({ polls: [] })).mockResolvedValue(rankings());
    vi.mocked(setTrackedPolls).mockResolvedValue([]);
    renderApp("/rankings");

    expect(await screen.findByText("Poll settings", { selector: "[data-slot=card-title], h3, div" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Poll settings" })).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "CFP rankings" }));
    await user.click(screen.getByRole("checkbox", { name: "Record the full final Top 25 (CFP rankings)" }));
    await user.click(screen.getByRole("button", { name: "Save poll settings" }));
    expect(setTrackedPolls).toHaveBeenCalledWith(1, [{ poll: "cfp", finalTop25: true }]);
    expect(await screen.findByLabelText("AP poll final rank")).toBeInTheDocument();
  });

  it("records a weekly Top 25 with empty spots", async () => {
    const user = userEvent.setup();
    vi.mocked(getRankings).mockResolvedValue(rankings());
    vi.mocked(savePollRelease).mockResolvedValue(
      rankings({ releases: [{ id: 1, seasonId: 2, poll: "ap", week: 5, entries: [{ rank: 2, teamId: 2 }] }] }),
    );
    renderApp("/rankings");

    await user.selectOptions(await screen.findByLabelText("Week"), "Week 5");
    await user.selectOptions(screen.getByLabelText("Rank 2"), "Oregon");
    await user.click(screen.getByRole("button", { name: "Save Top 25" }));

    expect(savePollRelease).toHaveBeenCalledWith(2, "ap", 5, [
      { rank: 2, teamId: 2, points: null, firstPlaceVotes: null },
    ]);
    expect(await screen.findByText("Saved the AP poll Week 5 Top 25.")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Week 5 · recorded" })).toBeInTheDocument();
    // The final Top 25 is offered only when it is turned on.
    expect(screen.queryByRole("option", { name: /^Final/ })).toBeNull();
  });

  it("enters the seeds by hand and records a result", async () => {
    const user = userEvent.setup();
    const top = teams.filter((t) => !t.fcs).map((t, i) => ({ rank: i + 1, teamId: t.id }));
    vi.mocked(getRankings).mockResolvedValue(
      rankings({
        polls: [{ poll: "ap", finalTop25: false }, { poll: "cfp", finalTop25: false }],
        releases: [
          { id: 1, seasonId: 2, poll: "ap", week: 16, entries: [{ rank: 1, teamId: 2 }] },
          { id: 2, seasonId: 2, poll: "cfp", week: 16, entries: top },
        ],
      }),
    );
    const seeded = emptyBracket();
    seeded.seeds = top.map((e) => ({ seed: e.rank, teamId: e.teamId }));
    seeded.games[0].teams = [
      { teamId: top[7].teamId, seed: 8 },
      { teamId: top[8].teamId, seed: 9 },
    ];
    vi.mocked(savePlayoffSeeds).mockResolvedValue(seeded);
    const decided: Bracket = {
      ...seeded,
      games: seeded.games.map((g, i) =>
        i === 0
          ? {
              ...g,
              result: {
                seasonId: 2, round: "first_round", slot: 1, winnerTeamId: top[8].teamId,
                winnerScore: 24, loserScore: 21, bowlName: null, gameId: null,
              },
            }
          : g,
      ),
    };
    vi.mocked(savePlayoffResult).mockResolvedValue(decided);
    renderApp("/rankings");

    const seeds = await screen.findByRole("form", { name: "Playoff seeds" });
    expect(within(seeds).queryByRole("button", { name: /Fill/ })).toBeNull();
    for (const e of top.slice(0, 11)) {
      await user.selectOptions(within(seeds).getByLabelText(`Seed ${e.rank}`), String(e.teamId));
    }
    await user.click(within(seeds).getByRole("button", { name: "Save seeds" }));
    expect(savePlayoffSeeds).toHaveBeenCalledWith(
      2,
      top.slice(0, 11).map((e) => ({ seed: e.rank, teamId: e.teamId })),
    );

    const game = await screen.findByRole("group", { name: "First round 1" });
    await user.click(within(game).getByRole("button", { name: "Edit First round 1" }));
    const form = within(game).getByRole("form", { name: "Result of First round 1" });
    await user.click(within(form).getByRole("radio", { name: "School 6" }));
    await user.type(within(form).getByLabelText("Winner's score"), "24");
    await user.type(within(form).getByLabelText("Loser's score"), "21");
    await user.click(within(form).getByRole("button", { name: "Save" }));

    expect(savePlayoffResult).toHaveBeenCalledWith(2, "first_round", 1, {
      winnerTeamId: top[8].teamId,
      winnerScore: 24,
      loserScore: 21,
      bowlName: null,
      gameId: null,
    });
    expect(await within(game).findByText("24")).toBeInTheDocument();
  });

  it("reads a poll and the bracket from screenshots and saves them after review", async () => {
    const user = userEvent.setup();
    vi.mocked(getRankings).mockResolvedValue(rankings());
    const read: RecognizedRankings = {
      screens: [
        { name: "media.png", screenType: null, imageHash: null, problem: null, earlierGameIds: [], readBefore: false, summary: null },
      ],
      polls: [
        {
          poll: "coaches",
          layout: "table",
          isFinal: false,
          seasonYear: null,
          issues: [],
          entries: [
            { rank: 1, name: "Maryland", teamId: 1, firstPlaceVotes: 61, points: 1525, lastWeek: 3, record: "16-0",
              confidence: { rank: 1, name: 1, points: 1 }, issues: [] },
            { rank: 2, name: "APP ST.", teamId: null, firstPlaceVotes: null, points: 1206, lastWeek: 9, record: "12-4",
              confidence: { rank: 1, name: 1, points: 1 }, issues: ['No team named "APP ST." was found. Choose the team.'] },
          ],
        },
      ],
      bracket: {
        seasonYear: 2027,
        champion: "MARYLAND",
        championTeamId: 1,
        issues: [],
        seeds: [
          { seed: 8, name: "MARYLAND", teamId: 1, rank: 8, automatic: true, confidence: {} },
          { seed: 9, name: "BYU", teamId: 3, rank: 9, automatic: false, confidence: {} },
        ],
        games: [{ round: "first_round", slot: 1, teams: [{ seed: 8, score: 35 }, { seed: 9, score: 23 }], winnerSeed: 8, confidence: {} }],
      },
    };
    vi.mocked(readRankingsScreenshots).mockResolvedValue(read);
    vi.mocked(saveImportedPoll).mockResolvedValue({ rankings: rankings(), rankedGameIds: [7] });
    vi.mocked(saveImportedBracket).mockResolvedValue(emptyBracket());
    renderApp("/rankings");

    await user.click(await screen.findByRole("button", { name: "Import" }));
    await user.upload(screen.getByLabelText("Screenshots"), new File(["png"], "media.png", { type: "image/png" }));
    await user.click(screen.getByRole("button", { name: /^Read/ }));

    const save = await screen.findByRole("button", { name: "Save Coaches poll Top 25" });
    // The week isn't on the screen, so it must be chosen first.
    expect(save).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Week shown"), "Week 5");
    await user.selectOptions(screen.getByLabelText("Rank 2 team"), "Oregon");
    await user.click(save);
    expect(saveImportedPoll).toHaveBeenCalledWith(
      2,
      "coaches",
      5,
      [
        { rank: 1, teamId: 1, points: 1525, firstPlaceVotes: 61 },
        { rank: 2, teamId: 2, points: 1206, firstPlaceVotes: null },
      ],
      true,
    );
    expect(
      await screen.findByText("Saved 2 teams as the Coaches poll Week 5 Top 25. Set the ranks of your Week 5 game."),
    ).toBeInTheDocument();
    expect(screen.getByText("Saving turns on the Coaches poll for this dynasty.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save bracket" }));
    expect(saveImportedBracket).toHaveBeenCalledWith(2, {
      seeds: [
        { seed: 8, teamId: 1 },
        { seed: 9, teamId: 3 },
      ],
      results: [{ round: "first_round", slot: 1, winnerTeamId: 1, winnerScore: 35, loserScore: 23 }],
      ranks: [
        { teamId: 1, rank: 8 },
        { teamId: 3, rank: 9 },
      ],
    });
  });

  it("shows the team's rank in each recorded weekly Top 25", async () => {
    vi.mocked(getRankings).mockResolvedValue(
      rankings({
        polls: [
          { poll: "ap", finalTop25: false },
          { poll: "coaches", finalTop25: false },
        ],
        releases: [
          { id: 1, seasonId: 2, poll: "ap", week: 1, entries: [{ rank: 12, teamId: 1 }] },
          { id: 2, seasonId: 2, poll: "ap", week: 2, entries: [{ rank: 1, teamId: 2 }] },
          {
            id: 3,
            seasonId: 2,
            poll: "coaches",
            week: 2,
            entries: Array.from({ length: 25 }, (_, i) => ({ rank: i + 1, teamId: 100 + i })),
          },
        ],
      }),
    );
    renderApp("/rankings");

    const table = await screen.findByRole("table", { name: "Maryland's rank by week" });
    const rows = within(table).getAllByRole("row").map((row) => row.textContent);
    // Week 2: not in a partial AP Top 25 (unknown), unranked in a full Coaches Top 25.
    expect(rows).toEqual(["WeekAP pollCoaches poll", "Week 112", "Week 2—NR"]);
  });
});

