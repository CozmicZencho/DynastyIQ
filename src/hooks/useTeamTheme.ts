import { useEffect } from "react";

import { schoolColors, type TeamColors } from "@/lib/teamColors";
import { TEAM_THEME_PROPERTIES, teamTheme } from "@/lib/teamTheme";
import { useActiveDynasty } from "@/stores/dynastyStore";
import { useUiStore } from "@/stores/uiStore";

/** The colors the app uses for a school: the user's override from Settings, or the school's own. */
export function useSchoolColors(schoolName: string | null): { colors: TeamColors | null; overridden: boolean } {
  const override = useUiStore((state) => (schoolName ? state.teamColorOverrides[schoolName] : undefined));
  if (!schoolName) return { colors: null, overridden: false };
  if (override) return { colors: override, overridden: true };
  return { colors: schoolColors(schoolName), overridden: false };
}

/**
 * Themes the app in the coach's current school's colors, while the active dynasty has a coach with a job and the
 * setting is on. Without colors for the school, the app keeps its gold.
 */
export function useTeamTheme() {
  const schoolName = useActiveDynasty()?.currentJob?.team.schoolName ?? null;
  const enabled = useUiStore((state) => state.useTeamColors);
  const { colors } = useSchoolColors(schoolName);
  const primary = enabled ? colors?.primary : undefined;
  const secondary = enabled ? colors?.secondary : undefined;

  useEffect(() => {
    if (!primary || !secondary) return;
    const theme = teamTheme({ primary, secondary });
    if (!theme) return;
    const style = document.documentElement.style;
    for (const property of TEAM_THEME_PROPERTIES) style.setProperty(property, theme[property]);
    return () => {
      for (const property of TEAM_THEME_PROPERTIES) style.removeProperty(property);
    };
  }, [primary, secondary]);
}
