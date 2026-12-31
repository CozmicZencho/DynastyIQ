import { describe, expect, it } from "vitest";

import { SCHOOL_COLORS } from "./teamColors";
import {
  ACCENT_CONTRAST,
  SIDEBAR_CONTRAST,
  STRIPE_CONTRAST,
  TEAM_THEME_PROPERTIES,
  bannerColors,
  contrast,
  hue,
  parseHex,
  teamTheme,
  toHex,
} from "./teamTheme";

const card = parseHex("#141518")!;
const sidebarText = parseHex("#d2d3d6")!;

function rgb(hex: string) {
  const parsed = parseHex(hex);
  if (!parsed) throw new Error(`not a color: ${hex}`);
  return parsed;
}

describe("parseHex and toHex", () => {
  it("read #rgb and #rrggbb and write #rrggbb", () => {
    expect(parseHex("#FCC631")).toEqual([252, 198, 49]);
    expect(parseHex("#fff")).toEqual([255, 255, 255]);
    expect(toHex([252, 198, 49])).toBe("#fcc631");
  });

  it("refuse anything else", () => {
    expect(parseHex("orange")).toBeNull();
    expect(parseHex("#12345")).toBeNull();
  });
});

describe("contrast", () => {
  it("is 21 for black on white and 1 for a color on itself", () => {
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21);
    expect(contrast([80, 0, 0], [80, 0, 0])).toBe(1);
  });
});

describe("teamTheme", () => {
  it("uses Auburn's orange for accents and its navy for the sidebar", () => {
    const theme = teamTheme({ primary: "#0c2340", secondary: "#e87722" })!;
    expect(theme["--primary"]).toBe("#e87722");
    expect(theme["--primary-foreground"]).toBe("#090a0b");
    expect(theme["--sidebar"]).toBe("#0c2340");
  });

  it("lightens a dark accent and darkens a bright sidebar", () => {
    const theme = teamTheme({ primary: "#9e1b32", secondary: "#ffffff" })!;
    expect(contrast(rgb(theme["--primary"]), rgb("#9e1b32"))).toBeGreaterThan(1.5);
    expect(contrast(rgb(theme["--primary"]), card)).toBeGreaterThanOrEqual(ACCENT_CONTRAST);
    expect(contrast(rgb(theme["--sidebar"]), sidebarText)).toBeGreaterThanOrEqual(SIDEBAR_CONTRAST);
  });

  it("is null for a color that isn't hex", () => {
    expect(teamTheme({ primary: "orange", secondary: "#000000" })).toBeNull();
  });

  it.each(Object.entries(SCHOOL_COLORS))("keeps %s readable", (_school, colors) => {
    const theme = teamTheme(colors)!;
    expect(Object.keys(theme)).toEqual([...TEAM_THEME_PROPERTIES]);
    expect(contrast(rgb(theme["--primary"]), card)).toBeGreaterThanOrEqual(ACCENT_CONTRAST);
    expect(contrast(rgb(theme["--primary"]), rgb(theme["--primary-foreground"]))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(theme["--sidebar"]), sidebarText)).toBeGreaterThanOrEqual(SIDEBAR_CONTRAST);
    expect(contrast(rgb(theme["--sidebar-accent"]), rgb("#ffffff"))).toBeGreaterThanOrEqual(7);
    expect(contrast(rgb(theme["--team-secondary"]), card)).toBeGreaterThanOrEqual(STRIPE_CONTRAST);
  });
});

describe("bannerColors", () => {
  it("fills Auburn's banner with navy and stripes it orange", () => {
    expect(bannerColors({ primary: "#0c2340", secondary: "#e87722" })).toEqual(
      expect.objectContaining({ background: "#0c2340", stripe: "#e87722", stripeText: "#090a0b" }),
    );
  });

  it("fills the banner with the primary even when the secondary is darker", () => {
    // North Carolina: light blue, not navy, with a navy stripe.
    const unc = bannerColors({ primary: "#7bafd4", secondary: "#13294b" })!;
    expect(Math.abs(hue(rgb(unc.background)) - hue(rgb("#7bafd4")))).toBeLessThan(3);
    expect(unc.stripe).toBe("#13294b");
    // Georgia: red, not black.
    expect(bannerColors({ primary: "#ba0c2f", secondary: "#000000" })).toEqual(
      expect.objectContaining({ background: "#ba0c2f", stripe: "#000000" }),
    );
  });

  it("uses a darker secondary when the primary is a gold that would turn brown", () => {
    expect(bannerColors({ primary: "#ffcd00", secondary: "#000000" })).toEqual(
      expect.objectContaining({ background: "#000000", stripe: "#ffcd00" }),
    );
    expect(bannerColors({ primary: "#ffd520", secondary: "#0c2340" })!.background).toBe("#0c2340");
  });

  it("stripes in white when the other color would vanish", () => {
    expect(bannerColors({ primary: "#000000", secondary: "#050505" })!.stripe).toBe("#ffffff");
  });

  it("is null for a color that isn't hex", () => {
    expect(bannerColors({ primary: "red", secondary: "#000000" })).toBeNull();
  });

  it.each(Object.entries(SCHOOL_COLORS))("keeps %s's banner readable", (_school, colors) => {
    const banner = bannerColors(colors)!;
    expect(contrast(rgb(banner.background), rgb("#ffffff"))).toBeGreaterThanOrEqual(ACCENT_CONTRAST);
    expect(contrast(rgb(banner.eyebrow), rgb(banner.background))).toBeGreaterThanOrEqual(ACCENT_CONTRAST);
    expect(contrast(rgb(banner.stripe), rgb(banner.stripeText))).toBeGreaterThanOrEqual(ACCENT_CONTRAST);
  });
});
