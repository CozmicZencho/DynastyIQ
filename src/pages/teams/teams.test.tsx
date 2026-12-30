import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { listTeams } from "@/services/schedule";
import {
  addTeam,
  addTeamAlias,
  listTeamAliases,
  listTeamConferences,
  moveTeamConference,
  removeTeamAlias,
  replaceWithCustomTeam,
  restoreReplacedSchool,
  updateTeam,
} from "@/services/teams";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, fcs, maryland, oregon, summary, team } from "@/test/fixtures";
import type { TeamConference } from "@/types/dynasty";
import { renderApp } from "@/test/renderApp";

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
vi.mock("@/services/teams", () => ({
  updateTeam: vi.fn(),
  addTeam: vi.fn(),
  listTeamConferences: vi.fn(),
  moveTeamConference: vi.fn(),
  listTeamAliases: vi.fn(),
  addTeamAlias: vi.fn(),
  removeTeamAlias: vi.fn(),
  replaceWithCustomTeam: vi.fn(),
  restoreReplacedSchool: vi.fn(),
}));

function conferenceTable(name: string) {
  return screen.getByRole("table", { name: `${name} teams` });
}

function seat(teamId: number, conference: string | null, previous?: string | null): TeamConference {
  return { teamId, conference, moved: previous !== undefined, previous: previous ?? null };
}

/** The 2027 conferences: as the teams say, with Oregon new to the Big Ten from the Pac-12. */
const conferences2027 = [seat(1, "Big Ten"), seat(2, "Big Ten", "Pac-12"), seat(3, "Big 12"), seat(4, null)];

