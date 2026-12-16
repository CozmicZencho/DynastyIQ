import type { AllAmericanTeam } from "@/types/awards";

/** List scopes: National, then the conferences of `CONFERENCES` in `src-tauri/src/models/fbs.rs` (keep in step). */
export const SCOPES = [
  "National",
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

/** In the order the game's right-hand label switches through them. Matches `AllAmericanTeam::label` in Rust. */
export const TEAM_LABELS: Record<AllAmericanTeam, string> = {
  first: "1st Team",
  second: "2nd Team",
  freshman: "Freshman",
  preseason_first: "Preseason 1st Team",
  preseason_second: "Preseason 2nd Team",
};

export const ALL_AMERICAN_TEAMS = Object.keys(TEAM_LABELS) as AllAmericanTeam[];

/** "National 1st Team", "ACC Freshman". */
export function listLabel(scope: string, team: AllAmericanTeam): string {
  return `${scope} ${TEAM_LABELS[team]}`;
}
