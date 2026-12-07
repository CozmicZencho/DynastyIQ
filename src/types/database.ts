/** Matches `BackupKind` in `src-tauri/src/database/backup.rs`. */
export type BackupKind = "scheduled" | "manual" | "pre_upgrade" | "pre_restore";

export interface BackupInfo {
  fileName: string;
  kind: BackupKind;
  /** UTC, RFC 3339. */
  createdAt: string;
  sizeBytes: number;
}

export interface DatabaseStatus {
  path: string;
  sizeBytes: number;
  schemaVersion: number;
  backupsDir: string;
  /** Newest first. */
  backups: BackupInfo[];
  lastBackupAt: string | null;
}
