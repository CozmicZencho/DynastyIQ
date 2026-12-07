import type { BackupKind } from "@/types/database";

/** 1536 → "1.5 KB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  const units = ["bytes", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  if (unit === 0) return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

/** A timestamp in the user's local time, e.g. "Dec 7, 2026, 5:15 PM". */
export function formatDateTime(iso: string, locale?: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short", timeZone });
}

const BACKUP_KIND_LABELS: Record<BackupKind, string> = {
  scheduled: "Automatic",
  manual: "Manual",
  pre_upgrade: "Before update",
  pre_restore: "Before restore",
};

export function backupKindLabel(kind: BackupKind): string {
  return BACKUP_KIND_LABELS[kind];
}
