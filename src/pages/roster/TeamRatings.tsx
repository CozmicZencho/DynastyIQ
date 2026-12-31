import { useState } from "react";
import { Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { saveTeamRatings } from "@/services/roster";
import { CommandError } from "@/services/tauri";
import type { SeasonRoster } from "@/types/roster";
import type { TeamRatings } from "@/types/scouting";

export type RatingKey = keyof TeamRatings;

/** The game's order and short names for a team's ratings. */
export const RATINGS: { key: RatingKey; short: string; label: string }[] = [
  { key: "overall", short: "OVR", label: "overall" },
  { key: "offense", short: "OFF", label: "offense" },
  { key: "defense", short: "DEF", label: "defense" },
];

/** "" for a rating not saved, as a form holds it. */
export const ratingText = (value: number | null | undefined) => (value == null ? "" : String(value));

/** A rating typed in a form: null when empty, NaN when it isn't a whole number (checked before saving). */
export function ratingValue(text: string): number | null {
  if (text.trim() === "") return null;
  const value = Number(text);
  return Number.isInteger(value) ? value : Number.NaN;
}

/**
 * The coach's team's overall, offense and defense ratings for the season, as the game's Rosters screen shows them
 * (read with the roster's screenshots, or typed here). Edit sets all three; an empty one is cleared.
 */
export function TeamRatingsCard({ roster, onSaved }: { roster: SeasonRoster; onSaved: (roster: SeasonRoster) => void }) {
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<Record<RatingKey, string>>({ overall: "", offense: "", defense: "" });
  const [error, setError] = useState<{ field: string | null; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const school = roster.team?.schoolName ?? "Team";

  function edit() {
    setValues({
      overall: ratingText(roster.ratings.overall),
      offense: ratingText(roster.ratings.offense),
      defense: ratingText(roster.ratings.defense),
    });
    setError(null);
    setEditing(true);
  }

  async function save() {
    const ratings = {} as TeamRatings;
    for (const { key, label } of RATINGS) {
      const value = ratingValue(values[key]);
      if (Number.isNaN(value)) {
        setError({ field: `ratings.${key}`, message: `Enter the team's ${label} rating as a whole number.` });
        return;
      }
      ratings[key] = value;
    }
    setSaving(true);
    setError(null);
    try {
      onSaved(await saveTeamRatings(roster.season.id, ratings));
      setEditing(false);
    } catch (e) {
      setError({ field: e instanceof CommandError ? (e.field ?? null) : null, message: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="flex flex-row flex-wrap items-center gap-x-8 gap-y-3 px-6 py-4">
      <div>
        <h2 className="text-sm font-medium">Team ratings</h2>
        <p className="text-xs text-muted-foreground">
          {school} in {roster.season.year}, from the game's Rosters screen
        </p>
      </div>
      {editing ? (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          {RATINGS.map(({ key, short }) => (
            <label key={key} className="grid gap-1 text-sm">
              <span className="text-xs text-muted-foreground">{short}</span>
              <Input
                aria-label={`Team ${short}`}
                inputMode="numeric"
                className="w-20 tabular-nums"
                value={values[key]}
                aria-invalid={error?.field === `ratings.${key}` || undefined}
                onChange={(e) => setValues((all) => ({ ...all, [key]: e.target.value }))}
              />
            </label>
          ))}
          <Button type="submit" disabled={saving}>
            Save ratings
          </Button>
          <Button type="button" variant="outline" disabled={saving} onClick={() => setEditing(false)}>
            Cancel
          </Button>
          {error && (
            <p role="alert" className="basis-full text-sm text-destructive">
              {error.message}
            </p>
          )}
        </form>
      ) : (
        <>
          <dl className="flex gap-6" aria-label="Team ratings">
            {RATINGS.map(({ key, short }) => (
              <div key={key} className="text-center">
                <dt className="text-xs font-medium tracking-wide text-muted-foreground">{short}</dt>
                <dd className="text-2xl font-bold tabular-nums">{roster.ratings[key] ?? "–"}</dd>
              </div>
            ))}
          </dl>
          <Button variant="ghost" size="sm" onClick={edit} aria-label="Edit team ratings">
            <Pencil /> Edit
          </Button>
        </>
      )}
    </Card>
  );
}
