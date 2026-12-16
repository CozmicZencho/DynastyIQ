import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * A chart and the table of its values: stacked on narrow windows, side by side once the window
 * is wide (1280px and up). Give it two children, the chart first. `className` can change the
 * column split, as the Rankings page does for its narrow table.
 */
export function ChartBesideTable({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid gap-6 xl:grid-cols-2 xl:items-center", className)}>{children}</div>;
}
