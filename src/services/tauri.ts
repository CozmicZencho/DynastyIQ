import { invoke as tauriInvoke, isTauri } from "@tauri-apps/api/core";

/** True when running inside the desktop app; false in a plain browser or in tests. */
export function inDesktopApp(): boolean {
  return isTauri();
}

/**
 * Calls a Rust command. All frontend-to-backend calls go through this one
 * function so errors are reported the same way everywhere.
 */
export async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!inDesktopApp()) {
    throw new Error(`"${command}" is only available in the DynastyIQ desktop app.`);
  }
  try {
    return await tauriInvoke<T>(command, args);
  } catch (error) {
    throw new Error(typeof error === "string" ? error : `Command "${command}" failed.`);
  }
}
