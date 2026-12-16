import { ReadingWidth } from "@/components/layout/ReadingWidth";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAppInfo } from "@/hooks/useAppInfo";

import { DatabaseCard } from "./DatabaseCard";
import { TeamColorsCard } from "./TeamColorsCard";
import { UpdatesCard } from "./UpdatesCard";

export function SettingsPage() {
  const appInfo = useAppInfo();

  return (
    <ReadingWidth>
      <PageHeader title="Settings" description="Application details and preferences." />

      <div className="space-y-6">
      <TeamColorsCard />
      <DatabaseCard />
      <UpdatesCard />

      <Card>
        <CardHeader>
          <CardTitle>About DynastyIQ</CardTitle>
          <CardDescription>
            Details reported by the desktop backend. Include these when reporting a problem.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {appInfo.status === "loading" && (
            <p className="text-sm text-muted-foreground">Loading…</p>
          )}
          {appInfo.status === "error" && (
            <p role="alert" className="text-sm text-muted-foreground">
              {appInfo.message}
            </p>
          )}
          {appInfo.status === "ready" && (
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-3 text-sm">
              <Detail label="Version" value={appInfo.info.version} />
              <Detail label="Platform" value={`${appInfo.info.os} (${appInfo.info.arch})`} />
              <Detail label="Data folder" value={appInfo.info.dataDir} mono />
              <Detail label="Log folder" value={appInfo.info.logDir} mono />
            </dl>
          )}

          <section aria-label="Legal" className="mt-6 space-y-2 border-t pt-4 text-sm text-muted-foreground">
            <p>
              DynastyIQ is an independent, unofficial project. It is not affiliated with, endorsed by, or sponsored by
              Electronic Arts or EA Sports. All game names, trademarks, team names, and associated intellectual property
              belong to their respective owners.
            </p>
            <p>
              DynastyIQ is free software under the MIT License. Screenshots are read on this computer and never stored
              or uploaded. The licenses of the third-party software it includes are in{" "}
              <span className="font-mono text-xs">THIRD_PARTY_NOTICES.txt</span> in the install folder.
            </p>
          </section>
        </CardContent>
      </Card>
      </div>
    </ReadingWidth>
  );
}

function Detail({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={mono ? "font-mono text-xs leading-5 break-all" : undefined}>{value}</dd>
    </>
  );
}
