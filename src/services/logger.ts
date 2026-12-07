import * as tauriLog from "@tauri-apps/plugin-log";

import { inDesktopApp } from "./tauri";

/**
 * Application logger. In the desktop app, messages go to the Rust log
 * (the terminal and the log file in the app's log folder). In a plain
 * browser they go to the browser console.
 */
export const logger = {
  debug: (message: string) => write("debug", message),
  info: (message: string) => write("info", message),
  warn: (message: string) => write("warn", message),
  error: (message: string) => write("error", message),
};

type Level = keyof typeof logger;

function write(level: Level, message: string) {
  if (inDesktopApp()) {
    void tauriLog[level](message);
  } else {
    console[level](`[DynastyIQ] ${message}`);
  }
}

/** Logs uncaught errors so they end up in the log file, not only the dev tools console. */
export function installGlobalErrorLogging() {
  window.addEventListener("error", (event) => {
    logger.error(`Uncaught error: ${event.message}`);
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason);
    logger.error(`Unhandled promise rejection: ${reason}`);
  });
}
