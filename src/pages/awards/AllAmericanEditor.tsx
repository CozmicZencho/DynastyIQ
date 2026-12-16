import { useId, useState } from "react";
import { Plus, TriangleAlert, X } from "lucide-react";

import { TeamSelect } from "@/components/TeamSelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { ALL_AMERICAN_TEAMS, listLabel, SCOPES, TEAM_LABELS } from "@/lib/allAmericans";
import { confidenceText, isFairlySure } from "@/lib/confidence";
import { READ_CLASSES } from "@/lib/readMarks";
import { cn } from "@/lib/utils";
import { saveAllAmericanList } from "@/services/awards";
import { CommandError } from "@/services/tauri";
import type {
  AllAmericanList,
  AllAmericanTeam,
  RecognizedAllAmericanList,
  RecognizedAllAmericanRow,
  SeasonAllAmericans,
} from "@/types/awards";
import type { Team } from "@/types/dynasty";
import type { ClassYear } from "@/types/roster";

const CLASSES: ClassYear[] = ["FR", "SO", "JR", "SR"];

/** A row as the form holds it, with what the reader made of it when it was read. */
interface Draft {
  key: number;
  position: string;
  name: string;
  schoolId: string;
  rank: string;
  classYear: string;
  redshirted: boolean;
  read: RecognizedAllAmericanRow | null;
}

let nextKey = 1;

function blank(): Draft {
  return { key: nextKey++, position: "", name: "", schoolId: "", rank: "", classYear: "", redshirted: false, read: null };
}

function fromRead(read: RecognizedAllAmericanRow): Draft {
  const r = read.row;
  return {
    key: nextKey++,
    position: r.position,
    name: r.name,
    schoolId: r.schoolId == null ? "" : String(r.schoolId),
    rank: r.rank == null ? "" : String(r.rank),
    classYear: r.classYear ?? "",
    redshirted: r.redshirted,
    read,
  };
}

function fromSaved(list: AllAmericanList): Draft[] {
  return list.rows.map((r) => ({
    key: nextKey++,
    position: r.position,
    name: r.name,
    schoolId: String(r.school.id),
    rank: r.rank == null ? "" : String(r.rank),
    classYear: r.classYear ?? "",
    redshirted: r.redshirted,
    read: null,
  }));
}

/** What the editor starts from: a list read from screenshots, a saved list, or nothing (a new list). */
export type EditorSource = { kind: "read"; list: RecognizedAllAmericanList } | { kind: "saved"; list: AllAmericanList } | { kind: "new" };

/**
 * One All-American list to check, fix and save. Saving replaces the season's list with the same scope and team.
 * Values read from screenshots carry the usual marks; your team's players are marked "Yours".
 */
