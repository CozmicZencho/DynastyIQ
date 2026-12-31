/**
 * Turns a school's two colors into theme tokens that stay readable on the app's dark theme.
 *
 * School colors are used as accents (buttons, links, icons, focus rings, the sidebar), never as page backgrounds.
 * Colors are lightened or darkened until text on them meets WCAG contrast: 4.5:1 for the accent against cards, and
 * 9:1 for the sidebar's text, so a navy or a crimson works as well as a gold.
 */

import type { TeamColors } from "./teamColors";

type Rgb = [number, number, number];

/** The card color in the dark theme (`--card`), the lightest surface accents sit on. */
const SURFACE: Rgb = [0x14, 0x15, 0x18];
/** The sidebar's text color in the dark theme (`--sidebar-foreground`). */
const SIDEBAR_TEXT: Rgb = [0xd2, 0xd3, 0xd6];
const WHITE: Rgb = [0xff, 0xff, 0xff];
const BLACK: Rgb = [0, 0, 0];
const NEAR_BLACK: Rgb = [0x09, 0x0a, 0x0b];

/** Contrast for text in the accent color against cards (WCAG AA for normal text). */
export const ACCENT_CONTRAST = 4.5;
/** Contrast for the sidebar's text against its background. */
export const SIDEBAR_CONTRAST = 9;
/** Contrast for the second stripe color against the page (WCAG AA for graphics). */
export const STRIPE_CONTRAST = 3;

/** `#rgb` or `#rrggbb`, case ignored; null for anything else. */
export function parseHex(hex: string): Rgb | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  let digits = match[1];
  if (digits.length === 3) digits = [...digits].map((d) => d + d).join("");
  return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)) as Rgb;
}

export function toHex(rgb: Rgb): string {
  return "#" + rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");
}

/** WCAG relative luminance. */
export function luminance([r, g, b]: Rgb): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio, from 1 to 21. */
export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** `t` of the way from `a` to `b`. */
function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return a.map((v, i) => v + (b[i] - v) * t) as Rgb;
}

/** How colorful a color is: 0 for white, gray, and black. */
function chroma(rgb: Rgb): number {
  return Math.max(...rgb) - Math.min(...rgb);
}

/** Moves `color` toward `toward` in small steps until it has `ratio` contrast with `against`. */
function untilContrast(color: Rgb, against: Rgb, ratio: number, toward: Rgb): Rgb {
  for (let t = 0; t <= 1; t += 0.02) {
    // Rounded as it will be written, so the hex color meets the ratio too.
    const candidate = mix(color, toward, t).map(Math.round) as Rgb;
    if (contrast(candidate, against) >= ratio) return candidate;
  }
  return toward;
}

/** A colorful color that has `ACCENT_MIN` contrast against cards before any lightening. */
function showsUp(color: Rgb): boolean {
  return chroma(color) >= 60 && contrast(color, SURFACE) >= ACCENT_MIN;
}

/** The contrast a school color needs against cards to be used as the accent nearly as it is. */
const ACCENT_MIN = 3;

/** The accent color and the other one. */
function pickAccent(primary: Rgb, secondary: Rgb): [Rgb, Rgb] {
  if (showsUp(primary)) return [primary, secondary];
  if (showsUp(secondary)) return [secondary, primary];
  return chroma(secondary) > chroma(primary) ? [secondary, primary] : [primary, secondary];
}

/** The CSS custom properties a team theme sets on the document. */
export const TEAM_THEME_PROPERTIES = [
  "--primary",
  "--primary-foreground",
  "--ring",
  "--accent",
  "--sidebar",
  "--sidebar-accent",
  "--sidebar-border",
  "--team-secondary",
] as const;

export type TeamTheme = Record<(typeof TEAM_THEME_PROPERTIES)[number], string>;

/**
 * The theme for a school's colors, or null if either color isn't a hex color.
 *
 * The school's primary color is the accent when it shows up on the dark theme (Maryland's red); otherwise the
 * secondary is, when it does (Auburn's orange, Michigan's maize), and failing both, the more colorful of the two is
 * lightened (Alabama's crimson). The other color tints the sidebar when it is dark (Auburn's navy, Iowa's black);
 * otherwise a deep shade of the accent does (Maryland's red).
 */
