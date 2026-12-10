import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getAppInfo } from "@/services/app";
import { renderApp } from "@/test/renderApp";

vi.mock("@/services/app", () => ({ getAppInfo: vi.fn() }));
vi.mock("@/services/database", () => ({
  getDatabaseStatus: vi.fn().mockRejectedValue(new Error("No database in tests.")),
}));

describe("SettingsPage", () => {
  afterEach(() => {
    vi.mocked(getAppInfo).mockReset();
  });

  it("shows details from the backend", async () => {
    vi.mocked(getAppInfo).mockResolvedValue({
      name: "DynastyIQ",
      version: "0.1.0",
      dataDir: "C:\\Users\\coach\\AppData\\Roaming\\com.dynastyiq.app",
      logDir: "C:\\Users\\coach\\AppData\\Local\\com.dynastyiq.app\\logs",
      os: "windows",
      arch: "x86_64",
    });

    renderApp("/settings");

    expect(await screen.findByText("0.1.0")).toBeInTheDocument();
    expect(screen.getByText("windows (x86_64)")).toBeInTheDocument();
    expect(screen.getByText(/AppData\\Roaming\\com\.dynastyiq\.app$/)).toBeInTheDocument();
  });

  it("shows the EA disclaimer and license notice", async () => {
    vi.mocked(getAppInfo).mockRejectedValue(new Error("No backend in tests."));

    renderApp("/settings");

    const legal = await screen.findByRole("region", { name: "Legal" });
    expect(legal).toHaveTextContent(/not affiliated with, endorsed by, or sponsored by Electronic Arts/);
    expect(legal).toHaveTextContent(/MIT License/);
    expect(legal).toHaveTextContent(/THIRD_PARTY_NOTICES\.txt/);
  });

  it("explains when the backend is unavailable", async () => {
    vi.mocked(getAppInfo).mockRejectedValue(
      new Error('"get_app_info" is only available in the DynastyIQ desktop app.'),
    );

    renderApp("/settings");

    expect(await screen.findByText(/only available in the DynastyIQ desktop app/)).toBeInTheDocument();
  });
});
