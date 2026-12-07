import { describe, expect, it } from "vitest";

import { CommandError, inDesktopApp, invoke, toCommandError } from "./tauri";

describe("invoke", () => {
  it("reports a clear error outside the desktop app", async () => {
    expect(inDesktopApp()).toBe(false);
    const error = await invoke("get_app_info").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CommandError);
    expect(error).toMatchObject({
      kind: "unavailable",
      message: '"get_app_info" is only available in the DynastyIQ desktop app.',
    });
  });
});

describe("toCommandError", () => {
  it("keeps the kind, message, and field the backend sent", () => {
    const error = toCommandError("create_coach", {
      kind: "validation",
      message: "Enter a first name.",
      field: "firstName",
    });
    expect(error).toMatchObject({ kind: "validation", message: "Enter a first name.", field: "firstName" });
  });

  it("accepts plain text errors", () => {
    expect(toCommandError("x", "Something broke.")).toMatchObject({ kind: "unknown", message: "Something broke." });
  });

  it("falls back to a generic message for anything else", () => {
    expect(toCommandError("restore_backup", 42).message).toBe('Command "restore_backup" failed.');
    expect(toCommandError("restore_backup", { kind: "backup" }).message).toBe('Command "restore_backup" failed.');
  });
});
