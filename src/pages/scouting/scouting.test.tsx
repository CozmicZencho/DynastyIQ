import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { readScoutingScreenshots } from "@/services/recognition";
import { listSeasons, listTeams } from "@/services/schedule";
import { deleteScoutedRoster, getScoutedRoster, listScoutedRosters, saveScoutedRoster } from "@/services/scouting";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, fcs, maryland, oregon, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { RecognizedScouting, ScoutedPlayer, ScoutedRoster } from "@/types/scouting";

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
vi.mock("@/services/recognition", () => ({
  getRecognitionStatus: vi.fn(),
  readScreenshots: vi.fn(),
  readScheduleScreenshots: vi.fn(),
  readSeasonScreenshots: vi.fn(),
  readRosterScreenshots: vi.fn(),
  readScoutingScreenshots: vi.fn(),
  recordScreenshotImports: vi.fn(),
}));
vi.mock("@/services/scouting", () => ({
  listScoutedRosters: vi.fn(),
  getScoutedRoster: vi.fn(),
  saveScoutedRoster: vi.fn(),
  deleteScoutedRoster: vi.fn(),
}));

function player(name: string, position: string, overall: number, more: Partial<ScoutedPlayer> = {}): ScoutedPlayer {
  return { name, classYear: "JR", redshirted: true, redshirting: false, position, overall, ...more };
}

const oregonRoster: ScoutedRoster = {
  seasonId: 2,
  team: oregon,
  ratings: { overall: 92, offense: 94, defense: 88 },
  players: [player("D.Moore", "QB", 95), player("J.Jackson", "HB", 90, { classYear: "FR", redshirted: false, redshirting: true })],
};

const emptyRoster = (team = byu): ScoutedRoster => ({
  seasonId: 2,
  team,
  ratings: { overall: null, offense: null, defense: null },
  players: [],
});

