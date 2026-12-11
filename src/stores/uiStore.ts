import { create } from "zustand";
import { persist } from "zustand/middleware";

interface UiState {
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  /** Show rank columns in the schedule editor. Ranks are optional. */
  showScheduleRanks: boolean;
  setShowScheduleRanks: (show: boolean) => void;
  /** Ask GitHub for a newer version each time DynastyIQ starts. */
  checkUpdatesOnLaunch: boolean;
  setCheckUpdatesOnLaunch: (check: boolean) => void;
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
    }),
    { name: "dynastyiq-ui" },
  ),
);