export function teamTheme(colors: TeamColors): TeamTheme | null {
  const primary = parseHex(colors.primary);
  const secondary = parseHex(colors.secondary);
  if (!primary || !secondary) return null;

  const [accent, other] = pickAccent(primary, secondary);
  const shownAccent = untilContrast(accent, SURFACE, ACCENT_CONTRAST, WHITE);
  const accentText = contrast(shownAccent, WHITE) >= contrast(shownAccent, NEAR_BLACK) ? WHITE : NEAR_BLACK;

  const sidebar = untilContrast(luminance(other) < 0.05 ? other : accent, SIDEBAR_TEXT, SIDEBAR_CONTRAST, BLACK);
  const sidebarAccent = untilContrast(mix(sidebar, accent, 0.3), WHITE, 7, BLACK);

  return {
    "--primary": toHex(shownAccent),
    "--primary-foreground": toHex(accentText),
    "--ring": toHex(shownAccent),
    "--accent": toHex(mix(SURFACE, shownAccent, 0.15)),
    "--sidebar": toHex(sidebar),
    "--sidebar-accent": toHex(sidebarAccent),
    "--sidebar-border": toHex(mix(sidebar, WHITE, 0.1)),
    "--team-secondary": toHex(untilContrast(other, SURFACE, STRIPE_CONTRAST, WHITE)),
  };
}

/** The hue of a color in degrees, 0 to 360 (red 0, yellow 60, blue 240); 0 for gray. */
export function hue([r, g, b]: Rgb): number {
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  if (range === 0) return 0;
  const h = max === r ? ((g - b) / range) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return (h * 60 + 360) % 360;
}

/**
 * A gold or yellow (Iowa's gold, Vanderbilt's, Georgia Tech's old gold): one that turns brown when darkened for
 * white text, unlike an orange (Clemson's, Tennessee's) or a light blue (North Carolina's).
 */
function isGold(rgb: Rgb): boolean {
  const h = hue(rgb);
  return chroma(rgb) >= 40 && h >= 35 && h <= 70;
}

/** The colors of a school banner, the big header in the school's colors (`components/TeamBanner.tsx`). */
export interface BannerColors {
  /** The banner itself. White text on it meets `ACCENT_CONTRAST`. */
  background: string;
  /** The stripe along the bottom, the rank circle, and the highlighted stat. */
  stripe: string;
  /** Text on the stripe color. */
  stripeText: string;
  /** The small line above the school's name. */
  eyebrow: string;
}

/**
 * The banner colors for a school's colors, or null if either color isn't a hex color.
 *
 * The school's primary color fills the banner (Maryland's red, Auburn's navy, North Carolina's light blue, Clemson's
 * orange), darkened until white text reads on it. A gold or yellow primary would turn brown, so a darker secondary
 * fills those instead (Iowa's black, with the gold stripe). The other color is the stripe, or white when it would
 * vanish against the banner; text on the stripe is white or near-black, whichever reads.
 */
export function bannerColors(colors: TeamColors): BannerColors | null {
  const primary = parseHex(colors.primary);
  const secondary = parseHex(colors.secondary);
  if (!primary || !secondary) return null;

  const [base, other] =
    isGold(primary) && luminance(secondary) < luminance(primary) ? [secondary, primary] : [primary, secondary];
  const background = untilContrast(base, WHITE, ACCENT_CONTRAST, BLACK);
  let stripe = contrast(other, background) >= 1.5 ? other : WHITE;
  // A mid-tone stripe (Texas State's gold) is lightened a little so dark text reads on it.
  if (Math.max(contrast(stripe, WHITE), contrast(stripe, NEAR_BLACK)) < ACCENT_CONTRAST) {
    stripe = untilContrast(stripe, NEAR_BLACK, ACCENT_CONTRAST, WHITE);
  }
  const stripeText = contrast(stripe, WHITE) >= contrast(stripe, NEAR_BLACK) ? WHITE : NEAR_BLACK;

  return {
    background: toHex(background),
    stripe: toHex(stripe),
    stripeText: toHex(stripeText),
    eyebrow: toHex(untilContrast(other, background, ACCENT_CONTRAST, WHITE)),
  };
}
