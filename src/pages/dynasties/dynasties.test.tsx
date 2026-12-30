import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  deleteDynasty,
  listDynasties,
  listFbsTeams,
  selectDynasty,
  startDynasty,
  updateDynasty,
} from "@/services/dynasties";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import { renderApp } from "@/test/renderApp";
import type { DynastySummary, FbsTeam } from "@/types/dynasty";

vi.mock("@/services/dynasties", () => ({
  listFbsTeams: vi.fn(),
  listDynasties: vi.fn(),
  startDynasty: vi.fn(),
  selectDynasty: vi.fn(),
  updateDynasty: vi.fn(),
  deleteDynasty: vi.fn(),
}));

const teams: FbsTeam[] = [
  { schoolName: "BYU", nickname: "Cougars", abbreviation: "BYU", conference: "Big 12" },
  { schoolName: "Maryland", nickname: "Terrapins", abbreviation: "UMD", conference: "Big Ten" },
  { schoolName: "Oregon", nickname: "Ducks", abbreviation: "ORE", conference: "Big Ten" },
];

function summary(id: number, name: string, school: string, overrides: Partial<DynastySummary> = {}): DynastySummary {
  return {
    dynasty: {
      id,
      name,
      gameTitle: "College Football 26",
      startYear: 2026,
      createdAt: "2026-12-08T00:00:00Z",
      updatedAt: "2026-12-08T00:00:00Z",
    },
    coach: { id, dynastyId: id, firstName: "Cam", lastName: "Cosmic", archetype: null, notes: null },
    currentJob: {
      team: {
        id: 100 + id,
        dynastyId: id,
        schoolName: school,
        nickname: null,
        abbreviation: null,
        conference: "Big Ten",
        fcs: false,
        replacedSchool: null,
      },
      role: "offensive_coordinator",
      sinceYear: 2026,
    },
    seasonCount: 1,
    latestSeasonYear: 2026,
    record: { wins: 0, losses: 0 },
    ...overrides,
  };
}

const terps = summary(1, "Terps", "Maryland");
const ducks = summary(2, "Ducks", "Oregon", { seasonCount: 3, latestSeasonYear: 2028 });

