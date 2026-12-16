import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { deleteSeason, getSeasonDeletion } from "@/services/career";
import type { SeasonDeletion } from "@/types/career";
import type { Season } from "@/types/schedule";

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** What the season's deletion removes, one line each, leaving out what wasn't recorded. */
export function deletionLines(d: SeasonDeletion): string[] {
  const lines: string[] = [];
  lines.push(
    d.games > 0
      ? `${plural(d.games, "game")} on the schedule, with their box scores and player stats`
      : "The schedule (no games recorded)",
  );
  if (d.rosterPlayers > 0) {
    const removed =
      d.playersRemoved > 0
        ? d.playersRemoved === 1
          ? "; 1 player who appears in no other season is removed from the dynasty"
          : `; ${d.playersRemoved} players who appear in no other season are removed from the dynasty`
        : "";
    lines.push(`The roster of ${plural(d.rosterPlayers, "player")}${removed}`);
  }
  if (d.seasonTotals) lines.push("Team and player season totals");
  if (d.polls > 0) lines.push(plural(d.polls, "Top 25 poll"));
  if (d.playoff) lines.push("The playoff bracket");
  if (d.allAmericans > 0) lines.push(plural(d.allAmericans, "All-American"));
  if (d.scoutedRosters > 0) lines.push(`The scouted rosters of ${plural(d.scoutedRosters, "other team")}`);
  return lines;
}

/**
 * Confirms deleting the dynasty's latest season, listing what goes with it.
 * The backend says why a season can't be deleted (not the latest, or the first).
 */
export function DeleteSeason({
  season,
  onCancel,
  onDeleted,
}: {
  season: Season;
  onCancel: () => void;
  onDeleted: (deleted: SeasonDeletion) => void;
}) {
  const [deletion, setDeletion] = useState<SeasonDeletion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let current = true;
    setDeletion(null);
    setError(null);
    getSeasonDeletion(season.id)
      .then((d) => current && setDeletion(d))
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [season.id]);

  async function confirm() {
    setDeleting(true);
    setError(null);
    try {
      onDeleted(await deleteSeason(season.id));
    } catch (e) {
      setError((e as Error).message);
      setDeleting(false);
    }
  }

  return (
    <Card role="group" aria-label={`Delete ${season.year}`} className="mb-6 border-destructive/50">
      <CardHeader>
        <CardTitle>Delete the {season.year} season?</CardTitle>
        <CardDescription>
          Use this if you advanced too far. Everything recorded in {season.year} is deleted and can't be brought back,
          except from a backup in Settings.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {!deletion && !error && <p className="text-muted-foreground">Checking what {season.year} holds…</p>}
        {deletion && (
          <>
            <div>
              <p className="mb-2 font-medium">This deletes:</p>
              <ul className="list-disc space-y-1 pl-5" aria-label="What is deleted">
                {deletionLines(deletion).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            {deletion.jobChanges.length > 0 && (
              <div>
                <p className="mb-2 font-medium">Your coach's jobs:</p>
                <ul className="list-disc space-y-1 pl-5" aria-label="Job changes">
                  {deletion.jobChanges.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="text-muted-foreground">Earlier seasons are not changed.</p>
          </>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {deletion && (
            <Button variant="destructive" onClick={confirm} disabled={deleting}>
              <Trash2 />
              Delete {season.year}
            </Button>
          )}
          <Button variant="outline" onClick={onCancel} disabled={deleting}>
            Cancel
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
