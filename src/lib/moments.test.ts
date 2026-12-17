import { describe, expect, it } from "vitest";

import { maryland } from "@/test/fixtures";
import type { GameMoment } from "@/types/moments";

import { momentMessage, newMoments } from "./moments";

const base: GameMoment = {
  kind: "careerHigh",
  key: "careerHigh:rushingYards:12",
  label: "Rushing yards",
  value: 187,
  format: "count",
  previous: 154,
  tied: false,
  player: { id: 12, firstName: "Roman", lastName: "Hemby", position: "HB" },
  school: maryland,
};

describe("corner messages for game moments", () => {
  it("names the player and the best game before for a career high", () => {
    expect(momentMessage(base)).toEqual({
      title: "Career high for R. Hemby",
      body: "Rushing yards: 187 (best before: 154).",
    });
  });

  it("says whose record it is, and when it's only tied", () => {
    const record = { ...base, kind: "careerRecord" as const, key: "careerRecord:playerGame:rushingYards:12" };
    expect(momentMessage(record)).toEqual({
      title: "New coaching career record",
      body: "R. Hemby, rushing yards: 187 (was 154).",
    });
    expect(momentMessage({ ...record, kind: "programRecord", tied: true, player: null, label: "Most points scored" }))
      .toEqual({ title: "Ties the Maryland record", body: "Most points scored: 187." });
  });

  it("keeps only the moments a save added", () => {
    const other = { ...base, key: "careerHigh:rushingTds:12" };
    expect(newMoments([base], [base, other])).toEqual([other]);
    expect(newMoments([base, other], [other])).toEqual([]);
  });
});
