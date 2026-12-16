import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deleteAllAmericanList, getAllAmericans, saveAllAmericanList } from "@/services/awards";
import { listDynasties } from "@/services/dynasties";
import { readAllAmericanScreenshots } from "@/services/recognition";
import { listSeasons, listTeams } from "@/services/schedule";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, maryland, oregon, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { AllAmerican, RecognizedAllAmericans, SeasonAllAmericans } from "@/types/awards";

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
  readAllAmericanScreenshots: vi.fn(),
  recordScreenshotImports: vi.fn(),
}));
vi.mock("@/services/awards", () => ({
  getAllAmericans: vi.fn(),
  saveAllAmericanList: vi.fn(),
  deleteAllAmericanList: vi.fn(),
}));

function row(id: number, position: string, name: string, school = maryland, own = school.id === maryland.id): AllAmerican {
  return { id, position, name, school, rank: 1, classYear: "SR", redshirted: true, own };
}

const empty: SeasonAllAmericans = { seasonId: 2, team: maryland, lists: [] };
const saved: SeasonAllAmericans = {
  seasonId: 2,
  team: maryland,
  lists: [
    {
      scope: "National",
      team: "first",
      rows: [row(1, "QB", "Alex Lopez"), { ...row(2, "WR", "Bob Ferrell", oregon), rank: null, redshirted: false }],
    },
    { scope: "ACC", team: "freshman", rows: [row(3, "HB", "Lester Boren")] },
  ],
};

