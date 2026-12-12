import { describe, expect, it } from "vitest";

import { confidenceText, isFairlySure, lowest } from "./confidence";

describe("confidence", () => {
  it("marks only values between unclear and sure", () => {
    expect(isFairlySure(0.95)).toBe(true);
    expect(isFairlySure(0.9)).toBe(true);
    expect(isFairlySure(0.97)).toBe(false);
    expect(isFairlySure(0.85)).toBe(false);
    expect(isFairlySure(null)).toBe(false);
  });

  it("describes a confidence without rounding up", () => {
    expect(confidenceText(0.9999)).toBe("Read with 99% confidence.");
    expect(confidenceText(0.9506)).toBe("Read with 95% confidence.");
    expect(confidenceText(undefined)).toBeUndefined();
  });

  it("takes the lowest known value", () => {
    expect(lowest([0.99, null, 0.93])).toBe(0.93);
    expect(lowest([null, undefined])).toBeNull();
  });
});
