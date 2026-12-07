import type { BackupInfo, DatabaseStatus } from "@/types/database";

import { invoke } from "./tauri";

export function getDatabaseStatus(): Promise<DatabaseStatus> {
  return invoke<DatabaseStatus>("get_database_status");
}

/** Takes a manual backup. Manual backups are never deleted automatically. */
export function createBackup(): Promise<BackupInfo> {
  return invoke<BackupInfo>("create_backup");
}

/** Replaces the current data with a backup. The backend saves the current data first. */
export function restoreBackup(fileName: string): Promise<DatabaseStatus> {
  return invoke<DatabaseStatus>("restore_backup", { fileName });
}

export function deleteBackup(fileName: string): Promise<void> {
  return invoke<void>("delete_backup", { fileName });
}
