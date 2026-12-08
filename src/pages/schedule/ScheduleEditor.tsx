import { useMemo, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { saveSchedule } from "@/services/schedule";
import { CommandError } from "@/services/tauri";
import { useUiStore } from "@/stores/uiStore";
import type { Team } from "@/types/dynasty";
import type { GamePhase, Location, Schedule, ScheduleRowInput, ScheduleWeek } from "@/types/schedule";

/** One row of the grid, as typed. Numbers stay text until the grid is saved. */
interface Draft {
  week: number;
  opponentId: string;
  location: Location;
  phase: GamePhase;
  name: string;
  teamRank: string;
  opponentRank: string;
  teamScore: string;
  opponentScore: string;
  simulated: boolean;
}

type DraftField = Exclude<keyof Draft, "week">;

function toDraft(week: ScheduleWeek): Draft {
  const game = week.game;
  const text = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(value));
  return {
    week: week.week,
    opponentId: game ? String(game.opponent.id) : "",
    location: game?.location ?? (week.kind === "regular_season" ? "home" : "neutral"),
    phase: game?.phase ?? (week.kind === "bowl" ? "bowl" : "regular_season"),
    name: game?.name ?? "",
    teamRank: text(game?.teamRank),
    opponentRank: text(game?.opponentRank),
    teamScore: text(game?.teamScore),
    opponentScore: text(game?.opponentScore),
    simulated: game?.simulated ?? false,
  };
}

const wholeNumber = /^\d+$/;

/** Turns a row into what the backend expects, or names the first problem the browser can see. */
function toInput(draft: Draft, label: string): { row: ScheduleRowInput } | { field: string; message: string } {
  const number = (value: string) => (value.trim() === "" ? null : Number(value.trim()));
  for (const field of ["teamRank", "opponentRank", "teamScore", "opponentScore"] as const) {
    const value = draft[field].trim();
    if (value !== "" && !wholeNumber.test(value)) {
      return { field, message: `${label}: ${field.endsWith("Rank") ? "ranks" : "scores"} must be whole numbers.` };
    }
  }
  return {
    row: {
      week: draft.week,
      opponentId: draft.opponentId ? Number(draft.opponentId) : null,
      location: draft.location,
      phase: draft.phase,
      name: draft.name.trim() || null,
      teamRank: number(draft.teamRank),
      opponentRank: number(draft.opponentRank),
      teamScore: number(draft.teamScore),
      opponentScore: number(draft.opponentScore),
      simulated: draft.simulated,
    },
  };
}

/** Opponents grouped by conference, FCS first, leaving out the coach's own team. */
function opponentGroups(teams: Team[], ownId: number): [string, Team[]][] {
  const groups = new Map<string, Team[]>();
  for (const team of teams) {
    if (team.id === ownId) continue;
    const key = team.fcs ? "FCS" : (team.conference ?? "Other");
    groups.set(key, [...(groups.get(key) ?? []), team]);
  }
  return [...groups].sort(([a], [b]) => (a === "FCS" ? -1 : b === "FCS" ? 1 : a.localeCompare(b)));
}

interface RowError {
  week: number;
  field: string;
  message: string;
}

