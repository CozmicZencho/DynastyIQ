/** Matches `src-tauri/src/models/scouting.rs` and `models/recognized_scouting.rs`. */
import type { Team } from "./dynasty";
import type { RecognizedScreen } from "./recognition";
import type { ClassYear } from "./roster";

/** One player on another team's roster: a name on that team's list, never a player of your dynasty. */
export interface ScoutedPlayer {
  /** As the screen shows it, like "G.Godleveske". */
  name: string;
  classYear: ClassYear | null;
  redshirted: boolean;
  redshirting: boolean;
  position: string | null;
  overall: number | null;
}

/** A team's overall, offense and defense ratings (1-99). */
export interface TeamRatings {
  overall: number | null;
  offense: number | null;
  defense: number | null;
}

export interface ScoutedRoster {
  seasonId: number;
  team: Team;
  ratings: TeamRatings;
  /** Best overall first. */
  players: ScoutedPlayer[];
}

export interface ScoutedRosterSummary {
  team: Team;
  ratings: TeamRatings;
  players: number;
}

export interface ScoutedRosterInput {
  ratings: TeamRatings;
  players: ScoutedPlayer[];
}

/** Roster screenshots of other teams, grouped by team. Nothing is saved until a team's roster is saved. */
export interface RecognizedScouting {
  screens: RecognizedScreen[];
  rosters: RecognizedTeamRoster[];
}

export interface RecognizedTeamRoster {
  /** The team as the screen shows it ("MARYLAND"); null when cropped out. */
  shownName: string | null;
  /** The dynasty's team with that name; null when it must be chosen. */
  team: Team | null;
  ratings: TeamRatings;
  ratingsConfidence: Record<string, number>;
  players: RecognizedScoutedRow[];
  issues: string[];
}

export interface RecognizedScoutedRow {
  player: ScoutedPlayer;
  /** Keyed like `player` (`classYear` covers the class and "(RS)"), plus `name`. */
  confidence: Record<string, number>;
  issues: { field: string | null; message: string }[];
}
