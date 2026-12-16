import { useState } from "react";
import { TriangleAlert } from "lucide-react";

import { TeamSelect } from "@/components/TeamSelect";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { confidenceText, isFairlySure } from "@/lib/confidence";
import { POSITIONS } from "@/lib/positions";
import { READ_CLASSES } from "@/lib/readMarks";
import { cn } from "@/lib/utils";
import { CLASSES, type Redshirt } from "@/pages/roster/RosterImport";
import { getScoutedRoster, saveScoutedRoster } from "@/services/scouting";
import { CommandError } from "@/services/tauri";
import type { Team } from "@/types/dynasty";
import type { ClassYear } from "@/types/roster";
import type {
  RecognizedTeamRoster,
  ScoutedPlayer,
  ScoutedRoster,
  ScoutedRosterInput,
  TeamRatings,
} from "@/types/scouting";

/** What the editor starts from: a roster read from screenshots, or one already saved. */
export type EditorSource = { kind: "read"; roster: RecognizedTeamRoster } | { kind: "saved"; roster: ScoutedRoster };

interface Draft {
  include: boolean;
  name: string;
  classYear: string;
  redshirt: Redshirt;
  position: string;
  overall: string;
  /** What the reader gave for this row; null for a saved row. */
  read: { player: ScoutedPlayer; confidence: Record<string, number>; issues: { field: string | null; message: string }[] } | null;
}

type RatingKey = keyof TeamRatings;
const RATINGS: [RatingKey, string][] = [
  ["overall", "OVR"],
  ["offense", "OFF"],
  ["defense", "DEF"],
];

const text = (value: number | null | undefined) => (value == null ? "" : String(value));
const number = (value: string) => (value.trim() === "" ? null : Number(value));

function draftOf(player: ScoutedPlayer, read: Draft["read"]): Draft {
  return {
    include: true,
    name: player.name,
    classYear: player.classYear ?? "",
    redshirt: player.redshirting ? "redshirting" : player.redshirted ? "redshirted" : "none",
    position: player.position ?? "",
    overall: text(player.overall),
    read,
  };
}

function playerOf(d: Draft): ScoutedPlayer {
  return {
    name: d.name.trim(),
    classYear: (d.classYear || null) as ClassYear | null,
    redshirted: d.redshirt === "redshirted",
    redshirting: d.redshirt === "redshirting",
    position: d.position || null,
    overall: number(d.overall),
  };
}

/** "Maryland" for a matched team, else the name the screen showed. */
function title(source: EditorSource): string {
  if (source.roster.team) return source.roster.team.schoolName;
  return source.kind === "read" && source.roster.shownName ? source.roster.shownName : "Team not known";
}

/**
 * One team's roster to check and save: read from screenshots of the game's Rosters screen, or saved before.
 * A read roster adds to what is already saved for the team (a player read again is updated); a saved roster
 * is saved as it is here. Kept apart from your own roster.
 */
