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
  savePollRelease,
  saveTeamRank,
  setTrackedPolls,
} from "@/services/rankings";
import { getSeasonCalendar, listSeasons, listTeams } from "@/services/schedule";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, calendar, fcs, maryland, oregon, seasons, summary, team } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { Bracket, BracketGame, PlayoffRound, SeasonRankings } from "@/types/rankings";

import { seedSource } from "./PlayoffSection";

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

    expect(savePollRelease).toHaveBeenCalledWith(2, "ap", 5, [{ rank: 2, teamId: 2 }]);
    expect(await screen.findByText("Saved the AP poll Week 5 Top 25.")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Week 5 · recorded" })).toBeInTheDocument();
    // The final Top 25 is offered only when it is turned on.
    expect(screen.queryByRole("option", { name: /^Final/ })).toBeNull();
  });

  it("fills the seeds from the latest CFP ranking and records a result", async () => {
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
    await user.click(within(seeds).getByRole("button", { name: "Fill from the CFP rankings, Conference Championship Top 25" }));
    expect(within(seeds).getByLabelText("Seed 1")).toHaveValue(String(byu.id));
    // An exception: a conference champion from outside the top 12 takes seed 12.
    await user.selectOptions(within(seeds).getByLabelText("Seed 12"), "");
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

  it("picks the Top 25 the seeds come from", () => {
    const r = (poll: "ap" | "coaches" | "cfp", week: number | null) => ({
      id: 0, seasonId: 1, poll, week, entries: [{ rank: 1, teamId: 1 }],
    });
    expect(seedSource([r("ap", 16), r("cfp", 12), r("cfp", 15), r("cfp", null)])).toEqual(r("cfp", 15));
    expect(seedSource([r("coaches", 16), r("ap", 14)])).toEqual(r("ap", 14));
    expect(seedSource([r("ap", null)])).toBeNull();
  });
});
