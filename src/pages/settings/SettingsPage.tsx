import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAppInfo } from "@/hooks/useAppInfo";

import { DatabaseCard } from "./DatabaseCard";

export function SettingsPage() {
  const appInfo = useAppInfo();

  return (
    <>
      <PageHeader title="Settings" description="Application details and preferences." />

      <div className="space-y-6">
      <DatabaseCard />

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
        </CardContent>
      </Card>
      </div>
    </>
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
