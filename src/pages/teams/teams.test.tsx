import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { listTeams } from "@/services/schedule";
import { addTeamAlias, listTeamAliases, removeTeamAlias, updateTeam } from "@/services/teams";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, fcs, maryland, oregon, summary } from "@/test/fixtures";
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
  listTeamAliases: vi.fn(),
  addTeamAlias: vi.fn(),
  removeTeamAlias: vi.fn(),
}));

function teamsTable() {
  return screen.getByRole("table", { name: "Teams" });
}

describe("teams", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
    vi.mocked(listTeams).mockResolvedValue([byu, fcs, maryland, oregon]);
    vi.mocked(listTeamAliases).mockResolvedValue([{ id: 9, teamId: 1, alias: "TERPS" }]);
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("lists teams and finds them by any name", async () => {
    const user = userEvent.setup();
    renderApp("/teams");

    expect(await screen.findByText("4 of 4 teams")).toBeInTheDocument();
    const row = within(teamsTable()).getByText("Maryland").closest("tr")!;
    expect(row).toHaveTextContent("MarylandYour teamBig TenTERPS");

    await user.type(screen.getByLabelText("Search"), "terps");
    expect(screen.getByText("1 of 4 teams")).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Search"));
    await user.selectOptions(screen.getByLabelText("Conference"), "Big Ten");
    expect(screen.getByText("2 of 4 teams")).toBeInTheDocument();
  });

  it("moves a team to another conference", async () => {
    const user = userEvent.setup();
    vi.mocked(updateTeam).mockResolvedValue({ ...oregon, conference: "Big 12" });
    renderApp("/teams");

    await user.click(await screen.findByRole("button", { name: "Edit Oregon" }));
    const form = screen.getByRole("form", { name: "Edit Oregon" });
    await user.selectOptions(within(form).getByLabelText("Conference"), "Big 12");
    await user.click(within(form).getByRole("button", { name: "Save" }));

    expect(updateTeam).toHaveBeenCalledWith(2, {
      schoolName: "Oregon",
      nickname: null,
      abbreviation: null,
      conference: "Big 12",
    });
    const row = within(teamsTable()).getByText("Oregon").closest("tr")!;
    expect(row).toHaveTextContent("Big 12");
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
    expect(within(form).queryByLabelText("Conference")).toBeNull();
  });
});
