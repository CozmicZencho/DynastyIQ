import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { CardSort } from "@/lib/heroCards";
import type { TeamColors } from "@/lib/teamColors";

interface UiState {
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  /** Show rank columns in the schedule editor. Ranks are optional. */
  showScheduleRanks: boolean;
  setShowScheduleRanks: (show: boolean) => void;
  /** Ask GitHub for a newer version each time DynastyIQ starts. */
  checkUpdatesOnLaunch: boolean;
  setCheckUpdatesOnLaunch: (check: boolean) => void;
  /** Theme the app in the coach's current school's colors. */
  useTeamColors: boolean;
  setUseTeamColors: (use: boolean) => void;
  /** Colors the user picked in Settings, by school name. They replace the school's own colors. */
  teamColorOverrides: Record<string, TeamColors>;
  setTeamColorOverride: (schoolName: string, colors: TeamColors) => void;
  clearTeamColorOverride: (schoolName: string) => void;
  /** The Roster page's view: player hero cards or the editable table. */
  rosterView: "cards" | "table";
  setRosterView: (view: "cards" | "table") => void;
  /** How the Roster page's cards are ordered. */
  rosterCardSort: CardSort;
  setRosterCardSort: (sort: CardSort) => void;
}

/** Interface preferences that persist between launches. */
export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      showScheduleRanks: false,
      setShowScheduleRanks: (show) => set({ showScheduleRanks: show }),
      checkUpdatesOnLaunch: true,
      setCheckUpdatesOnLaunch: (check) => set({ checkUpdatesOnLaunch: check }),
      useTeamColors: true,
      setUseTeamColors: (use) => set({ useTeamColors: use }),
      teamColorOverrides: {},
      setTeamColorOverride: (schoolName, colors) =>
        set((state) => ({ teamColorOverrides: { ...state.teamColorOverrides, [schoolName]: colors } })),
      clearTeamColorOverride: (schoolName) =>
        set((state) => {
          const { [schoolName]: _removed, ...rest } = state.teamColorOverrides;
          return { teamColorOverrides: rest };
        }),
      rosterView: "cards",
      setRosterView: (view) => set({ rosterView: view }),
      rosterCardSort: "overall",
      setRosterCardSort: (sort) => set({ rosterCardSort: sort }),
    }),
    { name: "dynastyiq-ui" },
  ),
);