export function ScheduleEditor({
  schedule,
  team,
  teams,
  onSaved,
  onCancel,
}: {
  schedule: Schedule;
  team: Team;
  teams: Team[];
  onSaved: (schedule: Schedule) => void;
  onCancel: () => void;
}) {
  const showRanks = useUiStore((state) => state.showScheduleRanks);
  const setShowRanks = useUiStore((state) => state.setShowScheduleRanks);
  const [drafts, setDrafts] = useState<Draft[]>(() => schedule.weeks.map(toDraft));
  const [error, setError] = useState<RowError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const groups = useMemo(() => opponentGroups(teams, team.id), [teams, team.id]);
  const statsWeeks = new Set(schedule.weeks.filter((w) => w.game?.hasStats).map((w) => w.week));

  function change(week: number, field: DraftField, value: string | boolean) {
    setDrafts((rows) => rows.map((row) => (row.week === week ? { ...row, [field]: value } : row)));
    if (error?.week === week) setError(null);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const rows: ScheduleRowInput[] = [];
    for (const [i, draft] of drafts.entries()) {
      const result = toInput(draft, schedule.weeks[i].label);
      if ("field" in result) {
        setError({ week: draft.week, field: result.field, message: result.message });
        return;
      }
      rows.push(result.row);
    }
    setSaving(true);
    try {
      onSaved(await saveSchedule(schedule.season.id, rows));
    } catch (e) {
      // Backend fields look like "week3.teamScore".
      const match = e instanceof CommandError ? /^week(\d+)\.(\w+)$/.exec(e.field ?? "") : null;
      if (match) setError({ week: Number(match[1]), field: match[2], message: (e as Error).message });
      else setFormError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate aria-label="Edit schedule" className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
        <p className="flex-1">
          Leave the opponent empty for a bye. Scores are optional: a game without them has not been played yet.
        </p>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="accent-primary"
            checked={showRanks}
            onChange={(e) => setShowRanks(e.target.checked)}
          />
          Show ranks
        </label>
      </div>

      <Card className="overflow-x-auto py-0">
        <table className="w-full text-sm">
          <caption className="sr-only">{schedule.season.year} schedule</caption>
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-2 py-3 font-medium">Week</th>
              <th scope="col" className="px-2 py-3 font-medium">Opponent</th>
              <th scope="col" className="px-2 py-3 font-medium">Site</th>
              <th scope="col" className="px-2 py-3 font-medium">Game</th>
              {showRanks && (
                <th scope="col" className="px-2 py-3 font-medium">
                  Ranks
                </th>
              )}
              <th scope="col" className="px-2 py-3 font-medium">
                Score
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {drafts.map((draft, i) => {
              const week = schedule.weeks[i];
              const rowError = error?.week === draft.week ? error : null;
              return (
                <EditorRow
                  key={draft.week}
                  draft={draft}
                  week={week}
                  teamName={team.abbreviation ?? team.schoolName}
                  groups={groups}
                  showRanks={showRanks}
                  locked={statsWeeks.has(draft.week)}
                  error={rowError}
                  onChange={(field, value) => change(draft.week, field, value)}
                />
              );
            })}
          </tbody>
        </table>
      </Card>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error.message}
        </p>
      )}
      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}

      <div className="flex gap-3">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save schedule"}
        </Button>
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function EditorRow({
  draft,
  week,
  teamName,
  groups,
  showRanks,
  locked,
  error,
  onChange,
}: {
  draft: Draft;
  week: ScheduleWeek;
  teamName: string;
  groups: [string, Team[]][];
  showRanks: boolean;
  /** The game has statistics, so its opponent cannot change. */
  locked: boolean;
  error: RowError | null;
  onChange: (field: DraftField, value: string | boolean) => void;
}) {
  const empty = draft.opponentId === "";
  const invalid = (field: string) => (error?.field === field ? true : undefined);
  const label = week.label;
  const text = (field: DraftField, aria: string, props: { className?: string; maxLength?: number; placeholder?: string } = {}) => (
    <Input
      aria-label={`${label} ${aria}`}
      aria-invalid={invalid(field)}
      value={draft[field] as string}
      disabled={empty}
      onChange={(e) => onChange(field, e.target.value)}
      {...props}
      className={cn("h-8", props.className)}
    />
  );

  return (
    <tr className={cn(week.kind !== "regular_season" && "bg-muted/30", error && "bg-destructive/10")}>
      <th scope="row" className="w-24 px-2 py-2 text-left leading-tight font-medium">
        {label}
      </th>
      <td className="px-2 py-2">
        <NativeSelect
          aria-label={`${label} opponent`}
          aria-invalid={invalid("opponentId")}
          className="h-8 w-40"
          value={draft.opponentId}
          disabled={locked}
          title={locked ? "This game has statistics, so its opponent cannot change." : undefined}
          onChange={(e) => onChange("opponentId", e.target.value)}
        >
          <option value="">{week.kind === "regular_season" ? "Bye" : "No game"}</option>
          {groups.map(([conference, teams]) => (
            <optgroup key={conference} label={conference}>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.fcs ? "FCS" : team.schoolName}
                </option>
              ))}
            </optgroup>
          ))}
        </NativeSelect>
      </td>
      <td className="px-2 py-2">
        <NativeSelect
          aria-label={`${label} site`}
          className="h-8 w-28"
          value={draft.location}
          disabled={empty}
          onChange={(e) => onChange("location", e.target.value)}
        >
          <option value="home">Home</option>
          <option value="away">Away</option>
          <option value="neutral">Neutral</option>
        </NativeSelect>
      </td>
      <td className="px-2 py-2">
        <div className="flex gap-1.5">
          {week.kind === "bowl" && (
            <NativeSelect
              aria-label={`${label} game type`}
              className="h-8 w-24"
              value={draft.phase}
              disabled={empty}
              onChange={(e) => onChange("phase", e.target.value)}
            >
              <option value="bowl">Bowl</option>
              <option value="playoff">CFP</option>
            </NativeSelect>
          )}
          {text("name", "game name", {
            className: week.kind === "bowl" ? "w-24" : "w-36",
            maxLength: 100,
            placeholder: week.kind === "regular_season" ? "Rivalry or trophy" : "Bowl name",
          })}
        </div>
      </td>
      {showRanks && (
        <td className="px-2 py-2">
          <div className="flex items-center gap-1.5">
            {text("teamRank", "your rank", { className: "w-11", maxLength: 2, placeholder: "#" })}
            <span className="text-muted-foreground">v</span>
            {text("opponentRank", "opponent rank", { className: "w-11", maxLength: 2, placeholder: "#" })}
          </div>
        </td>
      )}
      <td className="px-2 py-2">
        <div className="flex items-center gap-1.5">
          {text("teamScore", `${teamName} score`, { className: "w-11", maxLength: 3 })}
          <span className="text-muted-foreground">–</span>
          {text("opponentScore", "opponent score", { className: "w-11", maxLength: 3 })}
          <label
            title="The CPU simulated this game instead of you playing it"
            className={cn("ml-2 flex items-center gap-1 text-xs text-muted-foreground", empty && "opacity-50")}
          >
            <input
              type="checkbox"
              aria-label={`${label} simulated`}
              className="accent-primary"
              checked={draft.simulated}
              disabled={empty}
              onChange={(e) => onChange("simulated", e.target.checked)}
            />
            Sim
          </label>
        </div>
      </td>
    </tr>
  );
}
