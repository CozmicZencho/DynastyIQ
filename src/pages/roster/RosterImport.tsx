import { useState } from "react";
import { TriangleAlert } from "lucide-react";

import { summaryText } from "@/components/ScreenshotReader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { confidenceText, isFairlySure } from "@/lib/confidence";
import { POSITIONS } from "@/lib/positions";
import { READ_CLASSES } from "@/lib/readMarks";
import { cn } from "@/lib/utils";
import { saveRosterImport } from "@/services/roster";
import { CommandError } from "@/services/tauri";
import type { RecognizedRoster, RecognizedRosterRow } from "@/types/recognition";
import type { ClassYear, DevTrait, RosterEntry, RosterImportRow, SeasonRoster } from "@/types/roster";
import type { TeamRatings } from "@/types/scouting";
import { RATINGS, type RatingKey, ratingText, ratingValue } from "./TeamRatings";

export const CLASSES: ClassYear[] = ["FR", "SO", "JR", "SR"];
export const DEV_TRAITS: DevTrait[] = ["normal", "impact", "star", "elite"];
export const DEV_LABELS: Record<DevTrait, string> = { normal: "Normal", impact: "Impact", star: "Star", elite: "Elite" };

export type Redshirt = "none" | "redshirting" | "redshirted";

/** The values of a review row, as the form holds them. */
interface Draft {
  include: boolean;
  /** `p<id>` for a player in the dynasty, `new` for a new player, or empty when it must be chosen. */
  choice: string;
  firstName: string;
  lastName: string;
  classYear: string;
  redshirt: Redshirt;
  position: string;
  overall: string;
  nil: string;
  devTrait: string;
}

const NEW = "new";

function playerName(entry: { firstName: string | null; lastName: string }): string {
  return entry.firstName ? `${entry.firstName} ${entry.lastName}` : entry.lastName;
}

function text(value: number | string | null | undefined): string {
  return value == null ? "" : String(value);
}

/** The entry already on file for a player: this season's, or last season's for a returning player. */
function onFile(roster: SeasonRoster, playerId: number): RosterEntry | undefined {
  return (
    roster.players.find((p) => p.playerId === playerId) ??
    roster.returning.find((r) => r.lastSeason.playerId === playerId)?.lastSeason
  );
}

function draftOf(row: RecognizedRosterRow, roster: SeasonRoster): Draft {
  const match = row.player;
  // A value not read keeps what this season's roster already has for the player.
  const current = match.kind === "roster" ? roster.players.find((p) => p.playerId === match.playerId) : undefined;
  const e = current
    ? {
        ...row.entry,
        classYear: row.entry.classYear ?? current.classYear,
        position: row.entry.position ?? current.position,
        overall: row.entry.overall ?? current.overall,
        nil: row.entry.nil ?? current.nil,
        devTrait: row.entry.devTrait ?? current.devTrait,
      }
    : row.entry;
  return {
    include: true,
    choice:
      match.kind === "roster" || match.kind === "returning" ? `p${match.playerId}` : match.kind === "none" ? NEW : "",
    firstName: row.firstName ?? "",
    lastName: row.lastName,
    classYear: e.classYear ?? "",
    redshirt: e.redshirting ? "redshirting" : e.redshirted ? "redshirted" : "none",
    position: e.position ?? "",
    overall: text(e.overall),
    nil: text(e.nil),
    devTrait: e.devTrait ?? "",
  };
}

const number = (value: string) => (value.trim() === "" ? null : Number(value));

/**
 * The players read from roster screenshots, to check and save. Each row can be matched to a player already in the
 * dynasty, added as a new player, or left out. Nothing is saved until "Save roster".
 */
