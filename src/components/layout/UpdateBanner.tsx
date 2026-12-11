import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { inDesktopApp } from "@/services/tauri";
import { useUiStore } from "@/stores/uiStore";
import { describeProgress, useUpdateStore } from "@/stores/updateStore";

let checkedThisLaunch = false;

/** Checks for a newer version once per launch, and offers to install it at the top of the page. */
export function UpdateBanner() {
  const { status, update, progress, error, dismissed, check, install, dismiss } = useUpdateStore();

  useEffect(() => {
    if (checkedThisLaunch || !inDesktopApp() || import.meta.env.DEV) return;
    if (!useUiStore.getState().checkUpdatesOnLaunch) return;
    checkedThisLaunch = true;
    void check({ quiet: true });
  }, [check]);

  if (!update || dismissed || (status !== "available" && status !== "installing")) return null;

  return (
    <section
      aria-label="Update available"
      className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-primary/40 bg-primary/10 px-4 py-3 text-sm"
    >
      <div className="flex-1 space-y-1">
        {status === "installing" ? (
          <p role="status">
            Downloading DynastyIQ {update.version}… {describeProgress(progress)} DynastyIQ will restart when it's
            done.
          </p>
        ) : (
          <p>
            <span className="font-medium">DynastyIQ {update.version} is available.</span> You have{" "}
            {update.currentVersion}. Your dynasties are kept when you update.
          </p>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
      {status === "available" && (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => void install()}>
            Update and restart
          </Button>
          <Button size="sm" variant="ghost" onClick={dismiss}>
            Later
          </Button>
        </div>
      )}
    </section>
  );
}

/** For tests: lets the launch check run again. */
export function resetLaunchCheck() {
  checkedThisLaunch = false;
}
