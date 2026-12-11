import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useUiStore } from "@/stores/uiStore";
import { describeProgress, useUpdateStore } from "@/stores/updateStore";

/** Checks for, and installs, new versions from GitHub. */
export function UpdatesCard() {
  const { status, update, progress, error, check, install } = useUpdateStore();
  const checkOnLaunch = useUiStore((state) => state.checkUpdatesOnLaunch);
  const setCheckOnLaunch = useUiStore((state) => state.setCheckUpdatesOnLaunch);
  const busy = status === "checking" || status === "installing";

  let message: string | null = null;
  if (status === "checking") message = "Checking…";
  if (status === "upToDate") message = "You have the newest version.";
  if (status === "available" && update) {
    message = `DynastyIQ ${update.version} is available. You have ${update.currentVersion}.`;
  }
  if (status === "installing") message = `Downloading… ${describeProgress(progress)}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Updates</CardTitle>
        <CardDescription>
          New versions are published on GitHub. Checking downloads a small file from GitHub, and nothing about you or
          your dynasties is sent. Your dynasties are kept when you update, and a backup is taken before a new version
          changes the database.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-primary"
            checked={checkOnLaunch}
            onChange={(e) => setCheckOnLaunch(e.target.checked)}
          />
          Check for updates when DynastyIQ starts
        </label>

        <div className="flex flex-wrap items-center gap-3">
          {status === "available" || status === "installing" ? (
            <Button onClick={() => void install()} disabled={busy}>
              Update to {update?.version} and restart
            </Button>
          ) : (
            <Button variant="outline" onClick={() => void check()} disabled={busy}>
              Check for updates
            </Button>
          )}
          {message && (
            <p role="status" className="text-sm text-muted-foreground">
              {message}
            </p>
          )}
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {update?.notes && (status === "available" || status === "installing") && (
          <section aria-label="What's new" className="space-y-1">
            <h3 className="text-sm font-medium">What's new in {update.version}</h3>
            <p className="max-h-48 overflow-y-auto rounded-md border p-3 text-sm whitespace-pre-wrap text-muted-foreground">
              {update.notes}
            </p>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
