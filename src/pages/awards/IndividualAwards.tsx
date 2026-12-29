import { useEffect, useId, useState } from "react";
import { Pencil, Plus, Trophy, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/input";
import { AWARDS, awardName, winnerName } from "@/lib/playerAwards";
import { getPlayerAwards, savePlayerAwards } from "@/services/awards";
import { getRoster } from "@/services/roster";
import { CommandError } from "@/services/tauri";
import type { SeasonPlayerAwards } from "@/types/awards";
import type { RosterEntry } from "@/types/roster";

/** An award as the form holds it. */
interface Draft {
  key: number;
  award: string;
  /** A player id, or "" until one is chosen. */
  playerId: string;
}

let nextKey = 1;

function rosterName(entry: RosterEntry): string {
  const name = entry.firstName ? `${entry.firstName} ${entry.lastName}` : entry.lastName;
  return entry.position ? `${name} (${entry.position})` : name;
}

/**
 * The season's individual awards (Heisman Trophy and the rest) won by the coach's players, with a form to enter them
 * by hand. Winners are chosen from the season's roster; saving replaces every award saved for the season.
 */
export function IndividualAwards({ seasonId, teamName }: { seasonId: number; teamName: string }) {
  const [saved, setSaved] = useState<SeasonPlayerAwards | null>(null);
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ row: number | null; field: string | null; message: string } | null>(null);
  const id = useId();

  useEffect(() => {
    let current = true;
    setDrafts(null);
    setError(null);
    Promise.all([getPlayerAwards(seasonId), getRoster(seasonId)])
      .then(([awards, season]) => {
        if (!current) return;
        setSaved(awards);
        setRoster(season.players);
        setLoadError(null);
      })
      .catch((e: Error) => current && setLoadError(e.message));
    return () => {
      current = false;
    };
  }, [seasonId]);

  function edit() {
    setError(null);
    const rows = (saved?.awards ?? []).map((a) => ({ key: nextKey++, award: a.award, playerId: String(a.playerId) }));
    setDrafts(rows.length > 0 ? rows : [{ key: nextKey++, award: "", playerId: "" }]);
  }

  function update(index: number, change: Partial<Draft>) {
    setDrafts((all) => all && all.map((d, i) => (i === index ? { ...d, ...change } : d)));
  }

  async function save() {
    if (!drafts) return;
    setError(null);
    for (const [i, d] of drafts.entries()) {
      if (!d.award) return setError({ row: i, field: "award", message: "Choose an award." });
      if (!d.playerId) return setError({ row: i, field: "playerId", message: "Choose the player who won it." });
    }
    setSaving(true);
    try {
      setSaved(
        await savePlayerAwards(
          seasonId,
          drafts.map((d) => ({ award: d.award, playerId: Number(d.playerId) })),
        ),
      );
      setDrafts(null);
    } catch (e) {
      const field = e instanceof CommandError ? e.field : undefined;
      const match = field?.match(/^awards\.(\d+)\.(.+)$/);
      setError({
        row: match ? Number(match[1]) : null,
        field: match ? match[2] : (field ?? null),
        message: (e as Error).message,
      });
    } finally {
      setSaving(false);
    }
  }

  const awards = saved?.awards ?? [];
  const chosen = new Set(drafts?.map((d) => d.award) ?? []);

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="grid gap-1.5">
          <CardTitle>Individual awards</CardTitle>
          <CardDescription>
            The Heisman Trophy and the other national awards {teamName}'s players won this season.
          </CardDescription>
        </div>
        {saved && drafts === null && (
          <Button variant="outline" size="sm" onClick={edit}>
            {awards.length > 0 ? <Pencil /> : <Plus />}
            {awards.length > 0 ? "Edit awards" : "Add awards"}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {loadError && (
          <p role="alert" className="text-sm text-muted-foreground">
            {loadError}
          </p>
        )}

        {saved && drafts === null && awards.length === 0 && (
          <p className="text-sm text-muted-foreground">No individual awards recorded for this season yet.</p>
        )}

        {drafts === null && awards.length > 0 && (
          <ul aria-label="Individual awards won" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {awards.map((a) => (
              <li
                key={a.award}
                className="flex items-center gap-3 rounded-lg px-3 py-2.5"
                style={{ backgroundColor: "color-mix(in srgb, var(--brand) 14%, var(--card))" }}
              >
                <Trophy aria-hidden className="size-5 shrink-0 text-brand" />
                <div className="grid">
                  <span className="text-sm font-semibold">{awardName(a.award)}</span>
                  <span className="text-xs text-muted-foreground">
                    {winnerName(a)}
                    {a.position ? ` · ${a.position}` : ""}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}

        {drafts !== null && (
          <>
            {roster.length === 0 && (
              <p className="text-sm text-warning">
                Winners are chosen from this season's roster, which has no players yet. Add them on the Roster page
                first.
              </p>
            )}
            <table className="w-full max-w-4xl text-sm">
              <caption className="sr-only">Individual awards to save</caption>
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">Award</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Winner</th>
                  <th scope="col" className="py-2 font-medium">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {drafts.map((d, i) => {
                  const rowError = error?.row === i ? error : null;
                  const label = d.award ? awardName(d.award) : `Award ${i + 1}`;
                  return (
                    <tr key={d.key} className="align-top">
                      <td className="py-2 pr-3">
                        <NativeSelect
                          id={`${id}-award-${d.key}`}
                          aria-label={`Award ${i + 1}`}
                          className="min-w-56"
                          value={d.award}
                          aria-invalid={rowError?.field === "award" || undefined}
                          onChange={(e) => update(i, { award: e.target.value })}
                        >
                          <option value="">Choose…</option>
                          {AWARDS.map((a) => (
                            <option key={a.key} value={a.key} disabled={a.key !== d.award && chosen.has(a.key)}>
                              {a.name} · {a.honors}
                            </option>
                          ))}
                        </NativeSelect>
                        {rowError && (
                          <p role="alert" className="mt-1 text-xs text-destructive">
                            {rowError.message}
                          </p>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        <NativeSelect
                          aria-label={`${label} winner`}
                          className="min-w-56"
                          value={d.playerId}
                          aria-invalid={rowError?.field === "playerId" || undefined}
                          onChange={(e) => update(i, { playerId: e.target.value })}
                        >
                          <option value="">Choose a player…</option>
                          {roster.map((entry) => (
                            <option key={entry.playerId} value={entry.playerId}>
                              {rosterName(entry)}
                            </option>
                          ))}
                        </NativeSelect>
                      </td>
                      <td className="py-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${label}`}
                          onClick={() => setDrafts((all) => all && all.filter((_, j) => j !== i))}
                        >
                          <X />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Button
              variant="outline"
              size="sm"
              disabled={drafts.length >= AWARDS.length}
              onClick={() => setDrafts((all) => [...(all ?? []), { key: nextKey++, award: "", playerId: "" }])}
            >
              <Plus />
              Add an award
            </Button>
            {error && error.row === null && (
              <p role="alert" className="text-sm text-destructive">
                {error.message}
              </p>
            )}
            <div className="flex gap-2">
              <Button disabled={saving} onClick={() => void save()}>
                Save awards
              </Button>
              <Button variant="outline" disabled={saving} onClick={() => setDrafts(null)}>
                Cancel
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
