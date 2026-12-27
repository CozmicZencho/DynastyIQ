import { useMemo, useState, type FormEvent } from "react";
import { TriangleAlert } from "lucide-react";

import { ScreenshotReader, summaryText } from "@/components/ScreenshotReader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { WEEK_15 } from "@/lib/calendar";
import { confidenceText, isFairlySure } from "@/lib/confidence";
import { READ_CLASSES } from "@/lib/readMarks";
import { cn } from "@/lib/utils";
import { readScheduleScreenshots } from "@/services/recognition";
import { saveSchedule } from "@/services/schedule";
import { CommandError } from "@/services/tauri";
import { useUiStore } from "@/stores/uiStore";
import type { Team } from "@/types/dynasty";
import type { RecognizedSchedule } from "@/types/recognition";
import type { GamePhase, Location, Schedule, ScheduleRowInput, ScheduleWeek } from "@/types/schedule";

import { applyScheduleRead, type ReadField, type WeekMarks } from "./scheduleRead";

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

/**
 * What saving the grid would throw away, one line per week: removing a game with statistics deletes its box score,
 * and a new final score clears quarter scores that no longer add up. Fixing an opponent loses nothing.
 */
function discardLines(drafts: Draft[], weeks: ScheduleWeek[]): string[] {
  const lines: string[] = [];
  for (const [i, draft] of drafts.entries()) {
    const week = weeks[i];
    const game = week?.game;
    if (!game) continue;
    if (draft.opponentId === "") {
      if (game.hasStats) lines.push(`${week.label}: the game against ${game.opponent.schoolName} is removed, with its box score and player stats.`);
      continue;
    }
    const score = (value: string) => (value.trim() === "" ? null : Number(value.trim()));
    const changed = score(draft.teamScore) !== game.teamScore || score(draft.opponentScore) !== game.opponentScore;
    if (changed && game.hasPeriodScores) {
      lines.push(`${week.label}: the new final score clears the quarter-by-quarter scores, which no longer add up.`);
    }
  }
  return lines;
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
  importOpen = true,
  onImportOpenChange,
}: {
  schedule: Schedule;
  team: Team;
  teams: Team[];
  onSaved: (schedule: Schedule) => void;
  onCancel: () => void;
  /** Whether the screenshot reader is shown; the page's Import button opens it. */
  importOpen?: boolean;
  onImportOpenChange?: (open: boolean) => void;
}) {
  const showRanks = useUiStore((state) => state.showScheduleRanks);
  const setShowRanks = useUiStore((state) => state.setShowScheduleRanks);
  const [drafts, setDrafts] = useState<Draft[]>(() => schedule.weeks.map(toDraft));
  const [error, setError] = useState<RowError | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** Set when saving would throw away recorded data, until the user confirms or goes back. */
  const [confirming, setConfirming] = useState<{ rows: ScheduleRowInput[]; lines: string[] } | null>(null);
  /** What was read from schedule screenshots, by week, shown until the schedule is saved. */
  const [marks, setMarks] = useState<Map<number, WeekMarks>>(new Map());
  const [hasWeek15, setHasWeek15] = useState(schedule.season.hasWeek15);
  /** Set when the screenshots settled whether the season has a Week 15. */
  const [week15Read, setWeek15Read] = useState(false);
  const groups = useMemo(() => opponentGroups(teams, team.id), [teams, team.id]);
  const statsWeeks = new Set(schedule.weeks.filter((w) => w.game?.hasStats).map((w) => w.week));

  function change(week: number, field: DraftField, value: string | boolean) {
    setDrafts((rows) => rows.map((row) => (row.week === week ? { ...row, [field]: value } : row)));
    if (error?.week === week) setError(null);
    setConfirming(null);
  }

  function applyRead(read: RecognizedSchedule) {
    const applied = applyScheduleRead(drafts, schedule.weeks, read);
    setDrafts(applied.drafts);
    setMarks(applied.marks);
    setError(null);
    setConfirming(null);
    if (read.hasWeek15 !== null) {
      setHasWeek15(read.hasWeek15);
      setWeek15Read(true);
    }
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
    const lines = discardLines(drafts, schedule.weeks);
    if (lines.length > 0) {
      setConfirming({ rows, lines });
      return;
    }
    await send(rows, false);
  }

  async function send(rows: ScheduleRowInput[], discard: boolean) {
    setSaving(true);
    try {
      onSaved(await saveSchedule(schedule.season.id, rows, hasWeek15, discard));
      setMarks(new Map());
      setWeek15Read(false);
      setConfirming(null);
    } catch (e) {
      setConfirming(null);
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
      <ScreenshotReader
        open={importOpen}
        onOpenChange={onImportOpenChange}
        description="Add the screenshots of your team's schedule screen (scroll down for the second one), then read them to fill in the grid below. Check the rows, then save; nothing is saved until you do. Screenshots are read on this computer and never kept."
        read={(files) => readScheduleScreenshots(schedule.season.id, files)}
        onRead={applyRead}
        summary={(read) => <ScheduleReadSummary read={read} />}
      />

      <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
        <p className="flex-1">
          Leave the opponent empty for a bye. Scores are optional: a game without them has not been played yet.
        </p>
        <label
          className={cn("flex items-center gap-2 rounded px-1", READ_CLASSES)}
          data-read={week15Read || undefined}
          title={
            week15Read
              ? hasWeek15
                ? "The screenshots show a Week 15."
                : "The screenshots reach the conference championship without a Week 15, so this year skips it."
              : "Some years of the game go from Week 14 straight to the conference championships."
          }
        >
          <input
            type="checkbox"
            className="accent-primary"
            checked={hasWeek15}
            onChange={(e) => setHasWeek15(e.target.checked)}
          />
          Week 15
        </label>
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
              // A season that skips Week 15 hides the row, unless it still has a game to clear.
              if (draft.week === WEEK_15 && !hasWeek15 && draft.opponentId === "") return null;
              const rowError = error?.week === draft.week ? error : null;
              return (
                <EditorRow
                  key={draft.week}
                  draft={draft}
                  week={week}
                  teamName={team.abbreviation ?? team.schoolName}
                  groups={groups}
                  showRanks={showRanks}
                  hasStats={statsWeeks.has(draft.week)}
                  error={rowError}
                  marks={marks.get(draft.week)}
                  columns={showRanks ? 6 : 5}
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

      {confirming ? (
        <Card role="group" aria-label="Confirm schedule changes" className="gap-3 border-destructive/50 px-5 py-4">
          <p className="flex gap-2 text-sm font-medium">
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
            Saving these changes deletes recorded data that can't be brought back:
          </p>
          <ul className="ml-6 list-disc space-y-1 text-sm text-muted-foreground">
            {confirming.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <div className="flex gap-3">
            <Button type="button" variant="destructive" disabled={saving} onClick={() => send(confirming.rows, true)}>
              {saving ? "Saving…" : "Save anyway"}
            </Button>
            <Button type="button" variant="outline" disabled={saving} onClick={() => setConfirming(null)}>
              Keep editing
            </Button>
          </div>
        </Card>
      ) : (
        <div className="flex gap-3">
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : "Save schedule"}
          </Button>
          <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
        </div>
      )}
    </form>
  );
}

function EditorRow({
  draft,
  week,
  teamName,
  groups,
  showRanks,
  hasStats,
  error,
  marks,
  columns,
  onChange,
}: {
  draft: Draft;
  week: ScheduleWeek;
  teamName: string;
  groups: [string, Team[]][];
  showRanks: boolean;
  /** The game has statistics; they move with it if its opponent is changed. */
  hasStats: boolean;
  error: RowError | null;
  /** What was read from screenshots for this week. */
  marks: WeekMarks | undefined;
  columns: number;
  onChange: (field: DraftField, value: string | boolean) => void;
}) {
  /** The `data-*` marks and tooltip for a field filled from a screenshot. */
  const read = (field: ReadField) => {
    if (!marks) return {};
    const flagged = marks.flagged.has(field);
    const confidence = marks.confidence[field];
    return {
      "data-read": marks.filled.has(field) ? "true" : undefined,
      "data-flagged": flagged ? "true" : undefined,
      "data-unsure": !flagged && marks.filled.has(field) && isFairlySure(confidence) ? "true" : undefined,
      title: marks.filled.has(field) ? confidenceText(confidence) : undefined,
    };
  };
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
      {...(field === "teamScore" || field === "opponentScore" ? read("score") : {})}
      {...props}
      className={cn("h-8", READ_CLASSES, props.className)}
    />
  );

  return (
    <>
      <tr className={cn(week.kind !== "regular_season" && "bg-muted/30", error && "bg-destructive/10")}>
        <th scope="row" className="w-24 px-2 py-2 text-left leading-tight font-medium">
          {label}
        </th>
        <td className="px-2 py-2">
          <NativeSelect
            aria-label={`${label} opponent`}
            aria-invalid={invalid("opponentId")}
            className={cn("h-8 w-40", READ_CLASSES)}
            {...read("opponentId")}
            value={draft.opponentId}
            title={
              read("opponentId").title ??
              (hasStats ? "This game has statistics. Picking another opponent keeps them with the game." : undefined)
            }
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
            className={cn("h-8 w-28", READ_CLASSES)}
            {...read("location")}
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
      {marks && marks.notes.length > 0 && (
        <tr className="border-t-0">
          <td colSpan={columns} className="px-2 pb-2">
            <ul aria-label={`${label} notes`} className="grid gap-0.5 text-xs text-warning">
              {marks.notes.map((note) => (
                <li key={note} className="flex gap-1.5">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  {note}
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}

/** What the schedule screenshots gave, under the drop area. */
function ScheduleReadSummary({ read }: { read: RecognizedSchedule }) {
  const games = read.weeks.filter((w) => !w.bye).length;
  const counts = `${read.weeks.length === 1 ? "1 week" : `${read.weeks.length} weeks`} read (${games === 1 ? "1 game" : `${games} games`})`;
  return (
    <div className="grid gap-3 text-sm">
      <ul aria-label="Screenshots read" className="grid gap-1">
        {read.screens.map((screen, i) => (
          <li key={`${i}-${screen.name}`} className="flex flex-wrap gap-x-2">
            <span className="font-medium">{screen.name}:</span>
            <span className={cn(screen.problem && "text-warning")}>{screen.problem ?? "Schedule"}</span>
            {!screen.problem && screen.summary && (
              <span className="text-muted-foreground">· {summaryText(screen.summary)}</span>
            )}
          </li>
        ))}
      </ul>
      {read.weeks.length > 0 ? (
        <p>
          {counts}. Values read from the screenshots are tinted gold in the grid below. A dashed amber outline marks a
          value the reader was less sure of, and a solid one a value to look at closely. Check them against the
          screenshots, then save.
          {read.hasWeek15 === false &&
            " The screenshots reach the conference championship without a Week 15, so this season skips that week and it is hidden."}
        </p>
      ) : (
        <p>No schedule screenshot was read, so nothing was filled in.</p>
      )}
      {[read.teamNote, ...read.issues]
        .filter((note): note is string => Boolean(note))
        .map((note) => (
          <p key={note} className="flex gap-2 text-warning">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
            {note}
          </p>
        ))}
    </div>
  );
}