export function ScoutedRosterEditor({
  seasonId,
  source,
  teams,
  onSaved,
  onDiscard,
}: {
  seasonId: number;
  source: EditorSource;
  /** Teams to choose from when the screen's team isn't known. */
  teams: [string, Team[]][];
  onSaved: (roster: ScoutedRoster) => void;
  onDiscard: () => void;
}) {
  const [teamId, setTeamId] = useState(source.roster.team ? String(source.roster.team.id) : "");
  const [ratings, setRatings] = useState<Record<RatingKey, string>>({
    overall: text(source.roster.ratings.overall),
    offense: text(source.roster.ratings.offense),
    defense: text(source.roster.ratings.defense),
  });
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    source.kind === "read"
      ? source.roster.players.map((row) => draftOf(row.player, row))
      : source.roster.players.map((p) => draftOf(p, null)),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ row: number | null; field: string | null; message: string } | null>(null);

  const name = title(source);
  const readRatings = source.kind === "read" ? source.roster.ratings : null;
  const ratingsConfidence = source.kind === "read" ? source.roster.ratingsConfidence : {};

  function update(index: number, change: Partial<Draft>) {
    setDrafts((all) => all.map((d, i) => (i === index ? { ...d, ...change } : d)));
  }

  async function save() {
    setError(null);
    if (teamId === "") {
      setError({ row: null, field: "teamId", message: "Choose the team this roster belongs to." });
      return;
    }
    for (const [key, label] of RATINGS) {
      if (ratings[key].trim() !== "" && !Number.isInteger(Number(ratings[key]))) {
        setError({ row: null, field: `ratings.${key}`, message: `Enter the team's ${label} as a whole number.` });
        return;
      }
    }
    const included = drafts.map((d, i) => [d, i] as const).filter(([d]) => d.include);
    for (const [d, i] of included) {
      if (d.overall.trim() !== "" && !Number.isInteger(Number(d.overall))) {
        setError({ row: i, field: "overall", message: "Enter the overall rating as a whole number." });
        return;
      }
    }
    setSaving(true);
    try {
      const id = Number(teamId);
      const input: ScoutedRosterInput = {
        ratings: { overall: number(ratings.overall), offense: number(ratings.offense), defense: number(ratings.defense) },
        players: included.map(([d]) => playerOf(d)),
      };
      if (source.kind === "read") {
        // Screenshots add to the roster already saved: players not read again stay, and a rating not read keeps
        // the saved one.
        const saved = await getScoutedRoster(seasonId, id);
        const names = new Set(input.players.map((p) => p.name.toLowerCase()));
        input.players.push(...saved.players.filter((p) => !names.has(p.name.toLowerCase())));
        for (const [key] of RATINGS) input.ratings[key] ??= saved.ratings[key];
      }
      onSaved(await saveScoutedRoster(seasonId, id, input));
    } catch (e) {
      const field = e instanceof CommandError ? e.field : undefined;
      const match = field?.match(/^players\.(\d+)\.(.+)$/);
      const row = match && Number(match[1]) < included.length ? included[Number(match[1])][1] : null;
      setError({ row, field: match ? match[2] : (field ?? null), message: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  const count = drafts.filter((d) => d.include).length;
  const issues = source.kind === "read" ? source.roster.issues : [];
  return (
    <Card>
      <CardHeader>
        <CardTitle>{source.kind === "read" ? `${name} roster read from screenshots` : `Edit ${name} roster`}</CardTitle>
        <CardDescription>
          {source.kind === "read"
            ? "Values read are tinted gold; dashed or amber outlines mark values to check against the screenshots. Players already saved for this team stay, and a player read again is updated. Untick anyone you don't want to keep. Nothing is saved until you save."
            : "Change or untick players, then save. Unticked players are removed from this roster."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          {(source.kind === "read" || !source.roster.team) && (
            <label className="grid gap-1 text-sm">
              <span className="text-xs text-muted-foreground">Team</span>
              <TeamSelect
                aria-label={`${name} team`}
                groups={teams}
                emptyLabel="Choose…"
                value={teamId}
                data-flagged={teamId === "" || undefined}
                aria-invalid={error?.field === "teamId" || undefined}
                className={cn(READ_CLASSES, "min-w-48")}
                onChange={(e) => setTeamId(e.target.value)}
              />
            </label>
          )}
          {RATINGS.map(([key, label]) => {
            const wasRead = readRatings?.[key] != null;
            const confidence = ratingsConfidence[key];
            return (
              <label key={key} className="grid gap-1 text-sm">
                <span className="text-xs text-muted-foreground">Team {label}</span>
                <Input
                  aria-label={`${name} team ${label}`}
                  inputMode="numeric"
                  value={ratings[key]}
                  data-read={wasRead || undefined}
                  data-unsure={(wasRead && isFairlySure(confidence)) || undefined}
                  title={wasRead ? confidenceText(confidence) : undefined}
                  aria-invalid={error?.field === `ratings.${key}` || undefined}
                  className={cn(READ_CLASSES, "w-20 tabular-nums")}
                  onChange={(e) => setRatings((all) => ({ ...all, [key]: e.target.value }))}
                />
              </label>
            );
          })}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{name} players</caption>
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 pr-2 font-medium">
                  <span className="sr-only">Keep</span>
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">Name</th>
                <th scope="col" className="py-2 pr-3 font-medium">Class</th>
                <th scope="col" className="py-2 pr-3 font-medium">Redshirt</th>
                <th scope="col" className="py-2 pr-3 font-medium">Pos</th>
                <th scope="col" className="py-2 font-medium">OVR</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {drafts.map((draft, i) => (
                <PlayerRow
                  key={i}
                  draft={draft}
                  error={error?.row === i ? error : null}
                  onChange={(change) => update(i, change)}
                />
              ))}
            </tbody>
          </table>
        </div>
        {drafts.length === 0 && <p className="text-sm text-muted-foreground">No players were read.</p>}
        {issues.length > 0 && (
          <ul aria-label={`${name} notes`} className="grid gap-1 text-sm text-warning">
            {issues.map((issue, i) => (
              <li key={i} className="flex gap-2">
                <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                {issue}
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error.message}
          </p>
        )}
        <div className="flex gap-2">
          <Button disabled={saving || (count === 0 && source.kind === "read")} onClick={() => void save()}>
            Save {count === 1 ? "1 player" : `${count} players`}
          </Button>
          <Button variant="outline" disabled={saving} onClick={onDiscard}>
            {source.kind === "read" ? "Discard" : "Cancel"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function PlayerRow({
  draft,
  error,
  onChange,
}: {
  draft: Draft;
  error: { field: string | null; message: string } | null;
  onChange: (change: Partial<Draft>) => void;
}) {
  const who = draft.read?.player.name ?? draft.name;
  const flagged = new Set(draft.read?.issues.map((i) => i.field) ?? []);
  const notes = draft.read?.issues ?? [];
  const marks = (key: string, value: string) => {
    const confidence = draft.read?.confidence[key];
    const read = draft.read ? (draft.read.player as unknown as Record<string, unknown>)[key] : null;
    const wasRead = read !== null && read !== undefined && read !== false && confidence !== undefined;
    return {
      "data-read": wasRead || undefined,
      "data-unsure": (wasRead && !flagged.has(key) && isFairlySure(confidence)) || undefined,
      "data-flagged": flagged.has(key) || undefined,
      "aria-invalid": error?.field === key || undefined,
      title: wasRead ? confidenceText(confidence) : undefined,
      className: cn(READ_CLASSES, !draft.include && "opacity-50"),
      disabled: !draft.include,
      value,
    };
  };
  const positions = draft.position && !POSITIONS.includes(draft.position) ? [draft.position, ...POSITIONS] : POSITIONS;
  return (
    <>
      <tr className="align-top">
        <td className="py-2 pr-2">
          <input
            type="checkbox"
            aria-label={`Keep ${who}`}
            className="mt-2.5 accent-primary"
            checked={draft.include}
            onChange={(e) => onChange({ include: e.target.checked })}
          />
        </td>
        <td className="py-2 pr-3">
          <Input
            aria-label={`${who} name`}
            {...marks("name", draft.name)}
            className={cn(READ_CLASSES, "w-44", !draft.include && "opacity-50")}
            onChange={(e) => onChange({ name: e.target.value })}
          />
        </td>
        <td className="py-2 pr-3">
          <NativeSelect
            aria-label={`${who} class`}
            {...marks("classYear", draft.classYear)}
            onChange={(e) => onChange({ classYear: e.target.value })}
          >
            <option value="">—</option>
            {CLASSES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </NativeSelect>
        </td>
        <td className="py-2 pr-3">
          <NativeSelect
            aria-label={`${who} redshirt`}
            {...marks(draft.redshirt === "redshirting" ? "redshirting" : "redshirted", draft.redshirt)}
            onChange={(e) => onChange({ redshirt: e.target.value as Redshirt })}
          >
            <option value="none">No</option>
            <option value="redshirted">(RS)</option>
            <option value="redshirting">Redshirting</option>
          </NativeSelect>
        </td>
        <td className="py-2 pr-3">
          <NativeSelect
            aria-label={`${who} position`}
            {...marks("position", draft.position)}
            onChange={(e) => onChange({ position: e.target.value })}
          >
            <option value="">—</option>
            {positions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </NativeSelect>
        </td>
        <td className="py-2">
          <Input
            aria-label={`${who} overall`}
            inputMode="numeric"
            {...marks("overall", draft.overall)}
            className={cn(READ_CLASSES, "w-16 tabular-nums", !draft.include && "opacity-50")}
            onChange={(e) => onChange({ overall: e.target.value })}
          />
        </td>
      </tr>
      {(notes.length > 0 || error) && (
        <tr>
          <td />
          <td colSpan={5} className="pb-2">
            <ul aria-label={`${who} notes`} className="grid gap-0.5 text-xs">
              {notes.map((issue, i) => (
                <li key={i} className="text-warning">
                  {issue.message}
                </li>
              ))}
              {error && <li className="text-destructive">{error.message}</li>}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}
