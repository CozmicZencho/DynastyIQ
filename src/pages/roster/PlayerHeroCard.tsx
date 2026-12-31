import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Award, Circle, Gem, Star, Trophy, Zap } from "lucide-react";

import { BANNER_TEXTURE } from "@/components/TeamBanner";
import type { HeroStat, HeroStatLine } from "@/lib/heroCards";
import type { BannerColors } from "@/lib/teamTheme";
import type { DevTrait, RosterEntry } from "@/types/roster";

import { classLabel } from "./RosterPage";
import { DEV_LABELS } from "./RosterImport";

/** How long the OVR ring and the stat line take to count up. */
const COUNT_UP_MS = 1100;

/**
 * Dev trait badges, the same four tiers on every school's card. They are fixed, not theme tokens, so a trait reads
 * the same whatever the school colors are; each pair meets 4.5:1.
 */
const DEV_STYLES: Record<DevTrait, { icon: typeof Star; style: CSSProperties }> = {
  elite: { icon: Gem, style: { backgroundColor: "#e9d5ff", color: "#3b0764" } },
  star: { icon: Star, style: { backgroundColor: "#fcc631", color: "#1a1400" } },
  impact: { icon: Zap, style: { backgroundColor: "#bfdbfe", color: "#0b2a4a" } },
  normal: { icon: Circle, style: { backgroundColor: "#3f4249", color: "#ececee" } },
};

/** The NIL figure: light blue on a dark chip, so it reads on any school's colors (about 9:1). */
const NIL_STYLE: CSSProperties = { backgroundColor: "rgb(9 10 11 / 0.6)", color: "#7dd3fc" };

