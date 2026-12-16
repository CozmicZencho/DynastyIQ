import { describe, expect, it } from "vitest";

import fbsSource from "../../src-tauri/src/models/fbs.rs?raw";

import { SCHOOL_COLORS, schoolColors } from "./teamColors";

/** The school names in `fbs.rs`: the first argument of each `t("…", …)`. */
const fbsSchools = [...fbsSource.matchAll(/\bt\(\s*"([^"]+)"/g)].map((m) => m[1]);

describe("school colors", () => {
  it("covers every FBS school, by the same name", () => {
    expect(fbsSchools).toHaveLength(136);
    expect(fbsSchools.filter((name) => !(name in SCHOOL_COLORS))).toEqual([]);
    expect(Object.keys(SCHOOL_COLORS).filter((name) => !fbsSchools.includes(name))).toEqual([]);
  });

  it("are lowercase #rrggbb", () => {
    for (const colors of Object.values(SCHOOL_COLORS)) {
      expect(colors.primary).toMatch(/^#[0-9a-f]{6}$/);
      expect(colors.secondary).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it("has none for the FCS opponent or a team the user added", () => {
    expect(schoolColors("Auburn")).toEqual({ primary: "#0c2340", secondary: "#e87722" });
    expect(schoolColors("FCS")).toBeNull();
    expect(schoolColors("Montana State")).toBeNull();
  });
});
