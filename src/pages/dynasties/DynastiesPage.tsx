import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Plus, Trophy } from "lucide-react";

import { Field } from "@/components/Field";
import { ReadingWidth } from "@/components/layout/ReadingWidth";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { coachRoleLabel, plural } from "@/lib/format";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import type { DynastySummary } from "@/types/dynasty";

type Notice = { tone: "success" | "error"; text: string };

export function DynastiesPage() {
  const { dynasties, status, error, activeId } = useDynastyStore();
  const [notice, setNotice] = useState<Notice | null>(null);

  return (
    <ReadingWidth>
      <PageHeader
        title="Dynasties"
        description="Your dynasties, coach, and coaching history."
        actions={
          dynasties.length > 0 && (
            <Button asChild>
              <Link to="/dynasties/new">
                <Plus />
                New dynasty
              </Link>
            </Button>
          )
        }
      />

      {notice && (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={notice.tone === "error" ? "mb-4 text-sm text-destructive" : "mb-4 text-sm text-muted-foreground"}
        >
          {notice.text}
        </p>
      )}

      {status === "error" && (
        <p role="alert" className="text-sm text-muted-foreground">
          {error}
        </p>
      )}
      {(status === "loading" || status === "idle") && dynasties.length === 0 && (
        <p className="text-sm text-muted-foreground">Loading…</p>
      )}
      {status === "ready" && dynasties.length === 0 && <NoDynasties />}

      {dynasties.length > 0 && (
        <ul aria-label="Dynasties" className="grid gap-4">
          {dynasties.map((summary) => (
            <DynastyCard
              key={summary.dynasty.id}
              summary={summary}
              active={summary.dynasty.id === activeId}
              onNotice={setNotice}
            />
          ))}
        </ul>
      )}
    </ReadingWidth>
  );
}

function NoDynasties() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Trophy className="size-5 text-primary" />
          No dynasties yet
        </CardTitle>
        <CardDescription>
          Start a dynasty with your coach and their first job. All 136 FBS teams are added for you.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild>
          <Link to="/dynasties/new">
            <Plus />
            Start a dynasty
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

/** "Head coach at Maryland since 2026". */
function jobLine(summary: DynastySummary): string {
  const job = summary.currentJob;
  if (!job) return "No current job";
  return `${coachRoleLabel(job.role)} at ${job.team.schoolName} since ${job.sinceYear}`;
}

function seasonsLine(summary: DynastySummary): string {
  const { seasonCount, dynasty, latestSeasonYear } = summary;
  if (seasonCount === 0) return "No seasons yet";
  if (latestSeasonYear === null || latestSeasonYear === dynasty.startYear) {
    return `${plural(seasonCount, "season")} (${dynasty.startYear})`;
  }
  return `${plural(seasonCount, "season")} (${dynasty.startYear}–${latestSeasonYear})`;
}

type Mode = "view" | "edit" | "confirm-delete";

function DynastyCard({
  summary,
  active,
  onNotice,
}: {
  summary: DynastySummary;
  active: boolean;
  onNotice: (notice: Notice | null) => void;
}) {
  const { select, update, remove } = useDynastyStore();
  const { dynasty, coach } = summary;
  const [mode, setMode] = useState<Mode>("view");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(dynasty.name);
  const [gameTitle, setGameTitle] = useState(dynasty.gameTitle);
  const [errors, setErrors] = useState<{ name?: string; gameTitle?: string }>({});

  async function run(work: () => Promise<string | null>) {
    setBusy(true);
    onNotice(null);
    try {
      const text = await work();
      if (text) onNotice({ tone: "success", text });
      return true;
    } catch (error) {
      onNotice({ tone: "error", text: (error as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setErrors({ name: "Enter a dynasty name." });
      return;
    }
    setBusy(true);
    try {
      await update(dynasty.id, { name, gameTitle: gameTitle.trim() || null, startYear: dynasty.startYear });
      setMode("view");
      setErrors({});
    } catch (error) {
      const field = error instanceof CommandError ? error.field : undefined;
      if (field === "name" || field === "gameTitle") setErrors({ [field]: (error as Error).message });
      else onNotice({ tone: "error", text: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  function cancelEdit() {
    setName(dynasty.name);
    setGameTitle(dynasty.gameTitle);
    setErrors({});
    setMode("view");
  }

  return (
    <li>
      <Card className={active ? "border-primary/60" : undefined}>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
            {dynasty.name}
            {active && <Badge>Active</Badge>}
            <Badge variant="secondary">{dynasty.gameTitle}</Badge>
          </CardTitle>
          <CardDescription>
            {coach ? `Coach ${coach.firstName} ${coach.lastName}` : "No coach"} · {jobLine(summary)} ·{" "}
            {seasonsLine(summary)}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {mode === "view" && (
            <div className="flex flex-wrap gap-2">
              {!active && (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await select(dynasty.id);
                      return `Switched to ${dynasty.name}.`;
                    })
                  }
                >
                  Switch to this dynasty
                </Button>
              )}
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setMode("edit")}>
                Rename
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setMode("confirm-delete")}>
                Delete
              </Button>
            </div>
          )}

          {mode === "edit" && (
            <form onSubmit={save} noValidate aria-label={`Rename ${dynasty.name}`} className="grid gap-4 sm:grid-cols-2">
              <Field label="Dynasty name" error={errors.name}>
                <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
              </Field>
              <Field label="Game" error={errors.gameTitle}>
                <Input value={gameTitle} onChange={(e) => setGameTitle(e.target.value)} maxLength={100} />
              </Field>
              <div className="flex gap-2 sm:col-span-2">
                <Button type="submit" size="sm" disabled={busy}>
                  Save
                </Button>
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={cancelEdit}>
                  Cancel
                </Button>
              </div>
            </form>
          )}

          {mode === "confirm-delete" && (
            <div role="group" aria-label="Confirm" className="flex flex-wrap items-center gap-3 rounded-md bg-muted p-3 text-sm">
              <p className="flex-1">
                Delete <strong>{dynasty.name}</strong> and everything in it: seasons, games, players, and stats? This
                cannot be undone, except by restoring a backup from Settings.
              </p>
              <Button
                size="sm"
                variant="destructive"
                disabled={busy}
                onClick={async () => {
                  const ok = await run(async () => {
                    await remove(dynasty.id);
                    return `Deleted ${dynasty.name}.`;
                  });
                  if (!ok) setMode("view");
                }}
              >
                Yes, delete
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setMode("view")}>
                Cancel
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </li>
  );
}
