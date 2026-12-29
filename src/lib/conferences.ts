import type { Team, TeamConference } from "@/types/dynasty";

/** The FBS conferences, in the order of `CONFERENCES` in `src-tauri/src/models/fbs.rs` (keep in step). */
export const CONFERENCES = [
  "ACC",
  "American",
  "Big 12",
  "Big Ten",
  "Conference USA",
  "MAC",
  "Mountain West",
  "Pac-12",
  "SEC",
  "Sun Belt",
  "Independent",
];

/** The Teams page's group for schools in no FBS conference that season. */
export const NO_CONFERENCE = "No conference";
export const FCS_GROUP = "FCS";

/** The seasons a conference change can start in: the dynasty's first through the next one to play. */
export function changeYears(startYear: number, latestSeasonYear: number | null): number[] {
  const last = (latestSeasonYear ?? startYear) + 1;
  return Array.from({ length: last - startYear + 1 }, (_, i) => startYear + i);
}

export interface ConferenceGroup {
  name: string;
  /** Whether schools can be moved or added into it. */
  open: boolean;
  teams: { team: Team; conference: TeamConference | undefined }[];
}

/**
 * Teams grouped by their conference in a season: every FBS conference (even an empty one), then schools in
 * no conference (only when there are some), then the FCS opponent. Teams keep their order (by school name).
 */
export function groupByConference(teams: Team[], conferences: TeamConference[]): ConferenceGroup[] {
  const byTeam = new Map(conferences.map((c) => [c.teamId, c]));
  const groups = new Map<string, ConferenceGroup>(CONFERENCES.map((name) => [name, { name, open: true, teams: [] }]));
  const extra = (name: string) => {
    if (!groups.has(name)) groups.set(name, { name, open: false, teams: [] });
    return groups.get(name)!;
  };
  for (const team of teams) {
    const conference = byTeam.get(team.id);
    const name = team.fcs ? FCS_GROUP : ((conference ? conference.conference : team.conference) ?? NO_CONFERENCE);
    (groups.get(name) ?? extra(name)).teams.push({ team, conference });
  }
  const order = [...CONFERENCES, NO_CONFERENCE, FCS_GROUP];
  return [...groups.values()]
    .filter((g) => g.open || g.teams.length > 0)
    .sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
}
