import { describe, expect, it } from "vitest";

import { SCHOOL_COLORS } from "./teamColors";
import {
  ACCENT_CONTRAST,
  SIDEBAR_CONTRAST,
  STRIPE_CONTRAST,
  TEAM_THEME_PROPERTIES,
  contrast,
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
