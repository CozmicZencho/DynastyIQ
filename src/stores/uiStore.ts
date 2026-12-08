import { create } from "zustand";
import { persist } from "zustand/middleware";

interface UiState {
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  /** Show rank columns in the schedule editor. Ranks are optional. */
  showScheduleRanks: boolean;
  setShowScheduleRanks: (show: boolean) => void;
}

/** Interface preferences that persist between launches. */
export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      showScheduleRanks: false,
      setShowScheduleRanks: (show) => set({ showScheduleRanks: show }),
    }),
    { name: "dynastyiq-ui" },
  ),
);
