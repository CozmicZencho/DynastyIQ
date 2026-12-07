import { useCallback, useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { backupKindLabel, formatBytes, formatDateTime } from "@/lib/format";
import { createBackup, deleteBackup, getDatabaseStatus, restoreBackup } from "@/services/database";
import { logger } from "@/services/logger";
import type { BackupInfo, DatabaseStatus } from "@/types/database";

type LoadState =
  | { status: "loading" }
  | { status: "ready"; data: DatabaseStatus }
  | { status: "error"; message: string };

/** A restore or delete waiting for the user to confirm it. */
type Pending = { action: "restore" | "delete"; backup: BackupInfo };

type Notice = { tone: "success" | "error"; text: string };

export function DatabaseCard() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const load = useCallback(async () => {
    try {
      setState({ status: "ready", data: await getDatabaseStatus() });
    } catch (error) {
      const message = (error as Error).message;
      logger.warn(`Could not load database status: ${message}`);
      setState({ status: "error", message });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(work: () => Promise<string>) {
    setBusy(true);
    setNotice(null);
    try {
      const text = await work();
      setNotice({ tone: "success", text });
    } catch (error) {
      setNotice({ tone: "error", text: (error as Error).message });
    } finally {
      setPending(null);
      setBusy(false);
      await load();
    }
  }

  const backUpNow = () =>
    run(async () => {
      await createBackup();
      return "Backup saved.";
    });

  const confirm = (p: Pending) =>
    run(async () => {
      if (p.action === "restore") {
        await restoreBackup(p.backup.fileName);
        return `Restored the backup from ${formatDateTime(p.backup.createdAt)}. Your previous data was saved as a "Before restore" backup.`;
      }
      await deleteBackup(p.backup.fileName);
      return "Backup deleted.";
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Database</CardTitle>
        <CardDescription>
          Your dynasties are stored only on this computer. DynastyIQ backs them up every 6 hours and keeps the 4
          newest automatic backups. Manual backups are kept until you delete them.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {state.status === "loading" && <p className="text-sm text-muted-foreground">Loading…</p>}
        {state.status === "error" && (
          <p role="alert" className="text-sm text-muted-foreground">
            {state.message}
          </p>
        )}
        {state.status === "ready" && (
          <>
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-3 text-sm">
              <dt className="text-muted-foreground">Location</dt>
              <dd className="font-mono text-xs leading-5 break-all">{state.data.path}</dd>
              <dt className="text-muted-foreground">Size</dt>
              <dd>{formatBytes(state.data.sizeBytes)}</dd>
              <dt className="text-muted-foreground">Schema version</dt>
              <dd>{state.data.schemaVersion}</dd>
              <dt className="text-muted-foreground">Last backup</dt>
              <dd>{state.data.lastBackupAt ? formatDateTime(state.data.lastBackupAt) : "None yet"}</dd>
            </dl>

            <div className="flex items-center gap-3">
              <Button onClick={backUpNow} disabled={busy}>
                Back up now
              </Button>
              {notice && (
                <p
                  role={notice.tone === "error" ? "alert" : "status"}
                  className={notice.tone === "error" ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
                >
                  {notice.text}
                </p>
              )}
            </div>

            <BackupList
              backups={state.data.backups}
              busy={busy}
              pending={pending}
              onAsk={setPending}
              onConfirm={confirm}
              onCancel={() => setPending(null)}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function BackupList({
  backups,
  busy,
  pending,
  onAsk,
  onConfirm,
  onCancel,
}: {
  backups: BackupInfo[];
  busy: boolean;
  pending: Pending | null;
  onAsk: (p: Pending) => void;
  onConfirm: (p: Pending) => void;
  onCancel: () => void;
}) {
  if (backups.length === 0) {
    return <p className="text-sm text-muted-foreground">No backups yet.</p>;
  }
  return (
    <ul aria-label="Backups" className="divide-y rounded-md border text-sm">
      {backups.map((backup) => {
        const asking = pending?.backup.fileName === backup.fileName ? pending : null;
        return (
          <li key={backup.fileName} className="space-y-2 px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-medium">{formatDateTime(backup.createdAt)}</span>
              <Badge variant={backup.kind === "manual" ? "default" : "secondary"}>{backupKindLabel(backup.kind)}</Badge>
              <span className="text-muted-foreground">{formatBytes(backup.sizeBytes)}</span>
              <span className="ml-auto flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || asking !== null}
                  onClick={() => onAsk({ action: "restore", backup })}
                >
                  Restore
                </Button>
                {backup.kind === "manual" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy || asking !== null}
                    onClick={() => onAsk({ action: "delete", backup })}
                  >
                    Delete
                  </Button>
                )}
              </span>
            </div>
            {asking && (
              <div role="group" aria-label="Confirm" className="flex flex-wrap items-center gap-3 rounded-md bg-muted p-3">
                <p className="flex-1">
                  {asking.action === "restore"
                    ? "Replace your current data with this backup? Your current data will be saved first, so you can undo this."
                    : "Delete this backup? This cannot be undone."}
                </p>
                <Button
                  size="sm"
                  variant={asking.action === "delete" ? "destructive" : "default"}
                  disabled={busy}
                  onClick={() => onConfirm(asking)}
                >
                  {asking.action === "restore" ? "Yes, restore" : "Yes, delete"}
                </Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={onCancel}>
                  Cancel
                </Button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