export function RosterImport({
  roster,
  read,
  onSaved,
  onDiscard,
}: {
  roster: SeasonRoster;
  read: RecognizedRoster;
  onSaved: (roster: SeasonRoster) => void;
  onDiscard: () => void;
}) {
  const [drafts, setDrafts] = useState<Draft[]>(() => read.players.map((row) => draftOf(row, roster)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ row: number | null; field: string | null; message: string } | null>(null);
  // The team's ratings, when the Rosters screen's title showed them; an empty one keeps what was saved.
  const ratingsRead = RATINGS.some(({ key }) => read.ratings[key] != null);
  const [ratings, setRatings] = useState<Record<RatingKey, string>>({
    overall: ratingText(read.ratings.overall),
    offense: ratingText(read.ratings.offense),
    defense: ratingText(read.ratings.defense),
  });

  const choices = [
    ...roster.players.map((p) => ({ id: p.playerId, label: `${playerName(p)} (on this roster)` })),
    ...roster.returning.map((r) => ({
      id: r.lastSeason.playerId,
      label: `${playerName(r.lastSeason)} (${roster.season.year - 1} roster)`,
    })),
  ];

  function update(index: number, change: Partial<Draft>) {
    setDrafts((all) => all.map((d, i) => (i === index ? { ...d, ...change } : d)));
  }

  async function save() {
    setError(null);
    const included = drafts.map((d, i) => [d, i] as const).filter(([d]) => d.include);
    for (const [d, i] of included) {
      for (const [field, value, what] of [
        ["overall", d.overall, "the overall rating"],
        ["nil", d.nil, "NIL"],
      ] as const) {
        if (value.trim() !== "" && !Number.isInteger(Number(value))) {
          setError({ row: i, field, message: `Enter ${what} as a whole number.` });
          return;
        }
      }
    }
    const teamRatings = {} as TeamRatings;
    for (const { key, label } of RATINGS) {
      const value = ratingValue(ratings[key]);
      if (Number.isNaN(value)) {
        setError({ row: null, field: `ratings.${key}`, message: `Enter the team's ${label} rating as a whole number.` });
        return;
      }
      teamRatings[key] = value;
    }
    const rows: RosterImportRow[] = included.map(([d]) => {
      const playerId = d.choice.startsWith("p") ? Number(d.choice.slice(1)) : null;
      const existing = playerId === null ? undefined : onFile(roster, playerId);
      return {
        playerId,
        player:
          d.choice === NEW
            ? { firstName: d.firstName.trim() || null, lastName: d.lastName.trim(), position: d.position || null }
            : null,
        entry: {
          // The roster screen doesn't show jersey numbers; keep the one on file.
          jerseyNumber: existing?.jerseyNumber ?? null,
          classYear: (d.classYear || null) as ClassYear | null,
          redshirting: d.redshirt === "redshirting",
          redshirted: d.redshirt === "redshirted",
          position: d.position || null,
          overall: number(d.overall),
          nil: number(d.nil),
          devTrait: (d.devTrait || null) as DevTrait | null,
        },
      };
    });
    setSaving(true);
    try {
      onSaved(await saveRosterImport(roster.season.id, rows, teamRatings));
    } catch (e) {
      const field = e instanceof CommandError ? e.field : undefined;
      const match = field?.match(/^rows\.(\d+)(?:\.(.+))?$/);
      setError({
        row: match ? included[Number(match[1])][1] : null,
        field: match?.[2] ?? (field?.startsWith("ratings.") ? field : null),
        message: (e as Error).message,
      });
    } finally {
      setSaving(false);
    }
  }

  const count = drafts.filter((d) => d.include).length;
  const saveText =
    count > 0 ? `Save ${count === 1 ? "1 player" : `${count} players`}` : ratingsRead ? "Save team ratings" : "Save 0 players";
  return (
    <Card>
      <CardHeader>
        <CardTitle>{read.players.length > 0 ? "Players read from screenshots" : "Team ratings read from screenshots"}</CardTitle>
        <CardDescription>
          Values read are tinted gold; dashed or amber outlines mark values to check against the screenshots. Choose who
          each player is, or add them as new. Untick anyone you don't want on the {roster.season.year} roster.
          {ratingsRead && " The team's ratings save with the players; one left empty keeps the rating already saved."}{" "}
          Nothing is saved until you save.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {ratingsRead && (
          <div className="flex flex-wrap items-end gap-3" role="group" aria-label="Team ratings read">
            {RATINGS.map(({ key, short }) => {
              const wasRead = read.ratings[key] != null;
              const confidence = read.ratingsConfidence[key];
              return (
                <label key={key} className="grid gap-1 text-sm">
                  <span className="text-xs text-muted-foreground">Team {short}</span>
                  <Input
                    aria-label={`Team ${short} read`}
                    inputMode="numeric"
                    value={ratings[key]}
                    placeholder={ratingText(roster.ratings[key])}
                    data-read={wasRead || undefined}
                    data-unsure={(wasRead && isFairlySure(confidence)) || undefined}
                    title={wasRead ? confidenceText(confidence) : "Not read: keeps the saved rating"}
                    aria-invalid={error?.field === `ratings.${key}` || undefined}
                    className={cn(READ_CLASSES, "w-20 tabular-nums")}
                    onChange={(e) => setRatings((all) => ({ ...all, [key]: e.target.value }))}
                  />
                </label>
              );
            })}
          </div>
        )}
        {read.players.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Players read from screenshots</caption>
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-2 font-medium">
                    <span className="sr-only">Save</span>
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">Screen name</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Player</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Class</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Redshirt</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Pos</th>
                  <th scope="col" className="py-2 pr-3 font-medium">OVR</th>
                  <th scope="col" className="py-2 pr-3 font-medium">NIL</th>
                  <th scope="col" className="py-2 font-medium">Dev</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {read.players.map((row, i) => (
                  <ReviewRow
                    key={row.screenName}
                    row={row}
                    draft={drafts[i]}
                    choices={choices}
                    error={error?.row === i ? error : null}
                    onChange={(change) => update(i, change)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
        {read.players.length === 0 && <p className="text-sm text-muted-foreground">No players were read.</p>}
        {read.issues.length > 0 && (
          <ul aria-label="Roster notes" className="grid gap-1 text-sm text-warning">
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
          <Button disabled={saving || (count === 0 && !ratingsRead)} onClick={() => void save()}>
            {saveText}
          </Button>
          <Button variant="outline" disabled={saving} onClick={onDiscard}>
            Discard
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function ReviewRow({
  row,
  draft,
  choices,
  error,
  onChange,
}: {
  row: RecognizedRosterRow;
  draft: Draft;
  choices: { id: number; label: string }[];
  error: { field: string | null; message: string } | null;
  onChange: (change: Partial<Draft>) => void;
}) {
  const who = row.screenName;
  const flagged = new Set(row.issues.map((i) => i.field));
  const rowNotes = row.issues.filter((i) => i.field === null || i.field === "name");
  const fieldNotes = row.issues.filter((i) => i.field !== null && i.field !== "name");
  /** Read marks for a field: `key` is the entry field the value came from. */
  const marks = (key: string, value: unknown) => {
    const confidence = row.confidence[key];
    const read = (row.entry as unknown as Record<string, unknown>)[key];
    const wasRead = read !== null && read !== undefined && read !== false && confidence !== undefined;
    return {
      "data-read": wasRead || undefined,
      "data-unsure": (wasRead && !flagged.has(key) && isFairlySure(confidence)) || undefined,
      "data-flagged": flagged.has(key) || undefined,
      "aria-invalid": error?.field === key || undefined,
      title: wasRead ? confidenceText(confidence) : undefined,
      className: cn(READ_CLASSES, !draft.include && "opacity-50"),
      disabled: !draft.include,
      value: value as string,
    };
  };
  const positions = draft.position && !POSITIONS.includes(draft.position) ? [draft.position, ...POSITIONS] : POSITIONS;
  return (
    <>
      <tr className="align-top">
        <td className="py-2 pr-2">
          <input
            type="checkbox"
            aria-label={`Save ${who}`}
            className="mt-2.5 accent-primary"
            checked={draft.include}
            onChange={(e) => onChange({ include: e.target.checked })}
          />
        </td>
        <td className={cn("py-2 pr-3 pt-3.5 font-medium whitespace-nowrap", !draft.include && "opacity-50")}>
          <span
            title={confidenceText(row.confidence.name)}
            className={cn(isFairlySure(row.confidence.name) && "underline decoration-warning decoration-dashed")}
          >
            {who}
          </span>
        </td>
        <td className="py-2 pr-3">
          <div className="grid min-w-44 gap-1">
            <NativeSelect
              aria-label={`${who} player`}
              value={draft.choice}
              data-flagged={draft.choice === "" || undefined}
              aria-invalid={error?.field === "playerId" || undefined}
              className={READ_CLASSES}
              disabled={!draft.include}
              onChange={(e) => onChange({ choice: e.target.value })}
            >
              <option value="">Choose…</option>
              <option value={NEW}>New player</option>
              {choices.map((c) => (
                <option key={c.id} value={`p${c.id}`}>
                  {c.label}
                </option>
              ))}
            </NativeSelect>
            {draft.choice === NEW && (
              <div className="flex gap-1">
                <Input
                  aria-label={`${who} first name`}
                  className="w-16"
                  value={draft.firstName}
                  aria-invalid={error?.field === "firstName" || undefined}
                  disabled={!draft.include}
                  onChange={(e) => onChange({ firstName: e.target.value })}
                />
                <Input
                  aria-label={`${who} last name`}
                  value={draft.lastName}
                  aria-invalid={error?.field === "lastName" || undefined}
                  disabled={!draft.include}
                  onChange={(e) => onChange({ lastName: e.target.value })}
                />
              </div>
            )}
          </div>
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
        <td className="py-2 pr-3">
          <Input
            aria-label={`${who} overall`}
            inputMode="numeric"
            {...marks("overall", draft.overall)}
            className={cn(READ_CLASSES, "w-16 tabular-nums")}
            onChange={(e) => onChange({ overall: e.target.value })}
          />
        </td>
        <td className="py-2 pr-3">
          <Input
            aria-label={`${who} NIL`}
            inputMode="numeric"
            {...marks("nil", draft.nil)}
            className={cn(READ_CLASSES, "w-20 tabular-nums")}
            onChange={(e) => onChange({ nil: e.target.value })}
          />
        </td>
        <td className="py-2">
          <NativeSelect
            aria-label={`${who} dev trait`}
            {...marks("devTrait", draft.devTrait)}
            onChange={(e) => onChange({ devTrait: e.target.value })}
          >
            <option value="">—</option>
            {DEV_TRAITS.map((t) => (
              <option key={t} value={t}>
                {DEV_LABELS[t]}
              </option>
            ))}
          </NativeSelect>
        </td>
      </tr>
      {(rowNotes.length > 0 || fieldNotes.length > 0 || error) && (
        <tr>
          <td />
          <td colSpan={8} className="pb-2">
            <ul aria-label={`${who} notes`} className="grid gap-0.5 text-xs">
              {[...rowNotes, ...fieldNotes].map((issue, i) => (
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

/** What the reader found, shown under its drop area. */
export function RosterReadSummary({ read }: { read: RecognizedRoster }) {
  const count = read.players.length;
  return (
    <div className="grid gap-3 text-sm">
      <ul aria-label="Screenshots read" className="grid gap-1">
        {read.screens.map((screen, i) => (
          <li key={`${i}-${screen.name}`} className="flex flex-wrap gap-x-2">
            <span className="font-medium">{screen.name}:</span>
            <span className={cn(screen.problem && "text-warning")}>{screen.problem ?? "Read"}</span>
            {!screen.problem && screen.summary && (
              <span className="text-muted-foreground">· {summaryText(screen.summary)}</span>
            )}
          </li>
        ))}
      </ul>
      <p>
        {count === 0
          ? "No players were read."
          : `${count === 1 ? "1 player" : `${count} players`} read. Check them below, then save.`}
      </p>
    </div>
  );
}
