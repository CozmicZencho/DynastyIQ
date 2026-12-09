import { useMemo, type ComponentProps } from "react";

import { NativeSelect } from "@/components/ui/input";
import type { Team } from "@/types/dynasty";

/** Teams grouped by conference. */
export function useTeamsByConference(teams: Team[]): [string, Team[]][] {
  return useMemo(() => {
    const map = new Map<string, Team[]>();
    for (const team of teams) {
      const key = team.conference ?? "Other";
      map.set(key, [...(map.get(key) ?? []), team]);
    }
    return [...map].sort(([a], [b]) => a.localeCompare(b));
  }, [teams]);
}

/**
 * A select of FBS teams grouped by conference; the value is the team id as a
 * string, or "" for none. Pass pre-grouped teams when rendering many at once.
 */
export function TeamSelect({
  groups,
  emptyLabel = "—",
  ...props
}: { groups: [string, Team[]][]; emptyLabel?: string } & ComponentProps<"select">) {
  return (
    <NativeSelect {...props}>
      <option value="">{emptyLabel}</option>
      {groups.map(([conference, list]) => (
        <optgroup key={conference} label={conference}>
          {list.map((team) => (
            <option key={team.id} value={team.id}>
              {team.schoolName}
            </option>
          ))}
        </optgroup>
      ))}
    </NativeSelect>
  );
}
