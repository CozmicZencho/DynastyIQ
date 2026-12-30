import type { ConferenceMoveInput, CustomTeamInput, Team, TeamAlias, TeamConference, TeamInput } from "@/types/dynasty";

import { invoke } from "./tauri";

/** Changes a team's names or conference. */
export function updateTeam(teamId: number, input: TeamInput): Promise<Team> {
  return invoke<Team>("update_team", { teamId, input });
}

/**
 * Puts a custom team (the game's Team Builder) in the place of a school that has nothing recorded. The school's
 * other names are dropped. Errors name `customSchoolName`, `customNickname`, and `customAbbreviation`.
 */
export function replaceWithCustomTeam(teamId: number, input: CustomTeamInput): Promise<Team> {
  return invoke<Team>("replace_with_custom_team", { teamId, input });
}

/** Brings back the school a custom team replaced, while the custom team has nothing recorded. */
export function restoreReplacedSchool(teamId: number): Promise<Team> {
  return invoke<Team>("restore_replaced_school", { teamId });
}

/** Adds a school to a dynasty, in its conference from `fromYear` on (no FBS conference before). */
export function addTeam(dynastyId: number, input: TeamInput, fromYear: number | null): Promise<Team> {
  return invoke<Team>("add_team", { dynastyId, input, fromYear });
}

/** Every team's conference in a season, and which teams moved going into it. */
export function listTeamConferences(dynastyId: number, year: number): Promise<TeamConference[]> {
  return invoke<TeamConference[]>("list_team_conferences", { dynastyId, year });
}

/** Moves a team to a conference from a season on; earlier seasons keep theirs. Returns that season's conferences. */
export function moveTeamConference(teamId: number, input: ConferenceMoveInput): Promise<TeamConference[]> {
  return invoke<TeamConference[]>("move_team_conference", { teamId, input });
}

/** Every other name recorded in a dynasty. */
export function listTeamAliases(dynastyId: number): Promise<TeamAlias[]> {
  return invoke<TeamAlias[]>("list_team_aliases", { dynastyId });
}

export function addTeamAlias(teamId: number, alias: string): Promise<TeamAlias> {
  return invoke<TeamAlias>("add_team_alias", { teamId, alias });
}

export function removeTeamAlias(aliasId: number): Promise<void> {
  return invoke<void>("remove_team_alias", { aliasId });
}
