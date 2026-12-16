import { describe, expect, it } from "vitest";

import { BOX_SCORE_ROWS, isCalculated, parseRows, rowForKey, rowText, STAT_ROWS } from "./statFormats";

const row = (label: string) => STAT_ROWS.find((r) => r.label === label)!;

describe("box score formats", () => {
  it("reads values the way the screen shows them", () => {
    expect(row("Rushes - Yards - TDs").parse("27 - 101 - 1")).toEqual([27, 101, 1]);
    expect(row("Rushes - Yards - TDs").parse("4--3-0")).toEqual([4, -3, 0]);
    expect(row("3rd Down Conv.").parse("4-12 (33%)")).toEqual([4, 12]);
    expect(row("3rd Down Conv.").parse("4-12")).toEqual([4, 12]);
    expect(row("Red Zone TD-FG-%").parse("5-0-71 %")).toEqual([5, 0, 71]);
    expect(row("Punts - Avg").parse("3 - 45.7")).toEqual([3, 45.7]);
    expect(row("T.O.P").parse("11:42")).toEqual([702]);
    expect(row("T.O.P").parse("1142")).toEqual([702]);
    // Right after a game, the screen separates values with "|".
    expect(row("Rushes - Yards - TDs").parse("24 | 106 | 1")).toEqual([24, 106, 1]);
    expect(row("3rd Down Conv.").parse("3 | 10 (30%)")).toEqual([3, 10]);
    expect(row("Penalties - Yards").parse("1 | 10")).toEqual([1, 10]);
  });

  it("explains values it can't read", () => {
    expect(() => row("3rd Down Conv.").parse("4-12 (50%)")).toThrow(
      "The percentage doesn't match 4-12; it should be 33%.",
    );
    expect(() => row("3rd Down Conv.").parse("5-4")).toThrow("There are more conversions than attempts.");
    expect(() => row("T.O.P").parse("11:75")).toThrow("Enter a time like 11:42.");
    expect(() => row("First Downs").parse("twenty")).toThrow("Enter a whole number.");
  });

  it("formats saved values back to text", () => {
    expect(rowText(row("T.O.P"), { timeOfPossessionSeconds: 605 })).toBe("10:05");
    expect(rowText(row("Punts - Avg"), { punts: 3, puntAverage: 45 })).toBe("3-45.0");
    expect(rowText(row("Punts - Avg"), { punts: 3, puntAverage: null })).toBe("");
  });

  it("parses a whole form, clearing empty rows", () => {
    const { values, errors } = parseRows({
      "First Downs": "22",
      "T.O.P": "bad",
    });
    expect(values.firstDowns).toBe(22);
    expect(values.rushAttempts).toBeNull();
    expect(errors).toEqual({ "T.O.P": "Enter a time like 11:42." });
    expect(rowForKey("passAttempts")).toBe("Comp - Att - TDs");
  });

  it("calculates per-play averages", () => {
    const perRush = BOX_SCORE_ROWS.find((r) => r.label === "Yards Per Rush");
    expect(perRush && isCalculated(perRush) && perRush.calculated({ rushYards: 101, rushAttempts: 27 })).toBe("3.7");
  });
});
