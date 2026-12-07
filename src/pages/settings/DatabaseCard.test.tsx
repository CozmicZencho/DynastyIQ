import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createBackup, deleteBackup, getDatabaseStatus, restoreBackup } from "@/services/database";
import { CommandError } from "@/services/tauri";
import type { DatabaseStatus } from "@/types/database";

import { DatabaseCard } from "./DatabaseCard";

vi.mock("@/services/database", () => ({
  getDatabaseStatus: vi.fn(),
  createBackup: vi.fn(),
  restoreBackup: vi.fn(),
  deleteBackup: vi.fn(),
}));

const status: DatabaseStatus = {
  path: "/home/coach/.local/share/com.dynastyiq.app/dynastyiq.db",
  sizeBytes: 250 * 1024,
  schemaVersion: 1,
  backupsDir: "/home/coach/.local/share/com.dynastyiq.app/backups",
  backups: [
    { fileName: "scheduled-20261207T180000Z.db", kind: "scheduled", createdAt: "2026-12-07T18:00:00Z", sizeBytes: 2048 },
    { fileName: "manual-20261207T120000Z.db", kind: "manual", createdAt: "2026-12-07T12:00:00Z", sizeBytes: 1024 },
  ],
  lastBackupAt: "2026-12-07T18:00:00Z",
};

function backupRow(kindLabel: string) {
  const list = screen.getByRole("list", { name: "Backups" });
  return within(list).getByText(kindLabel).closest("li") as HTMLElement;
}

describe("DatabaseCard", () => {
  beforeEach(() => {
    vi.mocked(getDatabaseStatus).mockResolvedValue(status);
  });
  afterEach(() => {
    vi.resetAllMocks();
  });

  it("shows where the data is and the backups", async () => {
    render(<DatabaseCard />);

    expect(await screen.findByText(status.path)).toBeInTheDocument();
    expect(screen.getByText("250 KB")).toBeInTheDocument();
    expect(within(backupRow("Automatic")).getByText("2.0 KB")).toBeInTheDocument();
    // Only manual backups can be deleted by hand.
    expect(within(backupRow("Automatic")).queryByRole("button", { name: "Delete" })).toBeNull();
    expect(within(backupRow("Manual")).getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("takes a backup", async () => {
    vi.mocked(createBackup).mockResolvedValue(status.backups[1]);
    render(<DatabaseCard />);

    await userEvent.click(await screen.findByRole("button", { name: "Back up now" }));

    expect(createBackup).toHaveBeenCalledOnce();
    expect(await screen.findByRole("status")).toHaveTextContent("Backup saved.");
    expect(getDatabaseStatus).toHaveBeenCalledTimes(2);
  });

  it("asks before restoring, and can be cancelled", async () => {
    vi.mocked(restoreBackup).mockResolvedValue(status);
    render(<DatabaseCard />);
    await screen.findByText(status.path);

    await userEvent.click(within(backupRow("Manual")).getByRole("button", { name: "Restore" }));
    expect(screen.getByRole("group", { name: "Confirm" })).toHaveTextContent("Replace your current data");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("group", { name: "Confirm" })).toBeNull();
    expect(restoreBackup).not.toHaveBeenCalled();

    await userEvent.click(within(backupRow("Manual")).getByRole("button", { name: "Restore" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, restore" }));
    expect(restoreBackup).toHaveBeenCalledWith("manual-20261207T120000Z.db");
    expect(await screen.findByRole("status")).toHaveTextContent('saved as a "Before restore" backup');
  });

  it("deletes a manual backup after confirming", async () => {
    vi.mocked(deleteBackup).mockResolvedValue(undefined);
    render(<DatabaseCard />);
    await screen.findByText(status.path);

    await userEvent.click(within(backupRow("Manual")).getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, delete" }));

    expect(deleteBackup).toHaveBeenCalledWith("manual-20261207T120000Z.db");
    expect(await screen.findByRole("status")).toHaveTextContent("Backup deleted.");
  });

  it("shows the backend's message when something fails", async () => {
    vi.mocked(restoreBackup).mockRejectedValue(
      new CommandError("This file is not a valid DynastyIQ backup.", "backup"),
    );
    render(<DatabaseCard />);
    await screen.findByText(status.path);

    await userEvent.click(within(backupRow("Automatic")).getByRole("button", { name: "Restore" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, restore" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("This file is not a valid DynastyIQ backup.");
  });

  it("explains when the database could not be opened", async () => {
    vi.mocked(getDatabaseStatus).mockRejectedValue(new CommandError("The database is locked.", "database"));
    render(<DatabaseCard />);

    expect(await screen.findByRole("alert")).toHaveTextContent("The database is locked.");
    expect(screen.queryByRole("button", { name: "Back up now" })).toBeNull();
  });
});
