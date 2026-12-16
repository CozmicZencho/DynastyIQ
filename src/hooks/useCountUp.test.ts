import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useCountUp } from "./useCountUp";

function mockReducedMotion(matches: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    get matches() {
      return matches;
    },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  };
  vi.stubGlobal("matchMedia", () => query);
  return (next: boolean) => {
    matches = next;
    listeners.forEach((l) => l());
  };
}

/** Runs animation frames by hand, at the given times. */
function mockFrames() {
  let pending: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => pending.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  return (time: number) =>
    act(() => {
      const run = pending;
      pending = [];
      run.forEach((cb) => cb(time));
    });
}

describe("useCountUp", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("counts from 0 to 1, easing out", () => {
    mockReducedMotion(false);
    const frame = mockFrames();
    const { result } = renderHook(() => useCountUp(1000));
    expect(result.current).toBe(0);
    frame(0);
    frame(500);
    expect(result.current).toBeCloseTo(1 - 0.5 ** 3);
    frame(1000);
    expect(result.current).toBe(1);
  });

  it("shows the final value at once with reduced motion", () => {
    mockReducedMotion(true);
    mockFrames();
    const { result } = renderHook(() => useCountUp(1000));
    expect(result.current).toBe(1);
  });

  it("finishes the count when reduced motion comes on mid-way, and doesn't restart", () => {
    const setReduced = mockReducedMotion(false);
    const frame = mockFrames();
    const { result } = renderHook(() => useCountUp(1000));
    frame(0);
    frame(300);
    expect(result.current).toBeLessThan(1);
    act(() => setReduced(true));
    expect(result.current).toBe(1);
    act(() => setReduced(false));
    expect(result.current).toBe(1);
  });
});
