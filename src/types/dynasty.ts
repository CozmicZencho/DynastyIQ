/** Matches the records in `src-tauri/src/models/dynasty.rs`. */

export type CoachRole = "head_coach" | "offensive_coordinator" | "defensive_coordinator";

export interface Dynasty {
  id: number;
  name: string;
  gameTitle: string;
  startYear: number;
  createdAt: string;
  updatedAt: string;
}

export interface Coach {
  id: number;
  dynastyId: number;
  firstName: string;
  lastName: string;
  archetype: string | null;
  notes: string | null;
}

export interface Team {
  id: number;
  dynastyId: number;
  schoolName: string;
  nickname: string | null;
  abbreviation: string | null;
  conference: string | null;
  /** The generic opponent that stands for every FCS school. */
  fcs: boolean;
  /** For a custom team (the game's Team Builder), the school whose place it took. */
  replacedSchool: string | null;
}

export interface CurrentJob {
  team: Team;
  role: CoachRole;
  sinceYear: number;
}

export interface DynastySummary {
  dynasty: Dynasty;
  coach: Coach | null;
  currentJob: CurrentJob | null;
  seasonCount: number;
  latestSeasonYear: number | null;
  /** The coach's career record in games they coached. */
  record: { wins: number; losses: number };
}

/** One of the 138 FBS teams a dynasty starts with. */
export interface FbsTeam {
  schoolName: string;
  nickname: string;
  abbreviation: string;
  conference: string;
}

export interface DynastyInput {
  name: string;
  gameTitle: string | null;
  startYear: number;
}

export interface StartDynastyInput extends DynastyInput {
  coach: { firstName: string; lastName: string; archetype: string | null; notes: string | null };
  /** One of the FBS teams; with `customTeam`, the school it replaces. */
  schoolName: string;
  role: CoachRole;
  customTeam?: CustomTeamInput | null;
}

/** Matches `CustomTeamInput` in `src-tauri/src/models/dynasty.rs`; its errors name `customSchoolName` and so on. */
export interface CustomTeamInput {
  schoolName: string;
  nickname: string | null;
  abbreviation: string | null;
}

/** Matches `TeamInput` in `src-tauri/src/models/dynasty.rs`. */
export interface TeamInput {
  schoolName: string;
  nickname: string | null;
  abbreviation: string | null;
  /** One of the FBS conferences; null for the FCS opponent. */
  conference: string | null;
}

/** Another name the game shows for a team, such as "TERPS". */
export interface TeamAlias {
  id: number;
  teamId: number;
  alias: string;
}

/** A team's conference in one season. Matches `TeamConference` in Rust. */
export interface TeamConference {
  teamId: number;
  /** Null when the school was in no FBS conference that season. */
  conference: string | null;
  /** The team changed conference going into this season. */
  moved: boolean;
  /** The conference it was in the season before, when it moved. */
  previous: string | null;
}

/** Moves a team to a conference from a season on. Matches `ConferenceMoveInput` in Rust. */
export interface ConferenceMoveInput {
  fromYear: number;
  conference: string | null;
}
