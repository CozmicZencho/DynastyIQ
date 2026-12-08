import type { Team, TeamAlias, TeamInput } from "@/types/dynasty";

import { invoke } from "./tauri";

/** Changes a team's names or conference. */
export function updateTeam(teamId: number, input: TeamInput): Promise<Team> {
  return invoke<Team>("update_team", { teamId, input });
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
