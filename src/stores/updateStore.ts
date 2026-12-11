import { create } from "zustand";

import { logger } from "@/services/logger";
import { checkForUpdate, installUpdate } from "@/services/updates";
import type { AvailableUpdate, DownloadProgress } from "@/types/updates";

export type UpdateStatus = "idle" | "checking" | "upToDate" | "available" | "installing" | "error";

interface UpdateState {
  status: UpdateStatus;
  update: AvailableUpdate | null;
  progress: DownloadProgress | null;
  /** The last check or install problem, in plain English. */
  error: string | null;
  /** The user chose "Later" on the banner. Settings still offers the update. */
  dismissed: boolean;
  /**
   * Looks for a newer version. A quiet check (on launch) only logs problems,
   * so being offline never shows an error.
   */
  check: (options?: { quiet?: boolean }) => Promise<void>;
  /** Downloads and installs the update that was found. */
  install: () => Promise<void>;
  dismiss: () => void;
}

/** The app's update state, shared by the update banner and the Settings page. */
export const useUpdateStore = create<UpdateState>()((set, get) => ({
  status: "idle",
  update: null,
  progress: null,
  error: null,
  dismissed: false,

  check: async ({ quiet = false } = {}) => {
    const { status } = get();
    if (status === "checking" || status === "installing") return;
    set({ status: "checking", error: null });
    try {
      const update = await checkForUpdate();
      set({ status: update ? "available" : "upToDate", update, dismissed: false });
    } catch (error) {
      const message = (error as Error).message;
      logger.warn(`Update check failed: ${message}`);
      set(quiet ? { status: "idle" } : { status: "error", error: message });
    }
  },

  install: async () => {
    if (get().status !== "available") return;
    set({ status: "installing", progress: null, error: null });
    try {
      await installUpdate((progress) => set({ progress }));
    } catch (error) {
      // The backend keeps the update, so the user can try again.
      set({ status: "available", progress: null, error: (error as Error).message });
    }
  },

  dismiss: () => set({ dismissed: true }),
}));

/** "45%" or "12 MB", for the download message. */
export function describeProgress(progress: DownloadProgress | null): string {
  if (!progress) return "";
  if (progress.total) return `${Math.floor((progress.downloaded / progress.total) * 100)}%`;
  return `${Math.round(progress.downloaded / (1024 * 1024))} MB`;
}
