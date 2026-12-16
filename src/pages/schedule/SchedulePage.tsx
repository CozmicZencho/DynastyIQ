import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { CalendarDays, ChevronsRight, ClipboardList, Pencil, Plus, Trash2 } from "lucide-react";

import { ImportButton } from "@/components/ImportButton";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, NativeSelect } from "@/components/ui/input";
import { weekShown } from "@/lib/calendar";
import { coachRoleLabel } from "@/lib/format";
import { advanceSeason } from "@/services/career";
import { getSchedule, listSeasons, listTeams } from "@/services/schedule";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { Team } from "@/types/dynasty";
import type { Schedule, ScheduleWeek, Season } from "@/types/schedule";

import { DeleteSeason } from "./DeleteSeason";
import { ScheduleEditor } from "./ScheduleEditor";
import { locationPrefix, opponentName, ResultCell } from "./gameParts";

type Load<T> = { status: "loading" } | { status: "ready"; data: T } | { status: "error"; message: string };

export function SchedulePage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const reloadDynasties = useDynastyStore((state) => state.load);
  const dynastyId = active?.dynasty.id ?? null;
  // A new job can add a season, so the list is reloaded when the count changes.
  const seasonCount = active?.seasonCount ?? 0;

  const [seasons, setSeasons] = useState<Season[] | null>(null);
  const [seasonId, setSeasonId] = useState<number | null>(null);
  const [schedule, setSchedule] = useState<Load<Schedule>>({ status: "loading" });
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [editing, setEditing] = useState(false);
  // The screenshot reader lives in the editor, so importing opens the editor too.
  const [importOpen, setImportOpen] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [advanceError, setAdvanceError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (dynastyId === null) return;
    setEditing(false);
    setImportOpen(false);
    setDeleting(false);
    listSeasons(dynastyId)
      .then((list) => {
        setSeasons(list);
        setSeasonId(list[list.length - 1]?.id ?? null);
      })
      .catch((error: Error) => setSchedule({ status: "error", message: error.message }));
  }, [dynastyId, seasonCount]);

  useEffect(() => {
    if (dynastyId === null) return;
    setTeams(null);
    listTeams(dynastyId)
      .then(setTeams)
      .catch(() => setTeams([]));
  }, [dynastyId]);

  const load = useCallback(async (id: number) => {
    setSchedule({ status: "loading" });
    try {
      setSchedule({ status: "ready", data: await getSchedule(id) });
    } catch (error) {
      setSchedule({ status: "error", message: (error as Error).message });
    }
  }, []);

  useEffect(() => {
    if (seasonId !== null) void load(seasonId);
  }, [seasonId, load]);

  if (!active) {
    return (
      <>
        <PageHeader title="Schedule" description="Your team's games, week by week." />
        {dynastyStatus !== "loading" && <NoDynasty />}
      </>
    );
  }

  const data = schedule.status === "ready" ? schedule.data : null;
  const latest = seasons?.[seasons.length - 1] ?? null;
  const viewingLatest = latest !== null && latest.id === seasonId;

  async function advance() {
    if (dynastyId === null) return;
    setAdvancing(true);
    setAdvanceError(null);
    setNotice(null);
    try {
      await advanceSeason(dynastyId);
      // Reloading the dynasty changes the season count, which reloads the seasons and opens the new one.
      await reloadDynasties();
    } catch (error) {
      setAdvanceError((error as Error).message);
    } finally {
      setAdvancing(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Schedule"
        description={data ? scheduleDescription(data) : "Your team's games, week by week."}
        actions={
          <>
            {data?.team && (
              <ImportButton
                open={editing && importOpen}
                onClick={() => {
                  if (!editing) {
                    setEditing(true);
                    setImportOpen(true);
                  } else setImportOpen(!importOpen);
                }}
              />
            )}
            {!editing && !deleting && data?.team && (
              <Button variant="outline" onClick={() => setEditing(true)} disabled={!teams}>
                <Pencil />
                Edit schedule
              </Button>
            )}
            {!editing && !deleting && viewingLatest && seasons && seasons.length > 1 && (
              <Button
                variant="ghost"
                onClick={() => {
                  setNotice(null);
                  setDeleting(true);
                }}
              >
                <Trash2 />
                Delete {latest.year}
              </Button>
            )}
            {!editing && viewingLatest && (
              <Button onClick={advance} disabled={advancing || deleting}>
                <ChevronsRight />
                Advance to {latest.year + 1}
              </Button>
            )}
          </>
        }
      />
      {advanceError && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {advanceError}
        </p>
      )}

      {notice && (
        <p role="status" className="mb-4 text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      {deleting && latest && viewingLatest && (
        <DeleteSeason
          season={latest}
          onCancel={() => setDeleting(false)}
          onDeleted={(deleted) => {
            setDeleting(false);
            setNotice(
              [`Deleted the ${deleted.season.year} season.`, ...deleted.jobChanges].join(" "),
            );
            // The season count drops, which reloads the seasons and opens the new latest one.
            void reloadDynasties();
          }}
        />
      )}

      {seasons && seasons.length > 1 && (
        <div className="mb-6 flex items-center gap-3">
          <Label htmlFor="season-picker">Season</Label>
          <NativeSelect
            id="season-picker"
            className="w-40"
            value={seasonId ?? ""}
            disabled={editing || deleting}
            onChange={(event) => setSeasonId(Number(event.target.value))}
          >
            {seasons.map((season) => (
              <option key={season.id} value={season.id}>
                {season.year}
              </option>
            ))}
          </NativeSelect>
        </div>
      )}

      {schedule.status === "loading" && <p className="text-sm text-muted-foreground">Loading…</p>}
      {schedule.status === "error" && (
        <p role="alert" className="text-sm text-muted-foreground">
          {schedule.message}
        </p>
      )}
      {data && !data.team && (
        <p className="text-sm text-muted-foreground">Your coach had no job in {data.season.year}, so there is no schedule.</p>
      )}
      {data?.team && editing && teams && (
        <ScheduleEditor
          schedule={data}
          team={data.team}
          teams={teams}
          importOpen={importOpen}
          onImportOpenChange={setImportOpen}
          onSaved={(saved) => {
            setSchedule({ status: "ready", data: saved });
            setEditing(false);
            setImportOpen(false);
            void reloadDynasties();
          }}
          onCancel={() => {
            setEditing(false);
            setImportOpen(false);
          }}
        />
      )}
      {data?.team && !editing && <ScheduleView schedule={data} onEdit={() => setEditing(true)} />}
    </>
  );
}

