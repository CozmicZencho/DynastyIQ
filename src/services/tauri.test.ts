import { describe, expect, it } from "vitest";

import { inDesktopApp, invoke } from "./tauri";

describe("invoke", () => {
  it("reports a clear error outside the desktop app", async () => {
    expect(inDesktopApp()).toBe(false);
    await expect(invoke("get_app_info")).rejects.toThrow(
      '"get_app_info" is only available in the DynastyIQ desktop app.',
    );
  });
});
