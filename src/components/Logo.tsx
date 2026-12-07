import type { SVGProps } from "react";

import { cn } from "@/lib/utils";

/**
 * The DynastyIQ crown. Drawn in `currentColor`, so set its color with a
 * text color class. Source artwork: docs/brand/.
 */
export function LogoMark({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="240 210 774 580"
      fill="currentColor"
      aria-hidden="true"
      className={cn("text-brand", className)}
      {...props}
    >
      <path
        d="M300 395 L415 748 L838 748 L948 395 L770 492 L626 312 L485 492 Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="40"
      />
      <circle cx="297" cy="361" r="40" />
      <circle cx="626" cy="266" r="44" />
      <circle cx="955" cy="361" r="40" />
      <rect x="477" y="618" width="83" height="78" />
      <rect x="583" y="573" width="83" height="123" />
      <rect x="689" y="533" width="84" height="163" />
    </svg>
  );
}

/** The DynastyIQ name in the logo's typeface. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-brand font-bold tracking-tight text-brand", className)}>
      DynastyIQ
    </span>
  );
}
