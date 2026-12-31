import type { ReactNode } from "react";

/**
 * A Recharts tooltip label with a line under it saying what a click does (`CLICK_HINT` in `lib/chartLinks.ts`).
 * Pass it as `labelFormatter={(label) => hintLabel(label, CLICK_HINT.season)}`.
 */
export function hintLabel(label: ReactNode, hint: string): ReactNode {
  return (
    <>
      <span className="font-medium">{label}</span>
      <span className="block text-xs font-normal text-muted-foreground">{hint}</span>
    </>
  );
}

/** The tooltip index of a chart click (Recharts gives it as a number or a string), or null off the data. */
export function clickedIndex(state: { activeIndex?: unknown } | null | undefined): number | null {
  const index = Number(state?.activeIndex);
  return state?.activeIndex == null || !Number.isInteger(index) || index < 0 ? null : index;
}

/** Scrolls the page (which scrolls inside `AppLayout`'s `<main>`) back to its top, after a chart picks a season. */
export function scrollToTop() {
  document.querySelector("main")?.scrollTo?.({ top: 0, behavior: "smooth" });
}
