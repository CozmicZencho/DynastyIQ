import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

/** How the user signed in. Only local use exists for now; online accounts are planned for v1.x. */
export type SessionMode = "local";

interface SessionState {
  mode: SessionMode | null;
  signIn: (mode: SessionMode) => void;
  signOut: () => void;
}

/**
 * The sign-in for this launch. Kept in session storage, so it survives a page
 * reload but the home page shows again each time the app starts.
 */
export const useSessionStore = create<SessionState>()(
  persist(
    (set) => ({
      mode: null,
      signIn: (mode) => set({ mode }),
      signOut: () => set({ mode: null }),
    }),
    { name: "dynastyiq-session", storage: createJSONStorage(() => sessionStorage) },
  ),
);
