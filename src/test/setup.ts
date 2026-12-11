import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";

import { useSessionStore } from "@/stores/sessionStore";

// Pages behind the home page render directly; home page tests sign out first.
beforeEach(() => {
  useSessionStore.setState({ mode: "local" });
});

// Unmount rendered components between tests (automatic only with Vitest globals).
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});