describe("awards", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
    vi.mocked(listSeasons).mockResolvedValue(seasons);
    vi.mocked(listTeams).mockResolvedValue([maryland, oregon, byu]);
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("shows the season's lists with your players marked", async () => {
    vi.mocked(getAllAmericans).mockResolvedValue(saved);
    renderApp("/awards");

    const national = await screen.findByRole("table", { name: "National 1st Team" });
    const rows = within(national).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("QBAlex LopezYours1MarylandSR (RS)");
    expect(rows[2]).toHaveTextContent("WRBob FerrellOregonSR");
    expect(rows[2]).not.toHaveTextContent("Yours");
    expect(screen.getByRole("table", { name: "ACC Freshman" })).toBeInTheDocument();
    const yours = screen.getByRole("list", { name: "Your All-Americans" });
    expect(yours).toHaveTextContent("Alex LopezQB· National 1st Team");
    expect(yours).toHaveTextContent("Lester BorenHB· ACC Freshman");

    vi.mocked(deleteAllAmericanList).mockResolvedValue({ ...saved, lists: [saved.lists[0]] });
    await userEvent.click(screen.getByRole("button", { name: "Delete ACC Freshman" }));
    expect(deleteAllAmericanList).toHaveBeenCalledWith(2, "ACC", "freshman");
    expect(await screen.findByRole("table", { name: "National 1st Team" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "ACC Freshman" })).not.toBeInTheDocument();
  });

  it("reads lists from screenshots for review and saves each one", async () => {
    const user = userEvent.setup();
    const read: RecognizedAllAmericans = {
      screens: [
        { name: "aa.png", screenType: null, imageHash: null, problem: null, earlierGameIds: [], readBefore: false, summary: { values: 10, fairlySure: 1, unclear: 1 } },
      ],
      lists: [
        {
          scope: "National",
          scopeShown: "NATIONAL",
          team: "first",
          rows: [
            {
              row: { position: "QB", name: "Alex Lopez", schoolId: 1, rank: 1, classYear: "FR", redshirted: true },
              schoolShown: "Maryland",
              own: true,
              confidence: { position: 1, name: 1, schoolId: 0.95, rank: 0.95, classYear: 1 },
              issues: [],
            },
            {
              row: { position: "MIKE", name: "Sean Akbar", schoolId: null, rank: null, classYear: "SR", redshirted: true },
              schoolShown: "Pitt U",
              own: false,
              confidence: { name: 1, schoolId: 0.95 },
              issues: [{ field: "schoolId", message: "\"Pitt U\" didn't match a school. Choose it." }],
            },
          ],
          issues: ["aa.png: 1 faded row (the list was still scrolling) couldn't be read."],
        },
      ],
    };
    vi.mocked(getAllAmericans).mockResolvedValue(empty);
    vi.mocked(readAllAmericanScreenshots).mockResolvedValue(read);
    vi.mocked(saveAllAmericanList)
      .mockRejectedValueOnce(new CommandError("Choose the player's school.", "validation", "rows.1.schoolId"))
      .mockResolvedValue(saved);
    renderApp("/awards");

    const file = new File(["png"], "aa.png", { type: "image/png" });
    await user.click(await screen.findByRole("button", { name: "Import" }));
    await user.upload(screen.getByLabelText("Screenshots"), file);
    await user.click(screen.getByRole("button", { name: "Read 1 screenshot" }));
    expect(readAllAmericanScreenshots).toHaveBeenCalledWith(2, [file]);
    expect(await screen.findByText("1 list with 2 players read. Check them below, then save each list.")).toBeInTheDocument();

    const review = screen.getByRole("table", { name: "National 1st Team read from screenshots" });
    expect(screen.getByLabelText("List scope")).toHaveValue("National");
    expect(screen.getByLabelText("List team")).toHaveValue("first");
    expect(within(review).getByLabelText("Alex Lopez school")).toHaveValue("1");
    expect(within(review).getByLabelText("Alex Lopez school")).toHaveAttribute("data-unsure", "true");
    expect(within(review).getByText("Yours")).toBeInTheDocument();
    expect(within(review).getByLabelText("Sean Akbar school")).toHaveAttribute("data-flagged", "true");
    expect(within(review).getByText("\"Pitt U\" didn't match a school. Choose it.")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "List notes" })).toHaveTextContent("faded row");

    await user.click(screen.getByRole("button", { name: "Save list" }));
    expect(await within(review).findByText("Choose the player's school.")).toBeInTheDocument();
    expect(within(review).getByLabelText("Sean Akbar school")).toHaveAttribute("aria-invalid", "true");

    await user.selectOptions(within(review).getByLabelText("Sean Akbar school"), String(oregon.id));
    await user.click(screen.getByRole("button", { name: "Save list" }));
    expect(saveAllAmericanList).toHaveBeenLastCalledWith({
      seasonId: 2,
      scope: "National",
      team: "first",
      rows: [
        { position: "QB", name: "Alex Lopez", schoolId: 1, rank: 1, classYear: "FR", redshirted: true },
        { position: "MIKE", name: "Sean Akbar", schoolId: oregon.id, rank: null, classYear: "SR", redshirted: true },
      ],
    });
    expect(await screen.findByRole("table", { name: "National 1st Team" })).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "National 1st Team read from screenshots" })).not.toBeInTheDocument();
  });

  it("adds a list by hand", async () => {
    const user = userEvent.setup();
    vi.mocked(getAllAmericans).mockResolvedValue(empty);
    vi.mocked(saveAllAmericanList).mockResolvedValue(saved);
    renderApp("/awards");

    expect(await screen.findByText(/No All-American lists for this season yet/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "New list" }));
    await user.selectOptions(screen.getByLabelText("List scope"), "SEC");
    await user.selectOptions(screen.getByLabelText("List team"), "second");
    await user.type(screen.getByLabelText("Row 1 position"), "k");
    await user.type(screen.getByLabelText("Row 1 name"), "Ramon Ficken");
    await user.selectOptions(screen.getByLabelText("Ramon Ficken school"), String(maryland.id));
    expect(screen.getByText("Yours")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save list" }));
    expect(saveAllAmericanList).toHaveBeenCalledWith({
      seasonId: 2,
      scope: "SEC",
      team: "second",
      rows: [{ position: "K", name: "Ramon Ficken", schoolId: maryland.id, rank: null, classYear: null, redshirted: false }],
    });
  });
});
