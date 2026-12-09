import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { getGame, saveBoxScores, saveGameScore } from "@/services/games";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, maryland, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { GamePage, TeamGameStats } from "@/types/games";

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
}));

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
      coached: true,
    },
    status: "scheduled",
    overtimePeriods: 0,
    teamPeriods: [],
    opponentPeriods: [],
    teamStats: null,
    opponentStats: null,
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
  });
  afterEach(() => vi.clearAllMocks());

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
    });
    expect(await within(form).findByText("Saved.")).toBeInTheDocument();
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
});
