import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { addRosterPlayer, getRoster, removeRosterEntry, renamePlayer, saveRosterEntry } from "@/services/roster";
import { listSeasons } from "@/services/schedule";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import { maryland, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { RosterEntry, SeasonRoster } from "@/types/roster";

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
vi.mock("@/services/roster", () => ({
  getRoster: vi.fn(),
  addRosterPlayer: vi.fn(),
  saveRosterEntry: vi.fn(),
  renamePlayer: vi.fn(),
  removeRosterEntry: vi.fn(),
}));

function entry(id: number, lastName: string, overrides: Partial<RosterEntry> = {}): RosterEntry {
  return {
    id,
    playerId: id,
    teamSeasonId: 1,
    jerseyNumber: id,
    classYear: "FR",
    redshirting: false,
    redshirted: false,
    position: "QB",
    overall: 70,
    firstName: null,
    lastName,
    ...overrides,
  };
}

const washington = entry(7, "Washington", { firstName: "Malik", redshirting: true });
const hemby = entry(1, "Hemby", { firstName: "Roman", classYear: "JR", position: "HB" });

function roster(players: RosterEntry[], returning: SeasonRoster["returning"] = []): SeasonRoster {
  return { season: seasons[1], team: maryland, players, returning };
}

function rosterTable() {
  return screen.getByRole("table", { name: "Roster" });
}

describe("roster", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
    vi.mocked(listSeasons).mockResolvedValue(seasons);
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("shows the latest season's roster with classes as the game shows them", async () => {
    vi.mocked(getRoster).mockResolvedValue(
      roster([hemby, { ...washington, redshirting: false, redshirted: true }]),
    );
    renderApp("/roster");

    expect(await screen.findByText("2027 · Maryland · 2 players")).toBeInTheDocument();
    expect(getRoster).toHaveBeenCalledWith(2);
    const rows = within(rosterTable()).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("1Roman HembyHBJR70");
    expect(rows[2]).toHaveTextContent("7Malik WashingtonQBFR (RS)70");
  });

  it("adds a player as they show up", async () => {
    const user = userEvent.setup();
    vi.mocked(getRoster).mockResolvedValue(roster([]));
    vi.mocked(addRosterPlayer)
      .mockRejectedValueOnce(new CommandError("Enter the jersey number from 0 to 99.", "validation", "jerseyNumber"))
      .mockResolvedValue(roster([washington]));
    renderApp("/roster");

    await user.click(await screen.findByRole("button", { name: "Add player" }));
    const form = screen.getByRole("form", { name: "Add a player" });
    await user.type(within(form).getByLabelText("Last name"), "Washington");
    await user.selectOptions(within(form).getByLabelText("Position"), "QB");
    await user.type(within(form).getByLabelText("Jersey #"), "x");
    await user.click(within(form).getByRole("button", { name: "Add player" }));
    expect(within(form).getByText("Enter the jersey number as a whole number.")).toBeInTheDocument();
    expect(addRosterPlayer).not.toHaveBeenCalled();

    await user.clear(within(form).getByLabelText("Jersey #"));
    await user.type(within(form).getByLabelText("Jersey #"), "100");
    await user.click(within(form).getByRole("button", { name: "Add player" }));
    expect(await within(form).findByText("Enter the jersey number from 0 to 99.")).toBeInTheDocument();

    await user.clear(within(form).getByLabelText("Jersey #"));
    await user.type(within(form).getByLabelText("Jersey #"), "7");
    await user.selectOptions(within(form).getByLabelText("Class"), "FR");
    await user.selectOptions(within(form).getByLabelText("Redshirt"), "Redshirting this season");
    await user.click(within(form).getByRole("button", { name: "Add player" }));

    expect(addRosterPlayer).toHaveBeenLastCalledWith(
      2,
      { firstName: null, lastName: "Washington", position: "QB" },
      { jerseyNumber: 7, classYear: "FR", redshirting: true, redshirted: false, position: "QB", overall: null },
    );
    expect(await within(rosterTable()).findByText("Redshirting")).toBeInTheDocument();
    expect(screen.queryByRole("form", { name: "Add a player" })).toBeNull();
  });

  it("brings back last season's players with their next class", async () => {
    const user = userEvent.setup();
    const suggested = { ...washington, redshirting: false, redshirted: true, overall: null };
    vi.mocked(getRoster).mockResolvedValue(
      roster([], [{ lastSeason: { ...washington, teamSeasonId: 0 }, suggested }]),
    );
    vi.mocked(saveRosterEntry).mockResolvedValue(roster([{ ...washington, ...suggested }]));
    renderApp("/roster");

    const table = await screen.findByRole("table", { name: "Returning players" });
    expect(within(table).getAllByRole("row")[1]).toHaveTextContent("Malik WashingtonQB · FR · redshirtedFR (RS)");
    await user.click(within(table).getByRole("button", { name: "Add Malik Washington" }));

    expect(saveRosterEntry).toHaveBeenCalledWith(2, 7, suggested);
    expect(within(rosterTable()).getByText("FR (RS)")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Returning players" })).toBeNull();
  });

  it("edits a player's name and entry", async () => {
    const user = userEvent.setup();
    vi.mocked(getRoster).mockResolvedValue(roster([hemby]));
    vi.mocked(renamePlayer).mockResolvedValue(roster([hemby]));
    vi.mocked(saveRosterEntry).mockResolvedValue(roster([{ ...hemby, firstName: "R.", overall: 88 }]));
    renderApp("/roster");

    await user.click(await screen.findByRole("button", { name: "Edit Roman Hemby" }));
    const form = screen.getByRole("form", { name: "Edit Roman Hemby" });
    await user.clear(within(form).getByLabelText("First name"));
    await user.type(within(form).getByLabelText("First name"), "R.");
    await user.clear(within(form).getByLabelText("Overall"));
    await user.type(within(form).getByLabelText("Overall"), "88");
    await user.click(within(form).getByRole("button", { name: "Save" }));

    expect(renamePlayer).toHaveBeenCalledWith(2, 1, { firstName: "R.", lastName: "Hemby", position: "HB" });
    expect(saveRosterEntry).toHaveBeenCalledWith(2, 1, expect.objectContaining({ overall: 88, classYear: "JR" }));
    expect(await within(rosterTable()).findByText("R. Hemby")).toBeInTheDocument();
  });

  it("explains why a player with statistics stays", async () => {
    const user = userEvent.setup();
    vi.mocked(getRoster).mockResolvedValue(roster([hemby]));
    vi.mocked(removeRosterEntry).mockRejectedValue(
      new CommandError("Hemby has statistics in 2027 games, so they stay on the 2027 roster.", "conflict"),
    );
    renderApp("/roster");

    await user.click(await screen.findByRole("button", { name: "Remove Roman Hemby" }));
    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Hemby has statistics in 2027 games");
  });

  it("says when the coach had no team", async () => {
    vi.mocked(getRoster).mockResolvedValue({ ...roster([]), team: null });
    renderApp("/roster");
    expect(await screen.findByText("The coach had no team in 2027, so there is no roster.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add player" })).toBeNull();
  });
});
