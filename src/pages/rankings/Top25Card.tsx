import { useEffect, useMemo, useState } from "react";

import { TeamSelect } from "@/components/TeamSelect";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, NativeSelect } from "@/components/ui/input";
import { pollLabel } from "@/lib/format";
import { deletePollRelease, savePollRelease } from "@/services/rankings";
import type { Team } from "@/types/dynasty";
import type { Poll, PollEntry, SeasonRankings } from "@/types/rankings";
import type { CalendarWeek } from "@/types/schedule";

/** The week select's value for the final poll. */
const FINAL = "final";

function weekKey(week: number | null): string {
  return week === null ? FINAL : String(week);
}

/** "1,625 pts (65)": points and first-place votes read from the game's poll table, when there are any. */
function pointsText(entry: PollEntry | undefined) {
  if (!entry || entry.points == null) return null;
  const votes = entry.firstPlaceVotes ? ` (${entry.firstPlaceVotes})` : "";
  return (
    <span className="w-28 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
      {entry.points.toLocaleString()} pts{votes}
    </span>
  );
}

/** Records a weekly or final Top 25 for one poll. Spots can be left empty. */
export function Top25Card({
  rankings,
  groups,
  calendar,
  onChanged,
}: {
  rankings: SeasonRankings;
  groups: [string, Team[]][];
  calendar: CalendarWeek[];
  onChanged: (rankings: SeasonRankings) => void;
}) {
  const [poll, setPoll] = useState<Poll>(rankings.polls[0]?.poll ?? "ap");
  const tracked = rankings.polls.find((p) => p.poll === poll) ?? rankings.polls[0];
  const recorded = useMemo(
    () => new Set(rankings.releases.filter((r) => r.poll === tracked?.poll).map((r) => weekKey(r.week))),
    [rankings.releases, tracked],
  );
  const [week, setWeek] = useState("0");
  const release = rankings.releases.find((r) => r.poll === tracked?.poll && weekKey(r.week) === week) ?? null;

  const [spots, setSpots] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Show what is recorded whenever the poll or week changes, or after saving.
  useEffect(() => {
    const filled = Array.from({ length: 25 }, () => "");
    for (const entry of release?.entries ?? []) filled[entry.rank - 1] = String(entry.teamId);
    setSpots(filled);
    setError(null);
  }, [release, poll, week]);

  // The poll stays valid when the settings change.
  useEffect(() => {
    if (!rankings.polls.some((p) => p.poll === poll) && rankings.polls[0]) setPoll(rankings.polls[0].poll);
  }, [rankings.polls, poll]);

  if (!tracked) return null;

  const weekName =
    week === FINAL ? "final Top 25" : `${calendar.find((w) => String(w.week) === week)?.label ?? `Week ${week}`} Top 25`;

  async function save() {
    if (!tracked) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    // Points and first-place votes read from the game stay with a team that keeps its spot.
    const kept = (rank: number, teamId: number) => {
      const before = release?.entries.find((e) => e.rank === rank && e.teamId === teamId);
      return { points: before?.points ?? null, firstPlaceVotes: before?.firstPlaceVotes ?? null };
    };
    const entries: PollEntry[] = spots.flatMap((team, i) =>
      team ? [{ rank: i + 1, teamId: Number(team), ...kept(i + 1, Number(team)) }] : [],
    );
    try {
      onChanged(
        await savePollRelease(rankings.season.id, tracked.poll, week === FINAL ? null : Number(week), entries),
      );
      setNotice(`Saved the ${pollLabel(tracked.poll)} ${weekName}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!tracked) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      onChanged(await deletePollRelease(rankings.season.id, tracked.poll, week === FINAL ? null : Number(week)));
      setNotice(`Deleted the ${pollLabel(tracked.poll)} ${weekName}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const half = (from: number, to: number) => (
    <ol className="grid content-start gap-1.5">
      {spots.slice(from, to).map((team, i) => {
        const rank = from + i + 1;
        return (
          <li key={rank} className="flex items-center gap-2">
            <span className="w-7 text-right text-sm text-muted-foreground tabular-nums">{rank}</span>
            <TeamSelect
              groups={groups}
              aria-label={`Rank ${rank}`}
              className="h-8"
              value={team}
              onChange={(e) =>
                setSpots((list) => list.map((value, index) => (index === rank - 1 ? e.target.value : value)))
              }
            />
            {pointsText(release?.entries.find((e) => e.rank === rank && String(e.teamId) === team))}
          </li>
        );
      })}
    </ol>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Top 25s</CardTitle>
        <CardDescription>
          Record any week's Top 25, or only the teams you want to remember. Spots can stay empty.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          {rankings.polls.length > 1 && (
            <div className="grid gap-2">
              <Label htmlFor="top25-poll">Poll</Label>
              <NativeSelect
                id="top25-poll"
                className="w-44"
                value={tracked.poll}
                onChange={(e) => setPoll(e.target.value as Poll)}
              >
                {rankings.polls.map((p) => (
                  <option key={p.poll} value={p.poll}>
                    {pollLabel(p.poll)}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
          <div className="grid gap-2">
            <Label htmlFor="top25-week">Week</Label>
            <NativeSelect id="top25-week" className="w-64" value={week} onChange={(e) => setWeek(e.target.value)}>
              {calendar.map((w) => (
                <option key={w.week} value={w.week}>
                  {w.label}
                  {recorded.has(String(w.week)) ? " · recorded" : ""}
                </option>
              ))}
              {tracked.finalTop25 && (
                <option value={FINAL}>Final{recorded.has(FINAL) ? " · recorded" : ""}</option>
              )}
            </NativeSelect>
          </div>
          {recorded.size > 0 && (
            <p className="pb-2 text-sm text-muted-foreground">
              {recorded.size} recorded in {rankings.season.year}
            </p>
          )}
        </div>

        <div className="grid max-w-5xl gap-x-8 gap-y-1.5 md:grid-cols-2" role="group" aria-label={`${pollLabel(tracked.poll)} ${weekName}`}>
          {half(0, 13)}
          {half(13, 25)}
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {notice && !error && (
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
        )}
        <div className="flex gap-2">
          <Button disabled={saving} onClick={() => void save()}>
            Save Top 25
          </Button>
          {release && (
            <Button variant="outline" disabled={saving} onClick={() => void remove()}>
              Delete this Top 25
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
