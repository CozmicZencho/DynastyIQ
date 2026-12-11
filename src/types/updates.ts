// Mirrors src-tauri/src/commands/updates.rs.

/** A newer version of DynastyIQ that can be installed. */
export interface AvailableUpdate {
  version: string;
  currentVersion: string;
  /** What changed, from the GitHub release notes. */
  notes: string | null;
}

/** How much of an update has downloaded, in bytes. */
export interface DownloadProgress {
  downloaded: number;
  /** Null when the server doesn't report the size. */
  total: number | null;
}
