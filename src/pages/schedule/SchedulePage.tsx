import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { CalendarDays, Pencil, Plus } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, NativeSelect } from "@/components/ui/input";
import { coachRoleLabel } from "@/lib/format";
import { getSchedule, listSeasons, listTeams } from "@/services/schedule";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { Team } from "@/types/dynasty";
import type { Schedule, ScheduleGame, ScheduleWeek, Season } from "@/types/schedule";

import { ScheduleEditor } from "./ScheduleEditor";

type Load<T> = { status: "loading" } | { status: "ready"; data: T } | { status: "error"; message: string };

export function SchedulePage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;

  const [seasons, setSeasons] = useState<Season[] | null>(null);
  const [seasonId, setSeasonId] = useState<number | null>(null);
  const [schedule, setSchedule] = useState<Load<Schedule>>({ status: "loading" });
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (dynastyId === null) return;
    setSeasons(null);
    setTeams(null);
    setEditing(false);
    listSeasons(dynastyId)
      .then((list) => {
        setSeasons(list);
        setSeasonId(list[list.length - 1]?.id ?? null);
      })
      .catch((error: Error) => setSchedule({ status: "error", message: error.message }));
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

  return (
    <>
      <PageHeader
        title="Schedule"
        description={data ? scheduleDescription(data) : "Your team's games, week by week."}
        actions={
          data?.team &&
          !editing && (
            <Button onClick={() => setEditing(true)} disabled={!teams}>
              <Pencil />
              Edit schedule
            </Button>
          )
        }
      />

      {seasons && seasons.length > 1 && (
        <div className="mb-6 flex items-center gap-3">
          <Label htmlFor="season-picker">Season</Label>
          <NativeSelect
            id="season-picker"
            className="w-40"
            value={seasonId ?? ""}
            disabled={editing}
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
          onSaved={(saved) => {
            setSchedule({ status: "ready", data: saved });
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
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
  const games = schedule.weeks.flatMap((w) => (w.game ? [w.game] : []));
  if (games.some((g) => g.outcome)) {
    const conference = games.filter((g) => g.conferenceGame);
    const confWins = conference.filter((g) => g.outcome === "win").length;
    const confLosses = conference.filter((g) => g.outcome === "loss").length;
    const record = `${schedule.wins}–${schedule.losses}`;
    parts.push(confWins + confLosses > 0 ? `${record} (${confWins}–${confLosses} conference)` : record);
  }
  return parts.join(" · ");
}

/** "BYU", "#8 Michigan", or "FCS opponent". */
export function opponentName(game: ScheduleGame): string {
  const name = game.opponent.fcs ? "FCS opponent" : game.opponent.schoolName;
  return game.opponentRank ? `#${game.opponentRank} ${name}` : name;
}

function locationPrefix(game: ScheduleGame): string {
  if (game.location === "away") return "@";
  return "vs";
}

function ResultCell({ game }: { game: ScheduleGame }) {
  if (!game.outcome) return <span className="text-muted-foreground">Not played yet</span>;
  const win = game.outcome === "win";
  return (
    <span className="flex items-center gap-2">
      <span className={win ? "font-semibold text-success" : "font-semibold text-destructive"}>{win ? "W" : "L"}</span>
      <span className="tabular-nums">
        {game.teamScore}–{game.opponentScore}
      </span>
      {game.simulated && <Badge variant="secondary">Simulated</Badge>}
    </span>
  );
}

function ScheduleView({ schedule, onEdit }: { schedule: Schedule; onEdit: () => void }) {
  // Regular-season weeks without a game are byes; empty postseason weeks are left out.
  const rows = schedule.weeks.filter((w) => w.game || w.kind === "regular_season");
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
    <tr className={game ? undefined : "text-muted-foreground"}>
      <th scope="row" className="px-4 py-2.5 text-left font-medium whitespace-nowrap">
        {week.label}
      </th>
      {game ? (
        <>
          <td className="px-4 py-2.5">
            <span className="flex flex-wrap items-center gap-2">
              <span className="w-5 text-muted-foreground">{locationPrefix(game)}</span>
              <span className="font-medium">{opponentName(game)}</span>
              {game.location === "neutral" && <span className="text-xs text-muted-foreground">(neutral)</span>}
              {game.name && <span className="text-muted-foreground">· {game.name}</span>}
              {game.phase === "playoff" && <Badge>CFP</Badge>}
              {game.conferenceGame && <Badge variant="outline">Conf</Badge>}
            </span>
          </td>
          <td className="px-4 py-2.5">
            <ResultCell game={game} />
          </td>
        </>
      ) : (
        <td colSpan={2} className="px-4 py-2.5">
          Bye
        </td>
      )}
    </tr>
  );
}
