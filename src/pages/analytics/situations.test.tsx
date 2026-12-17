import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { listDynasties } from "@/services/dynasties";
import { listSeasons } from "@/services/schedule";
import { getOffensiveIdentity, getSituations } from "@/services/situations";
import { useDynastyStore } from "@/stores/dynastyStore";
import { maryland, seasons, summary } from "@/test/fixtures";
import { renderApp } from "@/test/renderApp";
import type { Conversions, OffensiveIdentity, SeasonIdentity, SeasonSituations, SplitLine } from "@/types/situations";
import { conversionText, identityRows, numberText, possessionText, splitLabel } from "./situationsFormat";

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
vi.mock("@/services/situations", () => ({ getSituations: vi.fn(), getOffensiveIdentity: vi.fn() }));

const none: Conversions = { made: 0, attempts: 0, games: 0 };

function line(kind: SplitLine["kind"], wins: number, losses: number, overrides: Partial<SplitLine> = {}): SplitLine {
  return {
    kind,
    record: { wins, losses },
    points: 30,
    pointsAllowed: 20,
    yardsPerPlay: 6.2,
    yardsPerPlayAllowed: 5.1,
    thirdDown: 44.4,
    turnoverMargin: 0.5,
    boxScores: wins + losses,
    ...overrides,
  };
}

function situations(overrides: Partial<SeasonSituations> = {}): SeasonSituations {
  return {
    seasonId: 2,
    year: 2027,
    team: maryland,
    games: 10,
    ranksRecorded: true,
    splits: [
      line("all", 8, 2),
      line("vsRanked", 2, 2, { points: 21, pointsAllowed: 24 }),
      line("close", 3, 1),
    ],
    periods: [
      { label: "Q1", points: 7, pointsAllowed: 3.5, games: 10 },
      { label: "Q2", points: 10, pointsAllowed: 7, games: 10 },
      { label: "Q3", points: 6, pointsAllowed: 3, games: 10 },
      { label: "Q4", points: 7, pointsAllowed: 6.5, games: 10 },
    ],
    standings: [
      { moment: "halftime", standing: "leading", record: { wins: 7, losses: 0 } },
      { moment: "halftime", standing: "tied", record: { wins: 0, losses: 0 } },
      { moment: "halftime", standing: "trailing", record: { wins: 1, losses: 2 } },
      { moment: "afterThird", standing: "leading", record: { wins: 8, losses: 1 } },
      { moment: "afterThird", standing: "tied", record: { wins: 0, losses: 0 } },
      { moment: "afterThird", standing: "trailing", record: { wins: 0, losses: 1 } },
    ],
    downs: {
      thirdDown: { made: 60, attempts: 135, games: 10 },
      fourthDown: { made: 7, attempts: 12, games: 10 },
      twoPoint: none,
      thirdDownAllowed: { made: 45, attempts: 140, games: 10 },
      fourthDownAllowed: none,
      twoPointAllowed: none,
    },
    closeMargin: 7,
    blowoutMargin: 15,
    ...overrides,
  };
}

function seasonIdentity(year: number, runShare: number | null): SeasonIdentity {
  return {
    seasonId: year - 2025,
    year,
    team: maryland,
    games: runShare === null ? 0 : 10,
    rushPlays: 400,
    passPlays: 300,
    rushYards: 2000,
    passYards: 2400,
    rushTds: 20,
    passTds: 22,
    runShare,
    runYardShare: runShare === null ? null : 45.5,
    yardsPerCarry: 5,
    yardsPerAttempt: 8,
    playsPerGame: 70,
    possessionSeconds: 1805,
    style: runShare === null ? null : "runFirst",
  };
}

const identity: OffensiveIdentity = {
  seasons: [seasonIdentity(2026, null), seasonIdentity(2027, 57.1)],
  runFirstShare: 55,
  passFirstShare: 45,
};

