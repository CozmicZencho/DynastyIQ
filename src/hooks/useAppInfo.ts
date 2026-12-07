import { useEffect, useState } from "react";

import { getAppInfo } from "@/services/app";
import { logger } from "@/services/logger";
import type { AppInfo } from "@/types/app";

type AppInfoState =
  | { status: "loading" }
  | { status: "ready"; info: AppInfo }
  | { status: "error"; message: string };

/** Loads application details from the backend once. */
export function useAppInfo(): AppInfoState {
  const [state, setState] = useState<AppInfoState>({ status: "loading" });

  useEffect(() => {
    let active = true;
    getAppInfo()
      .then((info) => active && setState({ status: "ready", info }))
      .catch((error: Error) => {
        logger.warn(`Could not load app info: ${error.message}`);
        if (active) setState({ status: "error", message: error.message });
      });
    return () => {
      active = false;
    };
  }, []);

  return state;
}