describe("dynasties", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: null, dynasties: [], status: "idle", error: null });
    vi.mocked(listFbsTeams).mockResolvedValue(teams);
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("invites the user to start a dynasty when there are none", async () => {
    vi.mocked(listDynasties).mockResolvedValue([]);
    renderApp("/dynasties");

    expect(await screen.findByText("No dynasties yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start a dynasty" })).toHaveAttribute("href", "/dynasties/new");
  });

  it("starts a dynasty and opens the dashboard", async () => {
    const user = userEvent.setup();
    vi.mocked(listDynasties).mockResolvedValueOnce([]).mockResolvedValue([terps]);
    vi.mocked(startDynasty).mockResolvedValue(terps);
    renderApp("/dynasties/new");

    const team = await screen.findByLabelText("Team");
    await screen.findByRole("option", { name: "Maryland Terrapins" });
    // Teams are grouped by conference.
    expect(within(team).getByRole("group", { name: "Big Ten" })).toHaveTextContent("Oregon Ducks");

    await user.type(screen.getByLabelText("Dynasty name"), "Terps");
    await user.clear(screen.getByLabelText("First season"));
    await user.type(screen.getByLabelText("First season"), "2026");
    await user.type(screen.getByLabelText("First name"), "Cam");
    await user.type(screen.getByLabelText("Last name"), "Cosmic");
    await user.selectOptions(team, "Maryland");
    await user.click(screen.getByLabelText("Offensive coordinator"));
    await user.click(screen.getByRole("button", { name: "Start dynasty" }));

    expect(startDynasty).toHaveBeenCalledWith({
      name: "Terps",
      gameTitle: "College Football 26",
      startYear: 2026,
      coach: { firstName: "Cam", lastName: "Cosmic", archetype: null, notes: null },
      schoolName: "Maryland",
      role: "offensive_coordinator",
      customTeam: null,
    });
    expect(await screen.findByRole("heading", { level: 1, name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByText("Coach Cam Cosmic · Offensive coordinator · Terps")).toBeInTheDocument();
    expect(useDynastyStore.getState().activeId).toBe(1);
  });

  it("starts a dynasty at a custom team in a school's place", async () => {
    const user = userEvent.setup();
    vi.mocked(listDynasties).mockResolvedValueOnce([]).mockResolvedValue([terps]);
    vi.mocked(startDynasty).mockResolvedValue(terps);
    renderApp("/dynasties/new");

    await screen.findByRole("option", { name: "Maryland Terrapins" });
    await user.type(screen.getByLabelText("Dynasty name"), "Comets");
    await user.type(screen.getByLabelText("First name"), "Cam");
    await user.type(screen.getByLabelText("Last name"), "Cosmic");
    await user.click(screen.getByLabelText("My team is a custom team (made in Team Builder)"));
    await user.click(screen.getByRole("button", { name: "Start dynasty" }));
    expect(await screen.findByText("Enter your custom team's school name.")).toBeInTheDocument();
    expect(screen.getByText("Choose the school your custom team replaces.")).toBeInTheDocument();
    expect(startDynasty).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Custom team's school"), "Cosmic State");
    await user.type(screen.getByLabelText("Mascot"), "Comets");
    await user.type(screen.getByLabelText("Abbreviation"), "CSU");
    await user.selectOptions(screen.getByLabelText("School it replaces"), "Maryland");
    await user.click(screen.getByRole("button", { name: "Start dynasty" }));

    expect(startDynasty).toHaveBeenCalledWith(
      expect.objectContaining({
        schoolName: "Maryland",
        customTeam: { schoolName: "Cosmic State", nickname: "Comets", abbreviation: "CSU" },
      }),
    );
  });

  it("points out missing details before saving", async () => {
    const user = userEvent.setup();
    vi.mocked(listDynasties).mockResolvedValue([]);
    renderApp("/dynasties/new");
    await screen.findByRole("option", { name: "Maryland Terrapins" });

    await user.click(screen.getByRole("button", { name: "Start dynasty" }));

    expect(screen.getByText("Enter a dynasty name.")).toBeInTheDocument();
    expect(screen.getByText("Choose a team.")).toBeInTheDocument();
    expect(screen.getByLabelText("Dynasty name")).toHaveAttribute("aria-invalid", "true");
    expect(startDynasty).not.toHaveBeenCalled();
  });

  it("shows the backend's message next to the field it names", async () => {
    const user = userEvent.setup();
    vi.mocked(listDynasties).mockResolvedValue([]);
    vi.mocked(startDynasty).mockRejectedValue(
      new CommandError("The starting year must be between 2000 and 2200.", "validation", "startYear"),
    );
    renderApp("/dynasties/new");
    await screen.findByRole("option", { name: "Maryland Terrapins" });

    await user.type(screen.getByLabelText("Dynasty name"), "Terps");
    await user.clear(screen.getByLabelText("First season"));
    await user.type(screen.getByLabelText("First season"), "1999");
    await user.type(screen.getByLabelText("First name"), "Cam");
    await user.type(screen.getByLabelText("Last name"), "Cosmic");
    await user.selectOptions(screen.getByLabelText("Team"), "BYU");
    await user.click(screen.getByRole("button", { name: "Start dynasty" }));

    expect(await screen.findByText("The starting year must be between 2000 and 2200.")).toBeInTheDocument();
    expect(screen.getByLabelText("First season")).toHaveAttribute("aria-invalid", "true");
  });

  it("lists dynasties with the coach's job", async () => {
    vi.mocked(listDynasties).mockResolvedValue([terps, ducks]);
    renderApp("/dynasties");

    const list = await screen.findByRole("list", { name: "Dynasties" });
    const items = within(list).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Terps");
    expect(items[0]).toHaveTextContent("Active");
    expect(items[0]).toHaveTextContent("Offensive coordinator at Maryland since 2026");
    expect(items[0]).toHaveTextContent("1 season (2026)");
    expect(items[1]).toHaveTextContent("3 seasons (2026–2028)");
    expect(within(items[1]).queryByText("Active")).toBeNull();
  });

  it("switches dynasties from the list and the sidebar", async () => {
    const user = userEvent.setup();
    vi.mocked(listDynasties).mockResolvedValue([terps, ducks]);
    vi.mocked(selectDynasty).mockResolvedValue(ducks);
    renderApp("/dynasties");

    const list = await screen.findByRole("list", { name: "Dynasties" });
    await user.click(within(list).getByRole("button", { name: "Switch to this dynasty" }));
    expect(selectDynasty).toHaveBeenCalledWith(2);
    expect(await screen.findByRole("status")).toHaveTextContent("Switched to Ducks.");
    expect(useDynastyStore.getState().activeId).toBe(2);

    const switcher = screen.getByLabelText("Dynasty");
    expect(switcher).toHaveValue("2");
    await user.selectOptions(switcher, "1");
    expect(selectDynasty).toHaveBeenLastCalledWith(1);
    expect(useDynastyStore.getState().activeId).toBe(1);
  });

  it("renames a dynasty", async () => {
    const user = userEvent.setup();
    const renamed = summary(1, "Fear the Turtle", "Maryland");
    vi.mocked(listDynasties).mockResolvedValueOnce([terps]).mockResolvedValue([renamed]);
    vi.mocked(updateDynasty).mockResolvedValue(renamed);
    renderApp("/dynasties");

    await user.click(await screen.findByRole("button", { name: "Rename" }));
    const form = screen.getByRole("form", { name: "Rename Terps" });
    const name = within(form).getByLabelText("Dynasty name");
    await user.clear(name);
    await user.type(name, "Fear the Turtle");
    await user.click(within(form).getByRole("button", { name: "Save" }));

    expect(updateDynasty).toHaveBeenCalledWith(1, {
      name: "Fear the Turtle",
      gameTitle: "College Football 26",
      startYear: 2026,
    });
    const list = screen.getByRole("list", { name: "Dynasties" });
    expect(await within(list).findByText("Fear the Turtle")).toBeInTheDocument();
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("deletes a dynasty after confirming", async () => {
    const user = userEvent.setup();
    vi.mocked(listDynasties).mockResolvedValueOnce([terps, ducks]).mockResolvedValue([ducks]);
    vi.mocked(deleteDynasty).mockResolvedValue(undefined);
    renderApp("/dynasties");

    const list = await screen.findByRole("list", { name: "Dynasties" });
    await user.click(within(within(list).getAllByRole("listitem")[0]).getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("group", { name: "Confirm" })).toHaveTextContent("cannot be undone");
    await user.click(screen.getByRole("button", { name: "Yes, delete" }));

    expect(deleteDynasty).toHaveBeenCalledWith(1);
    expect(await screen.findByRole("status")).toHaveTextContent("Deleted Terps.");
    // The remaining dynasty becomes the active one.
    expect(useDynastyStore.getState().activeId).toBe(2);
  });
});
