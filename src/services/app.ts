import type { AppInfo } from "@/types/app";

import { invoke } from "./tauri";

/** Reads application details from the Rust backend. */
export function getAppInfo(): Promise<AppInfo> {
  return invoke<AppInfo>("get_app_info");
}
