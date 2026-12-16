import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { getRecordsBook } from "@/services/records";
import { useDynastyStore } from "@/stores/dynastyStore";
import { byu, maryland, oregon, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { RecordCategory, RecordEntry, RecordsBook } from "@/types/records";

import { recordValue } from "./recordFormat";

vi.mock("@/services/dynasties", () => ({
  listFbsTeams: vi.fn(),
  listDynasties: vi.fn(),
  startDynasty: vi.fn(),
  selectDynasty: vi.fn(),
  updateDynasty: vi.fn(),
  deleteDynasty: vi.fn(),
}));
vi.mock("@/services/records", () => ({ getRecordsBook: vi.fn() }));

function entry(overrides: Partial<RecordEntry>): RecordEntry {
  return {
    rank: 1,
    value: 0,
    year: 2026,
    lastYear: null,
    school: maryland,
    player: null,
    game: null,
    note: null,
    ...overrides,
  };
}

function category(key: string, label: string, entries: RecordEntry[], format: RecordCategory["format"] = "count") {
  return { key, label, format, lowerIsBetter: false, entries };
}

const game = {
  id: 11,
  weekLabel: "Week 2",
  opponent: byu,
  location: "home" as const,
  teamScore: 42,
  opponentScore: 7,
  opponentRank: 9,
  outcome: "win" as const,
};
const lopez = { id: 5, firstName: "Alex", lastName: "Lopez", position: "QB" };

const book: RecordsBook = {
  school: maryland,
  schools: [maryland, oregon],
  seasons: 2,
  games: 24,
  sections: [
    {
      key: "teamGame",
      title: "Team: single game",
      records: [
        category("points", "Most points scored", [
          entry({ value: 42, game }),
          entry({ rank: 2, value: 38, year: 2027, game: { ...game, id: 12, opponentRank: null } }),
        ]),
        category("takeaways", "Most takeaways", []),
      ],
    },
    {
      key: "playerCareer",
      title: "Players: career",
      records: [
        category("passingYards", "Passing yards", [
          entry({ value: 7420, lastYear: 2027, player: lopez, note: "2 seasons, partly from game lines" }),
          entry({ rank: 1, value: 7420, year: 2027, player: { ...lopez, id: 6, lastName: "Key" } }),
        ]),
      ],
    },
  ],
};

describe("records book", () => {
  beforeEach(() => {
    useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
    vi.mocked(listDynasties).mockResolvedValue([summary]);
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("shows the current program's records, with the games they were set in", async () => {
    vi.mocked(getRecordsBook).mockResolvedValue(book);
    renderApp("/records");

    const points = await screen.findByRole("table", { name: "Team: single game: Most points scored" });
    expect(getRecordsBook).toHaveBeenCalledWith(1, maryland.id);
    const rows = within(points).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("142Maryland2026, Week 2 vs #9 BYU (W 42–7)");
    expect(within(rows[1]).getByRole("link")).toHaveAttribute("href", "/games/11");
    expect(rows[2]).toHaveTextContent("238Maryland2027, Week 2 vs BYU (W 42–7)");
    expect(screen.getByText("Nothing recorded yet.")).toBeInTheDocument();

    const career = screen.getByRole("table", { name: "Players: career: Passing yards" });
    const careerRows = within(career).getAllByRole("row");
    expect(careerRows[1]).toHaveTextContent("T-17,420A. Lopez, QB2026–2027 · Maryland2 seasons, partly from game lines");
    expect(careerRows[2]).toHaveTextContent("T-17,420A. Key, QB");
  });

  it("switches to the whole career", async () => {
    vi.mocked(getRecordsBook).mockResolvedValue(book);
    renderApp("/records");
    const select = await screen.findByLabelText("Program");

    vi.mocked(getRecordsBook).mockResolvedValue({ ...book, school: null });
    await userEvent.selectOptions(select, "career");
    expect(getRecordsBook).toHaveBeenLastCalledWith(1, null);
    expect(await screen.findByText("Every school coached", { exact: false })).toBeInTheDocument();
  });

  it("formats values", () => {
    expect(recordValue(1.5, "decimal")).toBe("1.5");
    expect(recordValue(30, "decimal")).toBe("30");
    expect(recordValue(41 / 3, "decimal")).toBe("13.7");
    expect(recordValue(3, "rank")).toBe("No. 3");
    expect(recordValue(14, "signed")).toBe("+14");
    expect(recordValue(-2, "signed")).toBe("-2");
  });
});