describe("teams", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
    vi.mocked(listTeams).mockResolvedValue([byu, fcs, maryland, oregon]);
    vi.mocked(listTeamAliases).mockResolvedValue([{ id: 9, teamId: 1, alias: "TERPS" }]);
    vi.mocked(listTeamConferences).mockImplementation(async (_, year) =>
      year === 2027 ? conferences2027 : [seat(1, "Big Ten"), seat(2, "Pac-12"), seat(3, "Big 12"), seat(4, null)],
    );
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("groups teams by their conference in the season picked and finds them by any name", async () => {
    const user = userEvent.setup();
    renderApp("/teams");

    expect(await screen.findByText("4 of 4 teams")).toBeInTheDocument();
    expect(listTeamConferences).toHaveBeenCalledWith(1, 2027);
    const bigTen = conferenceTable("Big Ten");
    const row = within(bigTen).getByText("Maryland").closest("tr")!;
    expect(row).toHaveTextContent("MarylandYour teamTERPS");
    expect(within(bigTen).getByText("Oregon").closest("tr")).toHaveTextContent("New in 2027, from Pac-12");
    expect(within(conferenceTable("FCS")).getByText("FCS")).toBeInTheDocument();
    // Every conference shows, even an empty one, with a + to fill it.
    expect(screen.getByRole("region", { name: /^SEC/ })).toHaveTextContent("No schools in 2027.");
    expect(screen.queryByRole("button", { name: "Add a school to FCS" })).toBeNull();

    // An earlier season has Oregon in the Pac-12.
    await user.selectOptions(screen.getByLabelText("Season"), "2026");
    expect(
      await within(await screen.findByRole("table", { name: "Pac-12 teams" })).findByText("Oregon"),
    ).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "2028 (next season)" })).toBeInTheDocument();

    await user.type(screen.getByLabelText("Search"), "terps");
    expect(screen.getByText("1 of 4 teams")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Pac-12 teams" })).toBeNull();
  });

  it("moves a school into a conference from the season picked with the + button", async () => {
    const user = userEvent.setup();
    vi.mocked(moveTeamConference).mockResolvedValue([
      seat(1, "Big Ten"),
      seat(2, "Big Ten"),
      seat(3, "SEC", "Big 12"),
      seat(4, null),
    ]);
    renderApp("/teams");

    await user.click(await screen.findByRole("button", { name: "Add a school to SEC" }));
    const form = screen.getByRole("form", { name: "Move a school to SEC" });
    await user.selectOptions(within(form).getByLabelText("Move a school here from 2027 on"), "BYU");
    await user.click(within(form).getByRole("button", { name: "Move" }));

    expect(moveTeamConference).toHaveBeenCalledWith(3, { fromYear: 2027, conference: "SEC" });
    expect(await within(conferenceTable("SEC")).findByText("New in 2027, from Big 12")).toBeInTheDocument();
  });

  it("adds a new school to a conference from the season picked", async () => {
    const user = userEvent.setup();
    const montana = team(5, "Montana", "Mountain West");
    vi.mocked(addTeam)
      .mockRejectedValueOnce(new CommandError("Enter a school name.", "validation", "schoolName"))
      .mockResolvedValue(montana);
    renderApp("/teams");

    await user.click(await screen.findByRole("button", { name: "Add a school to Mountain West" }));
    const form = screen.getByRole("form", { name: "Add a new school to Mountain West" });
    await user.click(within(form).getByRole("button", { name: "Add" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("Enter a school name.");

    vi.mocked(listTeams).mockResolvedValue([byu, fcs, maryland, montana, oregon]);
    vi.mocked(listTeamConferences).mockResolvedValue([...conferences2027, seat(5, "Mountain West", null)]);
    await user.type(within(form).getByLabelText("Or add a new school"), "Montana");
    await user.click(within(form).getByRole("button", { name: "Add" }));

    expect(addTeam).toHaveBeenLastCalledWith(
      1,
      { schoolName: "Montana", nickname: null, abbreviation: null, conference: "Mountain West" },
      2027,
    );
    // The new school opens for editing, to fill in its nickname.
    expect(await screen.findByRole("form", { name: "Edit Montana" })).toBeInTheDocument();
    expect(within(conferenceTable("Mountain West")).getByText("New in 2027")).toBeInTheDocument();
  });

  it("moves a team to another conference from its editor", async () => {
    const user = userEvent.setup();
    vi.mocked(updateTeam).mockResolvedValue(oregon);
    vi.mocked(moveTeamConference).mockResolvedValue(conferences2027);
    renderApp("/teams");

    await user.click(await screen.findByRole("button", { name: "Edit Oregon" }));
    const form = screen.getByRole("form", { name: "Edit Oregon" });
    await user.selectOptions(within(form).getByLabelText("Conference from 2027 on"), "Big 12");
    await user.click(within(form).getByRole("button", { name: "Save" }));

    expect(updateTeam).toHaveBeenCalledWith(2, {
      schoolName: "Oregon",
      nickname: null,
      abbreviation: null,
      conference: "Big Ten",
    });
    expect(moveTeamConference).toHaveBeenCalledWith(2, { fromYear: 2027, conference: "Big 12" });
  });

  it("adds and removes other names", async () => {
    const user = userEvent.setup();
    vi.mocked(addTeamAlias)
      .mockRejectedValueOnce(new CommandError('"COUGS" is already used for BYU.', "conflict"))
      .mockResolvedValue({ id: 10, teamId: 1, alias: "UMD" });
    vi.mocked(removeTeamAlias).mockResolvedValue();
    renderApp("/teams");

    await user.click(await screen.findByRole("button", { name: "Edit Maryland" }));
    const name = screen.getByLabelText("Another name");
    await user.type(name, "COUGS{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent('"COUGS" is already used for BYU.');

    await user.clear(name);
    await user.type(name, "UMD{Enter}");
    const list = await screen.findByRole("list", { name: "Other names for Maryland" });
    expect(within(list).getByText("UMD")).toBeInTheDocument();
    expect(addTeamAlias).toHaveBeenLastCalledWith(1, "UMD");

    await user.click(within(list).getByRole("button", { name: "Remove TERPS" }));
    expect(removeTeamAlias).toHaveBeenCalledWith(9);
    expect(within(list).queryByText("TERPS")).toBeNull();
  });

  it("does not offer a conference for the FCS opponent", async () => {
    const user = userEvent.setup();
    renderApp("/teams");
    await user.click(await screen.findByRole("button", { name: "Edit FCS" }));
    const form = screen.getByRole("form", { name: "Edit FCS" });
    expect(within(form).queryByLabelText(/Conference/)).toBeNull();
  });

  it("puts a custom team in a school's place and brings the school back", async () => {
    const user = userEvent.setup();
    const custom = {
      ...team(3, "Cosmic State", "Big 12"),
      nickname: "Comets",
      abbreviation: "CSU",
      replacedSchool: "BYU",
    };
    vi.mocked(replaceWithCustomTeam)
      .mockRejectedValueOnce(
        new CommandError(
          "BYU already has games, polls, or other seasons recorded, so it can't be replaced.",
          "conflict",
        ),
      )
      .mockResolvedValue(custom);
    renderApp("/teams");

    await user.click(await screen.findByRole("button", { name: "Edit BYU" }));
    await user.click(screen.getByRole("button", { name: "Replace with a custom team" }));
    const form = screen.getByRole("form", { name: "Replace BYU with a custom team" });
    await user.type(within(form).getByLabelText("Custom team's school"), "Cosmic State");
    await user.type(within(form).getByLabelText("Mascot"), "Comets");
    await user.type(within(form).getByLabelText("Abbreviation"), "CSU");
    await user.click(within(form).getByRole("button", { name: "Replace BYU" }));
    expect(await within(form).findByRole("alert")).toHaveTextContent("BYU already has games");

    vi.mocked(listTeams).mockResolvedValue([custom, fcs, maryland, oregon]);
    await user.click(within(form).getByRole("button", { name: "Replace BYU" }));
    expect(replaceWithCustomTeam).toHaveBeenLastCalledWith(3, {
      schoolName: "Cosmic State",
      nickname: "Comets",
      abbreviation: "CSU",
    });
    const row = (await within(conferenceTable("Big 12")).findByText("Cosmic State")).closest("tr")!;
    expect(row).toHaveTextContent("Custom");

    vi.mocked(restoreReplacedSchool).mockResolvedValue(byu);
    vi.mocked(listTeams).mockResolvedValue([byu, fcs, maryland, oregon]);
    await user.click(screen.getByRole("button", { name: "Edit Cosmic State" }));
    await user.click(screen.getByRole("button", { name: "Bring back BYU" }));
    expect(restoreReplacedSchool).toHaveBeenCalledWith(3);
    expect(await within(conferenceTable("Big 12")).findByText("BYU")).toBeInTheDocument();
  });

  it("does not offer to replace the FCS opponent", async () => {
    const user = userEvent.setup();
    renderApp("/teams");
    await user.click(await screen.findByRole("button", { name: "Edit FCS" }));
    expect(screen.queryByRole("button", { name: "Replace with a custom team" })).toBeNull();
  });
});