const RING_RADIUS = 43;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function prefersReducedMotion(): boolean {
  // Tests run with Reduce Motion on (src/test/setup.ts), so they see the finished card.
  return typeof window.matchMedia !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 0 to 1 over `COUNT_UP_MS`, eased out, starting on mount; 1 at once when motion is reduced. */
function useCountUp(): number {
  const [progress, setProgress] = useState(() => (prefersReducedMotion() ? 1 : 0));
  useEffect(() => {
    if (progress === 1) return;
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / COUNT_UP_MS);
      setProgress(1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // Runs once: the card counts up when it appears.
  }, []);
  return progress;
}

function formatStat(stat: HeroStat, progress: number): string {
  const value = stat.value * progress;
  return stat.decimals > 0
    ? value.toFixed(stat.decimals)
    : Math.round(value).toLocaleString("en-US");
}

export interface PlayerHeroCardProps {
  entry: RosterEntry;
  colors: BannerColors;
  statLine: HeroStatLine | null;
  /** Individual awards won this season, Heisman first ("Heisman Trophy"). */
  trophies?: string[];
  /** All-American teams made ("National 1st Team All-American"). */
  awards: string[];
  /** "+4 since 2026"; null when last season's overall isn't known. */
  change: string | null;
  /** The player a chart click linked to (`?player=`): ringed and scrolled to. */
  picked?: boolean;
}

/**
 * A player's card: the overall in a ring, the dev trait and NIL, the name over a big faded jersey number in the school's
 * colors, the season stat line, and the individual awards won and All-American teams made. The ring and numbers count up on first show.
 */
export function PlayerHeroCard({
  entry,
  colors,
  statLine,
  trophies = [],
  awards,
  change,
  picked = false,
}: PlayerHeroCardProps) {
  const progress = useCountUp();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (picked) ref.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [picked]);
  const name = entry.firstName ? `${entry.firstName} ${entry.lastName}` : entry.lastName;
  const dev = entry.devTrait ? DEV_STYLES[entry.devTrait] : null;
  const DevIcon = dev?.icon;
  const overall = entry.overall;

  return (
    <article
      ref={ref}
      aria-label={name}
      aria-current={picked ? "true" : undefined}
      className={`flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm transition duration-200 hover:-translate-y-1 hover:shadow-xl motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${
        picked ? "ring-4 ring-ring ring-offset-2 ring-offset-background" : ""
      }`}
    >
      <div className="relative h-56 overflow-hidden px-5 pt-5 text-white" style={{ backgroundColor: colors.background }}>
        <div aria-hidden className="pointer-events-none absolute inset-0" style={BANNER_TEXTURE} />
        {entry.jerseyNumber != null && (
          <div
            aria-hidden
            className="pointer-events-none absolute -right-3 -bottom-12 font-brand text-[13rem] leading-none font-black text-white/10 italic"
          >
            {entry.jerseyNumber}
          </div>
        )}
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-1.5" style={{ backgroundColor: colors.stripe }} />

        <div className="relative flex items-start justify-between gap-3">
          {overall != null ? (
            <svg width="92" height="92" viewBox="0 0 104 104" role="img" aria-label={`Overall ${overall}`}>
              <circle cx="52" cy="52" r={RING_RADIUS} fill="rgb(9 10 11 / 0.55)" stroke="rgb(255 255 255 / 0.18)" strokeWidth="8" />
              <circle
                cx="52"
                cy="52"
                r={RING_RADIUS}
                fill="none"
                stroke={colors.stripe}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={RING_LENGTH}
                strokeDashoffset={RING_LENGTH * (1 - (Math.min(overall, 99) / 99) * progress)}
                transform="rotate(-90 52 52)"
              />
              <text x="52" y="59" textAnchor="middle" fill="#fff" className="font-brand" fontWeight="700" fontSize="34">
                {Math.round(overall * progress)}
              </text>
              <text x="52" y="77" textAnchor="middle" fill="rgb(255 255 255 / 0.8)" fontWeight="700" fontSize="10" letterSpacing="1.5">
                OVR
              </text>
            </svg>
          ) : (
            <span className="rounded-full bg-black/40 px-3 py-1.5 text-xs font-bold tracking-wider">OVR —</span>
          )}
          <div className="flex flex-col items-end gap-2">
            {dev && DevIcon && entry.devTrait && (
              <span
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold"
                style={dev.style}
              >
                <DevIcon aria-hidden className="size-3.5" />
                {DEV_LABELS[entry.devTrait]}
                <span className="sr-only"> dev trait</span>
              </span>
            )}
            {entry.nil != null && (
              <span
                className="inline-flex items-baseline gap-1.5 rounded-full px-3 py-1 font-brand tabular-nums"
                style={NIL_STYLE}
              >
                <span className="text-[10px] font-bold tracking-wider text-white/75">NIL</span>
                <span aria-hidden className="text-lg leading-none font-bold">
                  {Math.round(entry.nil * progress).toLocaleString("en-US")}
                </span>
                <span className="sr-only">{entry.nil.toLocaleString("en-US")}</span>
              </span>
            )}
          </div>
        </div>

        <div className="absolute right-5 bottom-5 left-5 flex flex-col gap-0.5">
          {entry.firstName && <span className="text-sm text-white/90">{entry.firstName}</span>}
          <span className="truncate font-brand text-4xl leading-none font-black uppercase italic [text-shadow:0_3px_0_rgb(0_0_0/0.25)]">
            {entry.lastName}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 px-5 pt-4 pb-5">
        <ul aria-label="Details" className="flex flex-wrap gap-2 text-xs">
          <li className="rounded-md bg-muted px-2.5 py-1 font-bold">{entry.position ?? "No position"}</li>
          {entry.jerseyNumber != null && <li className="rounded-md bg-muted px-2.5 py-1">#{entry.jerseyNumber}</li>}
          {entry.classYear && <li className="rounded-md bg-muted px-2.5 py-1">{classLabel(entry)}</li>}
          {entry.redshirting && <li className="rounded-md bg-muted px-2.5 py-1">Redshirting</li>}
          {change && (
            <li className={`rounded-md bg-muted px-2.5 py-1 font-semibold ${change.startsWith("+") ? "text-success" : ""}`}>
              {change}
            </li>
          )}
        </ul>

        {statLine ? (
          <div className="border-t pt-3">
            <dl className="grid grid-cols-3 gap-2">
              {statLine.stats.map((stat) => (
                <div key={stat.label} className="flex flex-col gap-0.5">
                  <dt className="order-2 text-[11px] font-bold tracking-wider text-muted-foreground">
                    <abbr title={stat.title} className="no-underline">
                      {stat.label}
                    </abbr>
                  </dt>
                  <dd className="order-1 font-brand text-2xl leading-tight font-bold tabular-nums">
                    <span aria-hidden>{formatStat(stat, progress)}</span>
                    <span className="sr-only">{formatStat(stat, 1)}</span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-xs text-muted-foreground">{statLine.basis}</p>
          </div>
        ) : (
          <p className="border-t pt-3 text-sm text-muted-foreground">No stats recorded this season.</p>
        )}

        {trophies.length + awards.length > 0 && (
          <ul aria-label="Awards" className="mt-auto flex flex-col gap-1.5">
            {trophies.map((trophy) => (
              <li
                key={trophy}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold"
                style={{ backgroundColor: "color-mix(in srgb, var(--brand) 30%, var(--card))" }}
              >
                <Trophy aria-hidden className="size-4 shrink-0 text-brand" />
                {trophy}
              </li>
            ))}
            {awards.map((award) => (
              <li
                key={award}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold"
                style={{ backgroundColor: "color-mix(in srgb, var(--brand) 16%, var(--card))" }}
              >
                <Award aria-hidden className="size-4 shrink-0 text-brand" />
                {award}
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  );
}
