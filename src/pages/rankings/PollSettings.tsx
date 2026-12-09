import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { pollLabel } from "@/lib/format";
import { setTrackedPolls } from "@/services/rankings";
import type { Poll, TrackedPoll } from "@/types/rankings";

const POLLS: Poll[] = ["ap", "coaches", "cfp"];

/** Which polls the dynasty keeps, and whether each one's full final Top 25 is recorded. */
export function PollSettings({
  dynastyId,
  polls,
  onCancel,
  onSaved,
}: {
  dynastyId: number;
  polls: TrackedPoll[];
  /** Missing when the dynasty keeps no polls, so the settings stay open. */
  onCancel?: () => void;
  onSaved: () => void;
}) {
  const [chosen, setChosen] = useState<Map<Poll, boolean>>(() => new Map(polls.map((p) => [p.poll, p.finalTop25])));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(poll: Poll, on: boolean) {
    setChosen((map) => {
      const next = new Map(map);
      if (on) next.set(poll, false);
      else next.delete(poll);
      return next;
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await setTrackedPolls(
        dynastyId,
        POLLS.filter((p) => chosen.has(p)).map((poll) => ({ poll, finalTop25: chosen.get(poll) ?? false })),
      );
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Poll settings</CardTitle>
        <CardDescription>
          Choose the polls this dynasty keeps, or none. Turning a poll off hides it; anything already recorded is kept.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <fieldset className="grid gap-3">
          <legend className="sr-only">Polls</legend>
          {POLLS.map((poll) => (
            <div key={poll} className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <label className="flex w-40 items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={chosen.has(poll)}
                  onChange={(e) => toggle(poll, e.target.checked)}
                />
                {pollLabel(poll)}
              </label>
              <label className="flex items-center gap-2 text-sm text-muted-foreground has-disabled:opacity-50">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  disabled={!chosen.has(poll)}
                  checked={chosen.get(poll) ?? false}
                  onChange={(e) => setChosen((map) => new Map(map).set(poll, e.target.checked))}
                  aria-label={`Record the full final Top 25 (${pollLabel(poll)})`}
                />
                Record the full final Top 25
              </label>
            </div>
          ))}
        </fieldset>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button disabled={saving} onClick={() => void save()}>
            Save poll settings
          </Button>
          {onCancel && (
            <Button variant="outline" disabled={saving} onClick={onCancel}>
              Cancel
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
