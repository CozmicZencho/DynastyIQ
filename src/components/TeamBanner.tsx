import type { CSSProperties } from "react";

import { useSchoolColors } from "@/hooks/useTeamTheme";
import { bannerColors, type BannerColors } from "@/lib/teamTheme";
import { useUiStore } from "@/stores/uiStore";

/** The banner's colors without school colors: the brand gold on near-black. */
const BRAND = bannerColors({ primary: "#17181b", secondary: "#fcc631" }) as BannerColors;

/** Thin diagonal lines over a banner. */
export const BANNER_TEXTURE: CSSProperties = {
  backgroundImage: "repeating-linear-gradient(115deg, rgb(255 255 255 / 0.06) 0 2px, transparent 2px 14px)",
};

/**
 * A school's banner colors: from its colors (or the user's override), or the brand gold on near-black when none are
 * known or school colors are turned off in Settings.
 */
export function useBannerColors(schoolName: string | null): BannerColors {
  const enabled = useUiStore((state) => state.useTeamColors);
  const { colors } = useSchoolColors(schoolName);
  return (enabled && colors && bannerColors(colors)) || BRAND;
}

export interface BannerStat {
  label: string;
  value: string;
}

interface TeamBannerProps {
  /** The page's name, the page heading. */
  title: string;
  /** Shown after the title on the small top line, e.g. "2027 season · Big Ten". */
  context?: string;
  /** The school, shown large and in its colors. */
  schoolName: string;
  rank?: number | null;
  /** The line under the school's name. */
  subtitle?: string;
  stats: BannerStat[];
  /** A stat shown last, in the stripe color. */
  highlight?: BannerStat | null;
}

/**
 * A broadcast-style page header in the school's colors: the page title on a small top line, the school's name in
 * large type with its rank, and a row of stats. Without school colors (none known, or turned off in Settings) it
 * uses the brand gold on near-black.
 */
export function TeamBanner({ title, context, schoolName, rank, subtitle, stats, highlight }: TeamBannerProps) {
  const banner = useBannerColors(schoolName);

  return (
    <header
      className="relative mb-8 flex flex-wrap items-center justify-between gap-6 overflow-hidden rounded-xl px-7 pt-6 pb-8 text-white"
      style={{ backgroundColor: banner.background }}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0" style={BANNER_TEXTURE} />
      <div
        aria-hidden
        className="pointer-events-none absolute -top-8 -right-4 font-brand text-[10rem] leading-none font-black whitespace-nowrap text-white/[0.07] uppercase italic"
      >
        {schoolName}
      </div>
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-2" style={{ backgroundColor: banner.stripe }} />

      <div className="relative flex min-w-0 flex-col gap-2.5">
        <div
          className="flex flex-wrap items-baseline gap-x-2 text-xs font-bold tracking-[0.18em] uppercase"
          style={{ color: banner.eyebrow }}
        >
          <h1>{title}</h1>
          {context && <span>· {context}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {rank != null && (
            <span
              aria-label={`Ranked No. ${rank}`}
              className="flex size-16 shrink-0 flex-col items-center justify-center rounded-full shadow-[0_0_0_4px_rgb(0_0_0/0.25)]"
              style={{ backgroundColor: banner.stripe, color: banner.stripeText }}
            >
              <span aria-hidden className="text-[10px] leading-none font-bold tracking-wider">
                NO.
              </span>
              <span aria-hidden className="font-brand text-2xl leading-none font-bold">
                {rank}
              </span>
            </span>
          )}
          <p className="min-w-0 font-brand text-4xl leading-none font-black tracking-tight break-words uppercase italic [text-shadow:0_3px_0_rgb(0_0_0/0.25)] sm:text-6xl">
            {schoolName}
          </p>
        </div>
        {subtitle && <p className="text-sm text-white/90">{subtitle}</p>}
      </div>

      {(stats.length > 0 || highlight) && (
        <dl className="relative flex overflow-hidden rounded-lg bg-black/50 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.14)]">
          {stats.map((stat) => (
            <div key={stat.label} className="flex flex-col gap-1 border-white/15 px-5 py-3 not-first:border-l">
              <dt className="text-[11px] font-bold tracking-widest text-white/75 uppercase">{stat.label}</dt>
              <dd className="font-brand text-3xl leading-none font-bold tabular-nums">{stat.value}</dd>
            </div>
          ))}
          {highlight && (
            <div
              className="flex flex-col gap-1 px-5 py-3"
              style={{ backgroundColor: banner.stripe, color: banner.stripeText }}
            >
              <dt className="text-[11px] font-bold tracking-widest uppercase">{highlight.label}</dt>
              <dd className="font-brand text-xl leading-tight font-bold">{highlight.value}</dd>
            </div>
          )}
        </dl>
      )}
    </header>
  );
}