beforeEach(() => {
  vi.clearAllMocks();
  useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null });
  vi.mocked(listDynasties).mockResolvedValue([summary]);
  vi.mocked(listSeasons).mockResolvedValue(seasons);
  vi.mocked(getOffensiveIdentity).mockResolvedValue(identity);
});

describe("situations tab", () => {
  it("shows the splits, quarters, downs, and offensive identity", async () => {
    vi.mocked(getSituations).mockResolvedValue(situations());
    renderApp("/analytics/situations");

    const splits = await screen.findByRole("table", { name: "Situational splits, 2027" });
    const ranked = within(splits).getByRole("row", { name: /Against ranked teams/ });
    expect(ranked).toHaveTextContent("2–2");
    expect(ranked).toHaveTextContent(".500");
    expect(ranked).toHaveTextContent("-3.0");
    expect(within(splits).getByRole("row", { name: /Close games \(7 points or fewer\)/ })).toHaveTextContent("3–1");

    const quarters = screen.getByRole("table", { name: "Points by quarter, 2027" });
    expect(within(quarters).getByRole("row", { name: /Q1/ })).toHaveTextContent("+3.5");
    const standings = screen.getByRole("table", { name: "Record by the score during the game, 2027" });
    expect(within(standings).getByRole("row", { name: /At halftime/ })).toHaveTextContent("7–0—1–2");

    const downs = screen.getByRole("table", { name: "Third and fourth down, 2027" });
    expect(within(downs).getByRole("row", { name: /Third down/ })).toHaveTextContent("60 of 135 (44%)45 of 140 (32%)");

    const seasonsTable = await screen.findByRole("table", { name: "Offensive identity by season" });
    // Seasons without box scores are left out of the table.
    expect(within(seasonsTable).getAllByRole("row")).toHaveLength(2);
    expect(within(seasonsTable).getByRole("row", { name: /2027/ })).toHaveTextContent("Run-first57%");
    expect(screen.getByText(/of plays were runs/)).toHaveTextContent("Run-first in 2027: 57% of plays were runs");

    const nav = screen.getByRole("navigation", { name: "Analytics" });
    expect(within(nav).getByRole("link", { name: "Situations" })).toHaveAttribute("aria-current", "page");
  });

  it("says when no ranks or quarter scores were entered", async () => {
    vi.mocked(getSituations).mockResolvedValue(
      situations({
        ranksRecorded: false,
        splits: [line("all", 1, 0)],
        periods: [1, 2, 3, 4].map((q) => ({ label: `Q${q}`, points: null, pointsAllowed: null, games: 0 })),
      }),
    );
    renderApp("/analytics/situations");
    expect(await screen.findByText(/No ranks entered for 2027/)).toBeInTheDocument();
    expect(screen.getByText(/No quarter scores entered for 2027 yet/)).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Points by quarter, 2027" })).not.toBeInTheDocument();
  });

  it("says when no games were played", async () => {
    vi.mocked(getSituations).mockResolvedValue(situations({ games: 0, splits: [] }));
    renderApp("/analytics/situations");
    expect(await screen.findByText(/No games played yet for Maryland in 2027/)).toBeInTheDocument();
  });
});

describe("situations formats", () => {
  it("formats numbers, conversions, and possession", () => {
    expect(numberText(null)).toBe("—");
    expect(numberText(2.25, 1, true)).toBe("+2.3");
    expect(numberText(-0.01, 1, true)).toBe("0.0");
    expect(conversionText(none)).toBe("—");
    expect(conversionText({ made: 1, attempts: 3, games: 1 })).toBe("1 of 3 (33%)");
    expect(possessionText(1805)).toBe("30:05");
    expect(splitLabel("blowout", { closeMargin: 7, blowoutMargin: 15 })).toBe("Blowouts (15 points or more)");
    expect(splitLabel("clear", { closeMargin: 7, blowoutMargin: 15 })).toBe("Clear results (8 to 14 points)");
  });

  it("charts only seasons with plays", () => {
    expect(identityRows(identity.seasons)).toEqual([{ year: 2027, run: 57.1, pass: 42.9 }]);
  });
});
