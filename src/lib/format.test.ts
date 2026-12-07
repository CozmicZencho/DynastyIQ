import { describe, expect, it } from "vitest";

import { backupKindLabel, formatBytes, formatDateTime } from "./format";

describe("formatBytes", () => {
  it.each([
    [0, "0 bytes"],
    [1, "1 byte"],
    [1023, "1023 bytes"],
    [1536, "1.5 KB"],
    [250 * 1024, "250 KB"],
    [5 * 1024 * 1024, "5.0 MB"],
    [3 * 1024 ** 3, "3.0 GB"],
    [-1, "—"],
  ])("%d → %s", (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });
});

describe("formatDateTime", () => {
  it("shows a readable local time", () => {
    expect(formatDateTime("2026-12-07T17:15:00Z", "en-US", "UTC")).toBe("Dec 7, 2026, 5:15 PM");
  });

  it("handles a bad timestamp", () => {
    expect(formatDateTime("yesterday")).toBe("—");
  });
});

describe("backupKindLabel", () => {
  it("names each kind of backup", () => {
    expect(backupKindLabel("scheduled")).toBe("Automatic");
    expect(backupKindLabel("pre_restore")).toBe("Before restore");
  });
});
