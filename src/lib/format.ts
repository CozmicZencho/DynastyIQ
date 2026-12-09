import type { BackupKind } from "@/types/database";
import type { CoachRole } from "@/types/dynasty";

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

const COACH_ROLE_LABELS: Record<CoachRole, string> = {
  head_coach: "Head coach",
  offensive_coordinator: "Offensive coordinator",
  defensive_coordinator: "Defensive coordinator",
};

const COACH_ROLE_ABBREVIATIONS: Record<CoachRole, string> = {
  head_coach: "HC",
  offensive_coordinator: "OC",
  defensive_coordinator: "DC",
};

export function coachRoleLabel(role: CoachRole): string {
  return COACH_ROLE_LABELS[role];
}

export function coachRoleAbbreviation(role: CoachRole): string {
  return COACH_ROLE_ABBREVIATIONS[role];
}

/** 1 → "1 season", 3 → "3 seasons". */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

const POLL_LABELS: Record<"ap" | "coaches" | "cfp", string> = {
  ap: "AP poll",
  coaches: "Coaches poll",
  cfp: "CFP rankings",
};

/** "AP poll", "Coaches poll", "CFP rankings". */
export function pollLabel(poll: "ap" | "coaches" | "cfp"): string {
  return POLL_LABELS[poll];
}
