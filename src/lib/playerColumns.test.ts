import { describe, expect, it } from "vitest";

import { isCalculatedColumn, parseCell, PLAYER_COLUMNS, typedColumns } from "./playerColumns";

const column = (category: "passing" | "rushing" | "receiving", label: string) =>
  PLAYER_COLUMNS[category].find((c) => c.label === label)!;

describe("player columns", () => {
  it("follow the screen's order", () => {
    expect(PLAYER_COLUMNS.rushing.map((c) => c.label)).toEqual([
      "CAR",
      "YARDS",
      "AVG",
      "TD",
      "FUMB",
      "BTK",
      "YAC",
      "LONG",
      "20+",
    ]);
    expect(typedColumns("passing").map((c) => c.key)).not.toContain(undefined);
  });

  it("read numbers of the right kind", () => {
    const [rating, yards, tds] = typedColumns("passing");
    expect(parseCell(rating, "142.3")).toBe(142.3);
    expect(parseCell(yards, "-4")).toBe(-4);
    expect(parseCell(tds, "")).toBeNull();
    expect(() => parseCell(tds, "1.5")).toThrow("Enter a whole number.");
    expect(() => parseCell(tds, "-1")).toThrow("Touchdowns can't be negative.");
  });

  it("calculate averages", () => {
    const pct = column("passing", "COMP%");
    expect(isCalculatedColumn(pct) && pct.calculated({ completions: 18, attempts: 27 })).toBe("66.7");
    const avg = column("rushing", "AVG");
    expect(isCalculatedColumn(avg) && avg.calculated({ yards: 88, carries: 0 })).toBeNull();
  });
});