export function AllAmericanEditor({
  seasonId,
  source,
  teams,
  groups,
  ownTeamId,
  onSaved,
  onDiscard,
}: {
  seasonId: number;
  source: EditorSource;
  teams: Team[];
  groups: [string, Team[]][];
  ownTeamId: number | null;
  onSaved: (saved: SeasonAllAmericans) => void;
  onDiscard: () => void;
}) {
  const [scope, setScope] = useState(source.kind === "new" ? "" : (source.list.scope ?? ""));
  const [team, setTeam] = useState<string>(source.kind === "new" ? "" : (source.list.team ?? ""));
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    source.kind === "read" ? source.list.rows.map(fromRead) : source.kind === "saved" ? fromSaved(source.list) : [blank()],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ row: number | null; field: string | null; message: string } | null>(null);

  const read = source.kind === "read" ? source.list : null;
  const title =
    source.kind === "new"
      ? "New All-American list"
      : source.kind === "saved"
        ? `Edit ${listLabel(source.list.scope, source.list.team)}`
        : `${source.list.scope && source.list.team ? listLabel(source.list.scope, source.list.team) : "All-Americans"} read from screenshots`;
  const id = useId();
  const ownCount = drafts.filter((d) => ownTeamId !== null && d.schoolId === String(ownTeamId)).length;

  function update(index: number, change: Partial<Draft>) {
    setDrafts((all) => all.map((d, i) => (i === index ? { ...d, ...change } : d)));
  }

  async function save() {
    setError(null);
    if (!scope) {
      setError({ row: null, field: "scope", message: "Choose National or a conference for the list." });
      return;
    }
    if (!team) {
      setError({ row: null, field: "team", message: "Choose which team the list is." });
      return;
    }
    for (const [i, d] of drafts.entries()) {
      const rank = d.rank.trim();
      if (rank !== "" && !Number.isInteger(Number(rank))) {
        setError({ row: i, field: "rank", message: "Enter the rank as a whole number." });
        return;
      }
    }
    setSaving(true);
    try {
      const saved = await saveAllAmericanList({
        seasonId,
        scope,
        team: team as AllAmericanTeam,
        rows: drafts.map((d) => ({
          position: d.position,
          name: d.name,
          schoolId: d.schoolId === "" ? null : Number(d.schoolId),
          rank: d.rank.trim() === "" ? null : Number(d.rank),
          classYear: (d.classYear || null) as ClassYear | null,
          redshirted: d.redshirted,
        })),
      });
      onSaved(saved);
    } catch (e) {
      const field = e instanceof CommandError ? e.field : undefined;
      const match = field?.match(/^rows\.(\d+)\.(.+)$/);
      setError({
        row: match ? Number(match[1]) : null,
        field: match ? match[2] : (field ?? null),
        message: (e as Error).message,
      });
    } finally {
      setSaving(false);
    }
  }

  const scopes = scope && !SCOPES.includes(scope) ? [scope, ...SCOPES] : SCOPES;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>
          {read
            ? "Values read are tinted gold; dashed or amber outlines mark values to check against the screenshots. "
            : ""}
          Saving replaces the season's list with the same scope and team.
          {ownCount > 0 && ` ${ownCount === 1 ? "1 player is" : `${ownCount} players are`} yours.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-4">
          <div className="grid gap-1">
            <Label htmlFor={`${id}-scope`}>List</Label>
            <NativeSelect
              id={`${id}-scope`}
              aria-label="List scope"
              className={cn(READ_CLASSES, "w-48")}
              value={scope}
              data-read={(read?.scope && scope === read.scope) || undefined}
              data-flagged={(read !== null && !read.scope) || undefined}
              aria-invalid={error?.field === "scope" || undefined}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="">Choose…</option>
              {scopes.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1">
            <Label htmlFor={`${id}-team`}>Team</Label>
            <NativeSelect
              id={`${id}-team`}
              aria-label="List team"
              className={cn(READ_CLASSES, "w-48")}
              value={team}
              data-read={(read?.team && team === read.team) || undefined}
              data-flagged={(read !== null && !read.team) || undefined}
              aria-invalid={error?.field === "team" || undefined}
              onChange={(e) => setTeam(e.target.value)}
            >
              <option value="">Choose…</option>
              {ALL_AMERICAN_TEAMS.map((t) => (
                <option key={t} value={t}>
                  {TEAM_LABELS[t]}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{title}</caption>
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">Pos</th>
                <th scope="col" className="py-2 pr-3 font-medium">Name</th>
                <th scope="col" className="py-2 pr-3 font-medium">School</th>
                <th scope="col" className="py-2 pr-3 font-medium">Rank</th>
                <th scope="col" className="py-2 pr-3 font-medium">Class</th>
                <th scope="col" className="py-2 pr-3 font-medium">(RS)</th>
                <th scope="col" className="py-2 font-medium">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {drafts.map((d, i) => (
                <EditorRow
                  key={d.key}
                  index={i}
                  draft={d}
                  teams={teams}
                  groups={groups}
                  own={ownTeamId !== null && d.schoolId === String(ownTeamId)}
                  error={error?.row === i ? error : null}
                  onChange={(change) => update(i, change)}
                  onRemove={() => setDrafts((all) => all.filter((_, j) => j !== i))}
                />
              ))}
            </tbody>
          </table>
        </div>
        <Button variant="outline" size="sm" onClick={() => setDrafts((all) => [...all, blank()])}>
          <Plus />
          Add a player
        </Button>
        {read && read.issues.length > 0 && (
          <ul aria-label="List notes" className="grid gap-1 text-sm text-warning">
            {read.issues.map((issue, i) => (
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
          <Button disabled={saving || drafts.length === 0} onClick={() => void save()}>
            Save list
          </Button>
          <Button variant="outline" disabled={saving} onClick={onDiscard}>
            {source.kind === "read" ? "Discard" : "Cancel"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function EditorRow({
  index,
  draft,
  teams,
  groups,
  own,
  error,
  onChange,
  onRemove,
}: {
  index: number;
  draft: Draft;
  teams: Team[];
  groups: [string, Team[]][];
  own: boolean;
  error: { field: string | null; message: string } | null;
  onChange: (change: Partial<Draft>) => void;
  onRemove: () => void;
}) {
  const who = draft.name.trim() || `Row ${index + 1}`;
  const read = draft.read;
  const flagged = new Set(read?.issues.map((i) => i.field) ?? []);
  const notes = read?.issues ?? [];
  const marks = (key: string) => {
    const confidence = read?.confidence[key];
    const value = read ? (read.row as unknown as Record<string, unknown>)[key] : null;
    const wasRead = read !== null && value !== null && value !== undefined && value !== "" && confidence !== undefined;
    return {
      "data-read": wasRead || undefined,
      "data-unsure": (wasRead && !flagged.has(key) && isFairlySure(confidence)) || undefined,
      "data-flagged": flagged.has(key) || undefined,
      "aria-invalid": error?.field === key || undefined,
      title: wasRead ? confidenceText(confidence) : undefined,
    };
  };
  const schoolName = teams.find((t) => String(t.id) === draft.schoolId)?.schoolName;
  return (
    <>
      <tr className={cn("align-top", own && "bg-primary/5")}>
        <td className="py-2 pr-3">
          <Input
            aria-label={`${who} position`}
            className={cn(READ_CLASSES, "w-20 uppercase")}
            value={draft.position}
            {...marks("position")}
            onChange={(e) => onChange({ position: e.target.value.toUpperCase() })}
          />
        </td>
        <td className="py-2 pr-3">
          <div className="flex items-center gap-2">
            <Input
              aria-label={`${who} name`}
              className={cn(READ_CLASSES, "min-w-44")}
              value={draft.name}
              {...marks("name")}
              onChange={(e) => onChange({ name: e.target.value })}
            />
            {own && <Badge>Yours</Badge>}
          </div>
        </td>
        <td className="py-2 pr-3">
          <TeamSelect
            aria-label={`${who} school`}
            groups={groups}
            emptyLabel={read?.schoolShown && !draft.schoolId ? `Choose (read "${read.schoolShown}")` : "Choose…"}
            className={cn(READ_CLASSES, "min-w-40")}
            value={draft.schoolId}
            {...marks("schoolId")}
            title={schoolName}
            onChange={(e) => onChange({ schoolId: e.target.value })}
          />
        </td>
        <td className="py-2 pr-3">
          <Input
            aria-label={`${who} rank`}
            inputMode="numeric"
            className={cn(READ_CLASSES, "w-16 tabular-nums")}
            value={draft.rank}
            {...marks("rank")}
            onChange={(e) => onChange({ rank: e.target.value })}
          />
        </td>
        <td className="py-2 pr-3">
          <NativeSelect
            aria-label={`${who} class`}
            className={READ_CLASSES}
            value={draft.classYear}
            {...marks("classYear")}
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
          <input
            type="checkbox"
            aria-label={`${who} redshirted`}
            className="mt-2.5 accent-primary"
            checked={draft.redshirted}
            onChange={(e) => onChange({ redshirted: e.target.checked })}
          />
        </td>
        <td className="py-2">
          <Button variant="ghost" size="icon" aria-label={`Remove ${who}`} onClick={onRemove}>
            <X />
          </Button>
        </td>
      </tr>
      {(notes.length > 0 || error) && (
        <tr>
          <td colSpan={7} className="pb-2">
            <ul className="grid gap-0.5 text-xs">
              {notes.map((n, i) => (
                <li key={i} className="text-warning">
                  {n.message}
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
