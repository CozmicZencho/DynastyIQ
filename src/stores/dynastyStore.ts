import { create } from "zustand";
import { persist } from "zustand/middleware";

import { deleteDynasty, listDynasties, selectDynasty, startDynasty, updateDynasty } from "@/services/dynasties";
import { logger } from "@/services/logger";
import type { DynastyInput, DynastySummary, StartDynastyInput } from "@/types/dynasty";

type Status = "idle" | "loading" | "ready" | "error";

interface DynastyState {
  /** The dynasty in use. Remembered between launches. */
  activeId: number | null;
  /** Most recently used first. */
  dynasties: DynastySummary[];
  status: Status;
  error: string | null;
  load: () => Promise<void>;
  start: (input: StartDynastyInput) => Promise<DynastySummary>;
  select: (id: number) => Promise<void>;
  update: (id: number, input: DynastyInput) => Promise<void>;
  remove: (id: number) => Promise<void>;
}

/** Keeps the active dynasty pointing at one that exists. */
function pickActive(activeId: number | null, dynasties: DynastySummary[]): number | null {
  if (activeId !== null && dynasties.some((d) => d.dynasty.id === activeId)) return activeId;
  return dynasties[0]?.dynasty.id ?? null;
}

export const useDynastyStore = create<DynastyState>()(
  persist(
    (set, get) => {
      async function refresh() {
        const dynasties = await listDynasties();
        set({ dynasties, status: "ready", error: null, activeId: pickActive(get().activeId, dynasties) });
      }

      return {
        activeId: null,
        dynasties: [],
        status: "idle",
        error: null,

        load: async () => {
          set({ status: "loading" });
          try {
            await refresh();
          } catch (error) {
            const message = (error as Error).message;
            logger.warn(`Could not load dynasties: ${message}`);
            set({ status: "error", error: message });
          }
        },

        start: async (input) => {
          const summary = await startDynasty(input);
          set({ activeId: summary.dynasty.id });
          await refresh();
          return summary;
        },

        select: async (id) => {
          set({ activeId: id });
          await selectDynasty(id);
          await refresh();
        },

        update: async (id, input) => {
          await updateDynasty(id, input);
          await refresh();
        },

        remove: async (id) => {
          await deleteDynasty(id);
          await refresh();
        },
      };
    },
    { name: "dynastyiq-dynasty", partialize: (state) => ({ activeId: state.activeId }) },
  ),
);

/** The dynasty in use, or null when there is none (or the list has not loaded). */
export function useActiveDynasty(): DynastySummary | null {
  return useDynastyStore((state) => state.dynasties.find((d) => d.dynasty.id === state.activeId) ?? null);
}