describe("scouting", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
    vi.mocked(listSeasons).mockResolvedValue(seasons);
    vi.mocked(listTeams).mockResolvedValue([maryland, oregon, byu, fcs]);
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("lists the teams scouted and shows a roster", async () => {
    vi.mocked(listScoutedRosters).mockResolvedValue([{ team: oregon, ratings: oregonRoster.ratings, players: 2 }]);
    vi.mocked(getScoutedRoster).mockResolvedValue(oregonRoster);
    renderApp("/scouting");

    const teams = await screen.findByRole("table", { name: "Teams scouted" });
    expect(within(teams).getAllByRole("row")[1]).toHaveTextContent("Oregon9294882");
    const roster = await screen.findByRole("table", { name: "Oregon players" });
    const rows = within(roster).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("D.MooreJR (RS)QB95");
    expect(rows[2]).toHaveTextContent("J.JacksonFR (redshirting)HB90");
    expect(getScoutedRoster).toHaveBeenCalledWith(2, oregon.id);

    vi.mocked(listScoutedRosters).mockResolvedValue([]);
    await userEvent.click(screen.getByRole("button", { name: "Delete Oregon roster" }));
    expect(deleteScoutedRoster).toHaveBeenCalledWith(2, oregon.id);
    expect(await screen.findByText(/No other team's roster is saved for 2027 yet/)).toBeInTheDocument();
  });

  it("reads another team's roster, adds it to what is saved, and saves it", async () => {
    const user = userEvent.setup();
    const read: RecognizedScouting = {
      screens: [
        {
          name: "rosters.png",
          screenType: null,
          imageHash: null,
          problem: null,
          earlierGameIds: [],
          readBefore: false,
          summary: { values: 12, fairlySure: 1, unclear: 1 },
        },
        {
          name: "mine.png",
          screenType: null,
          imageHash: null,
          problem: "Shows your team, Maryland. Read your roster on the Roster page.",
          earlierGameIds: [],
          readBefore: false,
          summary: null,
        },
      ],
      rosters: [
        {
          shownName: "BYU",
          team: byu,
          ratings: { overall: 85, offense: 84, defense: null },
          ratingsConfidence: { overall: 0.99, offense: 0.95 },
          players: [
            {
              player: player("O.Washington", "HB", 77, { classYear: "FR", redshirted: false, redshirting: true }),
              confidence: { name: 0.92, classYear: 1, redshirting: 1, position: 1, overall: 1 },
              issues: [],
            },
            {
              player: player("D.Newcomb", "WR", 77),
              confidence: { name: 1, classYear: 1, position: 1, overall: 0.86 },
              issues: [{ field: "overall", message: "OVR: not read clearly: '77-'." }],
            },
          ],
          issues: [],
        },
      ],
    };
    vi.mocked(listScoutedRosters).mockResolvedValue([]);
    vi.mocked(readScoutingScreenshots).mockResolvedValue(read);
    vi.mocked(getScoutedRoster).mockResolvedValue({
      ...emptyRoster(),
      ratings: { overall: 80, offense: 80, defense: 81 },
      players: [player("K.Old", "CB", 70), player("d.newcomb", "WR", 70)],
    });
    vi.mocked(saveScoutedRoster)
      .mockRejectedValueOnce(new CommandError("Enter the player's name.", "validation", "players.0.name"))
      .mockResolvedValue({ ...emptyRoster(), players: [player("O.Washington", "HB", 77)] });
    renderApp("/scouting");

    const file = new File(["png"], "rosters.png", { type: "image/png" });
    await user.click(await screen.findByRole("button", { name: "Import" }));
    await user.upload(screen.getByLabelText("Screenshots"), file);
    await user.click(screen.getByRole("button", { name: "Read 1 screenshot" }));
    expect(readScoutingScreenshots).toHaveBeenCalledWith(2, [file]);
    expect(await screen.findByText("2 players of 1 team read. Check them below, then save each team.")).toBeInTheDocument();
    expect(screen.getByText(/Read your roster on the Roster page/)).toBeInTheDocument();

    const review = screen.getByRole("table", { name: "BYU players" });
    expect(screen.getByLabelText("BYU team")).toHaveValue(String(byu.id));
    expect(screen.getByLabelText("BYU team OFF")).toHaveAttribute("data-unsure", "true");
    expect(within(review).getByLabelText("O.Washington name")).toHaveAttribute("data-unsure", "true");
    expect(within(review).getByLabelText("D.Newcomb overall")).toHaveAttribute("data-flagged", "true");
    expect(within(review).getByLabelText("O.Washington redshirt")).toHaveValue("redshirting");

    await user.click(screen.getByRole("button", { name: "Save 2 players" }));
    expect(await within(review).findByText("Enter the player's name.")).toBeInTheDocument();
    expect(within(review).getByLabelText("O.Washington name")).toHaveAttribute("aria-invalid", "true");

    await user.click(within(review).getByLabelText("Keep D.Newcomb"));
    vi.mocked(listScoutedRosters).mockResolvedValue([{ team: byu, ratings: emptyRoster().ratings, players: 1 }]);
    await user.click(screen.getByRole("button", { name: "Save 1 player" }));
    // Players already saved stay unless read again, and a rating not read keeps the saved one.
    expect(saveScoutedRoster).toHaveBeenLastCalledWith(2, byu.id, {
      ratings: { overall: 85, offense: 84, defense: 81 },
      players: [
        player("O.Washington", "HB", 77, { classYear: "FR", redshirted: false, redshirting: true }),
        player("K.Old", "CB", 70),
        player("d.newcomb", "WR", 70),
      ],
    });
    expect(await screen.findByRole("table", { name: "Teams scouted" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "BYU players" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save 1 player" })).not.toBeInTheDocument();
  });

  it("asks for the team when the screen's team isn't known", async () => {
    const user = userEvent.setup();
    vi.mocked(listScoutedRosters).mockResolvedValue([]);
    vi.mocked(readScoutingScreenshots).mockResolvedValue({
      screens: [],
      rosters: [
        {
          shownName: "NOWHERE",
          team: null,
          ratings: { overall: null, offense: null, defense: null },
          ratingsConfidence: {},
          players: [{ player: player("A.Lopez", "QB", 97), confidence: {}, issues: [] }],
          issues: ['No team in this dynasty is called "NOWHERE". Choose the team.'],
        },
      ],
    });
    vi.mocked(getScoutedRoster).mockResolvedValue(emptyRoster(oregon));
    vi.mocked(saveScoutedRoster).mockResolvedValue(emptyRoster(oregon));
    renderApp("/scouting");

    await user.click(await screen.findByRole("button", { name: "Import" }));
    await user.upload(screen.getByLabelText("Screenshots"), new File(["png"], "r.png", { type: "image/png" }));
    await user.click(screen.getByRole("button", { name: "Read 1 screenshot" }));
    expect(await screen.findByRole("list", { name: "NOWHERE notes" })).toHaveTextContent("Choose the team.");
    await user.click(screen.getByRole("button", { name: "Save 1 player" }));
    expect(await screen.findByText("Choose the team this roster belongs to.")).toBeInTheDocument();
    expect(saveScoutedRoster).not.toHaveBeenCalled();

    const select = screen.getByLabelText("NOWHERE team");
    // The FCS opponent stands for every FCS school, so it isn't offered.
    expect(within(select).queryByRole("option", { name: "FCS" })).not.toBeInTheDocument();
    await user.selectOptions(select, String(oregon.id));
    await user.click(screen.getByRole("button", { name: "Save 1 player" }));
    expect(saveScoutedRoster).toHaveBeenCalledWith(2, oregon.id, {
      ratings: { overall: null, offense: null, defense: null },
      players: [player("A.Lopez", "QB", 97)],
    });
  });
});
