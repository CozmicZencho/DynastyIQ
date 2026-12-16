import type { ReactNode } from "react";

/**
 * Keeps a page that is mostly text or forms (Settings, Dynasties) at a comfortable reading width
 * on wide screens, centred in the space that `AppLayout` gives every page.
 */
export function ReadingWidth({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-5xl">{children}</div>;
}
