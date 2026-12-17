import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";

import { useSessionStore } from "@/stores/sessionStore";

// Tests run with Reduce Motion on, so count-ups show their final values at once. jsdom 31.1 added a matchMedia that
// matches nothing, which would start every count at 0.
const jsdomMatchMedia = window.matchMedia.bind(window);
window.matchMedia = (query: string) => {
  const list = jsdomMatchMedia(query);
  if (query !== "(prefers-reduced-motion: reduce)") return list;
  return {
    matches: true,
    media: query,
    onchange: null,
    addEventListener: list.addEventListener.bind(list),
    removeEventListener: list.removeEventListener.bind(list),
    addListener: list.addListener.bind(list),
    removeListener: list.removeListener.bind(list),
    dispatchEvent: list.dispatchEvent.bind(list),
  };
};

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