function NoDynasty() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarDays className="size-5 text-primary" />
          No dynasty yet
        </CardTitle>
        <CardDescription>Start a dynasty to build your team's schedule.</CardDescription>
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

/** "2026 · Maryland · Head coach · 2–1 (1–0 conference)". */
function scheduleDescription(schedule: Schedule): string {
  const parts = [String(schedule.season.year)];
  if (schedule.team) parts.push(schedule.team.schoolName);
  if (schedule.role) parts.push(coachRoleLabel(schedule.role));
  // Games after a firing are shown but not counted.
  const games = schedule.weeks.flatMap((w) => (w.game?.coached ? [w.game] : []));
  if (games.some((g) => g.outcome)) {
    const conference = games.filter((g) => g.conferenceGame);
    const confWins = conference.filter((g) => g.outcome === "win").length;
    const confLosses = conference.filter((g) => g.outcome === "loss").length;
    const record = `${schedule.wins}–${schedule.losses}`;
    parts.push(confWins + confLosses > 0 ? `${record} (${confWins}–${confLosses} conference)` : record);
  }
  return parts.join(" · ");
}

function ScheduleView({ schedule, onEdit }: { schedule: Schedule; onEdit: () => void }) {
  // Regular-season weeks without a game are byes; empty postseason weeks are left out, and so is
  // Week 15 in a year that skips it.
  const rows = schedule.weeks.filter(
    (w) => (w.game || w.kind === "regular_season") && weekShown(schedule.season, w.week, w.game !== null),
  );
  const hasGames = schedule.weeks.some((w) => w.game);

  return (
    <Card className="py-0">
      <table className="w-full text-sm">
        <caption className="sr-only">{schedule.season.year} schedule</caption>
        <thead className="border-b text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="px-4 py-3 font-medium">Week</th>
            <th scope="col" className="px-4 py-3 font-medium">Opponent</th>
            <th scope="col" className="px-4 py-3 font-medium">Result</th>
            <th scope="col" className="px-4 py-3">
              <span className="sr-only">Box score</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((week) => (
            <WeekRow key={week.week} week={week} />
          ))}
        </tbody>
      </table>
      {!hasGames && (
        <div className="flex items-center gap-3 border-t px-4 py-4 text-sm text-muted-foreground">
          No games yet.
          <Button size="sm" variant="outline" onClick={onEdit}>
            Add your schedule
          </Button>
        </div>
      )}
    </Card>
  );
}

function WeekRow({ week }: { week: ScheduleWeek }) {
  const game = week.game;
  return (
    <tr
      className={game ? (game.coached ? undefined : "opacity-50") : "text-muted-foreground"}
      title={game && !game.coached ? "You were no longer coaching this team." : undefined}
    >
      <th scope="row" className="px-4 py-2.5 text-left font-medium whitespace-nowrap">
        {week.label}
      </th>
      {game ? (
        <>
          <td className="px-4 py-2.5">
            <span className="flex flex-wrap items-center gap-2">
              <span className="w-5 text-muted-foreground">{locationPrefix(game)}</span>
              <Link to={`/games/${game.id}`} className="font-medium hover:underline">
                {opponentName(game)}
              </Link>
              {game.location === "neutral" && <span className="text-xs text-muted-foreground">(neutral)</span>}
              {game.name && <span className="text-muted-foreground">· {game.name}</span>}
              {game.phase === "playoff" && <Badge>CFP</Badge>}
              {game.conferenceGame && <Badge variant="outline">Conf</Badge>}
            </span>
          </td>
          <td className="px-4 py-2.5">
            <ResultCell game={game} />
          </td>
          <td className="px-4 py-1.5 text-right">
            <Button asChild size="sm" variant="outline">
              <Link to={`/games/${game.id}`} aria-label={`Box Score, ${week.label}`}>
                <ClipboardList />
                Box Score
              </Link>
            </Button>
          </td>
        </>
      ) : (
        <td colSpan={3} className="px-4 py-2.5">
          Bye
        </td>
      )}
    </tr>
  );
}
