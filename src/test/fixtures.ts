/** Sample records shared by page tests. */
import type { DynastySummary, Team } from "@/types/dynasty";
import type { CalendarWeek, Season } from "@/types/schedule";

export function team(id: number, schoolName: string, conference: string | null, fcs = false): Team {
  return { id, dynastyId: 1, schoolName, nickname: null, abbreviation: null, conference, fcs, replacedSchool: null };
}

export const maryland = team(1, "Maryland", "Big Ten");
export const oregon = team(2, "Oregon", "Big Ten");
export const byu = team(3, "BYU", "Big 12");
export const fcs = team(4, "FCS", null, true);

export const coach = { id: 7, dynastyId: 1, firstName: "Cam", lastName: "Cosmic", archetype: null, notes: null };

/** A dynasty where the coach is Maryland's head coach. */
export const summary: DynastySummary = {
  dynasty: { id: 1, name: "Terps", gameTitle: "College Football 26", startYear: 2026, createdAt: "", updatedAt: "" },
  coach,
  currentJob: { team: maryland, role: "head_coach", sinceYear: 2026 },
  seasonCount: 2,
  latestSeasonYear: 2027,
  record: { wins: 10, losses: 3 },
};

export const seasons: Season[] = [
  { id: 1, dynastyId: 1, year: 2026, dynastyYear: 1, hasWeek15: true },
  { id: 2, dynastyId: 1, year: 2027, dynastyYear: 2, hasWeek15: true },
];

export const calendar: CalendarWeek[] = [
  ...Array.from({ length: 16 }, (_, week) => ({ week, label: `Week ${week}`, kind: "regular_season" as const })),
  { week: 16, label: "Conference Championship", kind: "conference_championship" },
  ...[1, 2, 3, 4].map((n) => ({ week: 16 + n, label: `Bowl Week ${n}`, kind: "bowl" as const })),
];
