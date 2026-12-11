import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkForUpdate, installUpdate } from "@/services/updates";
import { useUiStore } from "@/stores/uiStore";
import { useUpdateStore } from "@/stores/updateStore";
import { renderApp } from "@/test/renderApp";

vi.mock("@/services/app", () => ({ getAppInfo: vi.fn().mockRejectedValue(new Error("No backend in tests.")) }));
vi.mock("@/services/database", () => ({
  getDatabaseStatus: vi.fn().mockRejectedValue(new Error("No database in tests.")),
}));
vi.mock("@/services/updates", () => ({ checkForUpdate: vi.fn(), installUpdate: vi.fn() }));

const update = { version: "0.6.0", currentVersion: "0.5.1", notes: "Read player stats screenshots." };

describe("Updates card", () => {
  beforeEach(() => {
    vi.mocked(checkForUpdate).mockReset();
    vi.mocked(installUpdate).mockReset();
    useUpdateStore.setState({ status: "idle", update: null, progress: null, error: null, dismissed: false });
    useUiStore.setState({ checkUpdatesOnLaunch: true });
  });

  it("says when this is the newest version", async () => {
    vi.mocked(checkForUpdate).mockResolvedValue(null);
    const user = userEvent.setup();
    renderApp("/settings");

    await user.click(screen.getByRole("button", { name: "Check for updates" }));

    expect(await screen.findByText("You have the newest version.")).toBeInTheDocument();
  });

  it("offers a newer version with its notes, and installs it", async () => {
    vi.mocked(checkForUpdate).mockResolvedValue(update);
    vi.mocked(installUpdate).mockImplementation(async (onProgress) => {
      onProgress({ downloaded: 45, total: 100 });
      return new Promise(() => {});
    });
    const user = userEvent.setup();
    renderApp("/settings");

    await user.click(screen.getByRole("button", { name: "Check for updates" }));
    expect(await screen.findByText("DynastyIQ 0.6.0 is available. You have 0.5.1.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "What's new" })).toHaveTextContent("Read player stats screenshots.");
    // The banner offers it too.
    expect(screen.getByRole("region", { name: "Update available" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Update to 0.6.0 and restart" }));
    expect(installUpdate).toHaveBeenCalledOnce();
    expect(await screen.findByText("Downloading… 45%")).toBeInTheDocument();
  });

  it("shows a failed check and a failed install", async () => {
    vi.mocked(checkForUpdate).mockRejectedValueOnce(new Error("DynastyIQ couldn't check for updates."));
    const user = userEvent.setup();
    renderApp("/settings");

    await user.click(screen.getByRole("button", { name: "Check for updates" }));
    expect(await screen.findByText("DynastyIQ couldn't check for updates.")).toHaveAttribute("role", "alert");

    vi.mocked(checkForUpdate).mockResolvedValue(update);
    vi.mocked(installUpdate).mockRejectedValue(new Error("The update couldn't be downloaded."));
    await user.click(screen.getByRole("button", { name: "Check for updates" }));
    await user.click(await screen.findByRole("button", { name: "Update to 0.6.0 and restart" }));

    expect(await screen.findAllByText("The update couldn't be downloaded.")).not.toHaveLength(0);
    // Still offered, to try again.
    expect(screen.getByRole("button", { name: "Update to 0.6.0 and restart" })).toBeEnabled();
  });

  it("remembers whether to check on launch", async () => {
    const user = userEvent.setup();
    renderApp("/settings");

    await user.click(screen.getByRole("checkbox", { name: "Check for updates when DynastyIQ starts" }));

    expect(useUiStore.getState().checkUpdatesOnLaunch).toBe(false);
  });
});

describe("Update banner", () => {
  beforeEach(() => {
    useUpdateStore.setState({ status: "available", update, progress: null, error: null, dismissed: false });
  });

  it("can be put off until later", async () => {
    const user = userEvent.setup();
    renderApp("/");

    const banner = screen.getByRole("region", { name: "Update available" });
    expect(banner).toHaveTextContent("DynastyIQ 0.6.0 is available. You have 0.5.1.");

    await user.click(screen.getByRole("button", { name: "Later" }));
    expect(screen.queryByRole("region", { name: "Update available" })).not.toBeInTheDocument();
  });
});
