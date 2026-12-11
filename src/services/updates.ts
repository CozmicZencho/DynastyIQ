import type { AvailableUpdate, DownloadProgress } from "@/types/updates";

import { channel, invoke } from "./tauri";

/** Asks GitHub whether a newer version is out. Resolves to null when this is the newest. */
export function checkForUpdate(): Promise<AvailableUpdate | null> {
  return invoke<AvailableUpdate | null>("check_for_update");
}

/**
 * Downloads and installs the update found by the last check. On Windows the
 * installer closes DynastyIQ and opens the new version, so this may never resolve.
 */
export function installUpdate(onProgress: (progress: DownloadProgress) => void): Promise<void> {
  return invoke<void>("install_update", { onProgress: channel(onProgress) });
}
