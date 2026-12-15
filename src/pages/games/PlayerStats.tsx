import { useState, type FormEvent, type ReactNode } from "react";
import { Plus, TriangleAlert, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { useFormErrors } from "@/hooks/useFormErrors";
import {
  CATEGORY_LABELS,
  isCalculatedColumn,
  parseCell,
  type Column,
  PLAYER_COLUMNS,
  typedColumns,
  type Values,
} from "@/lib/playerColumns";
import { confidenceText, isFairlySure } from "@/lib/confidence";
import { POSITIONS } from "@/lib/positions";
import { cn } from "@/lib/utils";
import { savePlayerLines } from "@/services/games";
import { addRosterPlayer, saveRosterEntry } from "@/services/roster";
import { CommandError } from "@/services/tauri";
import type { GamePage, PlayerLineInput, PlayerLinesInput, StatCategory } from "@/types/games";
import type { RecognizedGame, RecognizedLine } from "@/types/recognition";
import { READ_CLASSES } from "@/lib/readMarks";
import type { ReturningPlayer, RosterEntry } from "@/types/roster";

const CATEGORIES: StatCategory[] = ["passing", "rushing", "receiving"];
const ADD_LABELS: Record<StatCategory, string> = {
  passing: "Add a passer",
  rushing: "Add a rusher",
  receiving: "Add a receiver",
};

export interface Row {
  id: number;
  playerId: number | null;
  texts: Record<string, string>;
  /** Set when the row was filled from a screenshot, until it is saved. */
  read?: RowRead;
}

export interface RowRead {
  /** Who the screen name is, in a sentence; `uncertain` when you need to choose. */
  note: string;
  uncertain: boolean;
  /** Fields filled from the screenshot. */
  filled: Set<string>;
  /** Messages about single fields, by field. */
  flags: Record<string, string>;
  /** How sure the reader was of each field it filled in. */
  confidence: Partial<Record<string, number>>;
}

let nextRowId = 1;

export function newRowId(): number {
  return nextRowId++;
}

function rowsFrom(page: GamePage): Record<StatCategory, Row[]> {
  const rows = (category: StatCategory) =>
    (page[category] as unknown as Values[]).map((line) => ({
      id: nextRowId++,
      playerId: line.playerId as number,
      texts: Object.fromEntries(typedColumns(category).map((c) => [c.key, line[c.key]?.toString() ?? ""])),
    }));
  return { passing: rows("passing"), rushing: rows("rushing"), receiving: rows("receiving") };
}

/** Who players can be chosen from: a season's roster and last season's players not on it yet. */
export interface PlayerChoices {
  /** The season's year. */
  year: number;
  roster: RosterEntry[];
  returning: ReturningPlayer[];
}

/** What the row note says about a screen name and who it matched. */
export function matchNote(line: RecognizedLine, page: PlayerChoices): { note: string; uncertain: boolean } {
  const names = new Map<number, string>([
    ...page.roster.map((e) => [e.playerId, playerName(e)] as const),
    ...page.returning.map((r) => [r.lastSeason.playerId, playerName(r.lastSeason)] as const),
  ]);
  const read = `Read as “${line.screenName}”.`;
  const rowIssues = line.issues.filter((i) => i.field === null).map((i) => ` ${i.message}`);
  const match = line.player;
  const [note, uncertain] =
    match.kind === "roster"
      ? [read, false]
      : match.kind === "returning"
        ? [
            `${read} That looks like ${names.get(match.playerId) ?? "a player"} from ${page.year - 1}; choose them to bring them back.`,
            true,
          ]
        : match.kind === "several"
          ? [
              `${read} Several players fit: ${match.playerIds.map((id) => names.get(id) ?? "?").join(", ")}. Choose one.`,
              true,
            ]
          : [`${read} No player on the ${page.year} roster fits; choose one or add a new player.`, true];
  return { note: note + rowIssues.join(""), uncertain: uncertain || rowIssues.length > 0 };
}

/** Saved rows, with lines read from screenshots filled in on top. A matched player's saved row is updated in place. */
function rowsWithRead(page: GamePage, read: RecognizedGame | null): Record<StatCategory, Row[]> {
  const all = rowsFrom(page);
  if (!read) return all;
  for (const category of CATEGORIES) {
    for (const line of read.players[category]) {
      const playerId = line.player.kind === "roster" ? line.player.playerId : null;
      let row = playerId !== null ? all[category].find((r) => r.playerId === playerId) : undefined;
      if (!row) {
        row = { ...emptyRow(), playerId };
        all[category].push(row);
      }
      const filled = new Set<string>();
      const texts = { ...row.texts };
      for (const column of typedColumns(category)) {
        const value = line.values[column.key];
        if (value == null) continue;
        texts[column.key] = String(value);
        filled.add(column.key);
      }
      const flags = Object.fromEntries(line.issues.flatMap((i) => (i.field ? [[i.field, i.message]] : [])));
      row.texts = texts;
      row.read = { ...matchNote(line, choicesOf(page)), filled, flags, confidence: line.confidence };
    }
  }
  return all;
}

function choicesOf(page: GamePage): PlayerChoices {
  return { year: page.season.year, roster: page.roster, returning: page.returning };
}

export function emptyRow(): Row {
  return { id: nextRowId++, playerId: null, texts: {} };
}

export function playerName(entry: Pick<RosterEntry, "firstName" | "lastName">): string {
  return entry.firstName ? `${entry.firstName} ${entry.lastName}` : entry.lastName;
}

/** Your team's passing, rushing and receiving lines, with players from that season's roster. */
export function PlayerStatsCard({
  page,
  read = null,
  onSaved,
  onSavedRead,
  onRosterChanged,
}: {
  page: GamePage;
  /** Values read from screenshots, to fill the form with for review. */
  read?: RecognizedGame | null;
  onSaved: (page: GamePage) => void;
  /** Called after a save that included lines read from screenshots. */
  onSavedRead?: () => void;
  onRosterChanged: () => Promise<void>;
}) {
  const [rows, setRows] = useState(() => rowsWithRead(page, read));
  const [tableIssues, setTableIssues] = useState(() =>
    (read?.issues ?? []).filter((i) => (CATEGORIES as string[]).includes(i.area)),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [adding, setAdding] = useState<{ category: StatCategory; rowId: number } | null>(null);

  function update(category: StatCategory, rowId: number, change: (row: Row) => Row) {
    setSaved(false);
    setRows((all) => ({ ...all, [category]: all[category].map((r) => (r.id === rowId ? change(r) : r)) }));
  }

  async function choose(category: StatCategory, rowId: number, value: string) {
    if (value === "new") {
      setAdding({ category, rowId });
      return;
    }
    if (value.startsWith("r:")) {
      // A player from last season: put them on this season's roster first.
      const returning = page.returning.find((r) => r.lastSeason.playerId === Number(value.slice(2)));
      if (!returning) return;
      try {
        await saveRosterEntry(page.season.id, returning.lastSeason.playerId, returning.suggested);
        await onRosterChanged();
        update(category, rowId, (r) => ({ ...r, playerId: returning.lastSeason.playerId }));
      } catch (e) {
        setFormError((e as Error).message);
      }
      return;
    }
    update(category, rowId, (r) => ({ ...r, playerId: value === "" ? null : Number(value.slice(2)) }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    setFormError(null);
    const found: Record<string, string> = {};
    const lines = {} as PlayerLinesInput;
    // Which on-screen row each sent line came from, to place backend messages.
    const sentRows = {} as Record<StatCategory, number[]>;
    for (const category of CATEGORIES) {
      lines[category] = [];
      sentRows[category] = [];
      rows[category].forEach((row, index) => {
        const line: PlayerLineInput = { playerId: row.playerId ?? 0 };
        let any = false;
        for (const column of typedColumns(category)) {
          const text = row.texts[column.key] ?? "";
          any ||= text.trim() !== "";
          try {
            line[column.key] = parseCell(column, text);
          } catch (e) {
            found[`${category}.${index}.${column.key}`] = (e as Error).message;
          }
        }
        if (row.playerId === null) {
          if (any) found[`${category}.${index}.playerId`] = "Choose a player.";
          return;
        }
        lines[category].push(line);
        sentRows[category].push(index);
      });
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      const result = await savePlayerLines(page.game.id, lines);
      const hadRead = CATEGORIES.some((c) => rows[c].some((r) => r.read));
      onSaved(result);
      setRows(rowsFrom(result));
      setTableIssues([]);
      setSaved(true);
      if (hadRead) onSavedRead?.();
    } catch (e) {
      const parts = e instanceof CommandError && e.field ? e.field.split(".") : [];
      const category = parts[0] as StatCategory;
      if (parts.length === 3 && CATEGORIES.includes(category)) {
        const row = sentRows[category][Number(parts[1])];
        setErrors({ [`${category}.${row}.${parts[2]}`]: (e as Error).message });
      } else {
        setFormError((e as Error).message);
      }
    } finally {
      setSaving(false);
    }
  }

  const messages = Object.entries(errors);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{page.team.schoolName} players</CardTitle>
        <CardDescription>
          Passing, rushing, and receiving lines, as the game's player statistics screens show them. Choose players from
          the {page.season.year} roster, or add a new one. Averages are calculated.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate aria-label="Player statistics" className="grid gap-6">
          {CATEGORIES.map((category) => (
            <CategoryTable
              key={category}
              name={category}
              label={CATEGORY_LABELS[category]}
              addLabel={ADD_LABELS[category]}
              columns={PLAYER_COLUMNS[category]}
              choices={choicesOf(page)}
              flags={new Map(page.checks.filter((c) => c.area === category).map((c) => [c.field, c.message]))}
              rows={rows[category]}
              errors={errors}
              onChoose={(rowId, value) => void choose(category, rowId, value)}
              onChange={(rowId, key, text) =>
                update(category, rowId, (r) => ({ ...r, texts: { ...r.texts, [key]: text } }))
              }
              onAdd={() => setRows((all) => ({ ...all, [category]: [...all[category], emptyRow()] }))}
              onRemove={(rowId) => {
                setSaved(false);
                setErrors({});
                setRows((all) => ({ ...all, [category]: all[category].filter((r) => r.id !== rowId) }));
              }}
            >
              {adding?.category === category && (
                <NewPlayerForm
                  seasonId={page.season.id}
                  year={page.season.year}
                  onAdded={async (playerId) => {
                    await onRosterChanged();
                    update(category, adding.rowId, (r) => ({ ...r, playerId }));
                    setAdding(null);
                  }}
                  onCancel={() => setAdding(null)}
                  roster={page.roster}
                />
              )}
            </CategoryTable>
          ))}
          {tableIssues.length > 0 && (
            <ul aria-label="Player statistics to check" className="grid gap-1 text-sm text-warning">
              {tableIssues.map((issue, i) => (
                <li key={i} className="flex gap-2">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    <span className="font-medium">{CATEGORY_LABELS[issue.area as StatCategory]}: </span>
                    {issue.message}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {messages.length > 0 && (
            <p role="alert" className="text-sm text-destructive">
              {messages.length === 1 ? messages[0][1] : "Some values need fixing; they are marked in red."}
            </p>
          )}
          {formError && (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          )}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={saving}>
              Save player statistics
            </Button>
            {saved && <span className="text-sm text-muted-foreground">Saved.</span>}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** One category's player lines: a player select, typed and calculated columns, and read marks. */
export function CategoryTable({
  name: prefix,
  label,
  addLabel,
  columns,
  choices,
  flags,
  rows,
  errors,
  onChoose,
  onChange,
  onAdd,
  onRemove,
  rowNote,
  children,
}: {
  /** Prefixes error keys, like `rushing.2.carries`. */
  name: string;
  label: string;
  addLabel: string;
  columns: Column[];
  choices: PlayerChoices;
  /** Consistency checks by column key; they colour the column header. */
  flags: Map<string | null, string>;
  rows: Row[];
  errors: Record<string, string>;
  onChoose: (rowId: number, value: string) => void;
  onChange: (rowId: number, key: string, text: string) => void;
  onAdd: () => void;
  onRemove: (rowId: number) => void;
  /** More to say under a row's player, such as what its games add up to. */
  rowNote?: (row: Row) => ReactNode;
  children: ReactNode;
}) {
  const chosen = new Set(rows.map((r) => r.playerId));
  const byId = new Map(choices.roster.map((e) => [e.playerId, e]));
  const year = choices.year;

  return (
    <section aria-label={label} className="grid gap-2">
      <h3 className="text-sm font-semibold">{label}</h3>
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="pr-2 pb-1 text-left font-medium">
                  Player
                </th>
                {columns.map((c) => {
                  // A consistency check about this column colours its header.
                  const flag = isCalculatedColumn(c) ? undefined : flags.get(c.key);
                  return (
                    <th
                      key={c.label}
                      scope="col"
                      title={flag ?? c.title}
                      className={cn("px-1 pb-1 text-center font-medium", flag && "text-warning")}
                    >
                      {c.label}
                      {flag && <span className="sr-only"> (to review)</span>}
                    </th>
                  );
                })}
                <th scope="col" className="sr-only">
                  Remove
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const entry = row.playerId !== null ? byId.get(row.playerId) : undefined;
                const name = entry ? playerName(entry) : `${label} row ${index + 1}`;
                const values: Values = Object.fromEntries(
                  Object.entries(row.texts).map(([k, t]) => [
                    k,
                    t.trim() === "" || isNaN(Number(t)) ? null : Number(t),
                  ]),
                );
                const playerError = errors[`${prefix}.${index}.playerId`];
                return (
                  <tr key={row.id}>
                    <td className="py-1 pr-2 align-top">
                      <NativeSelect
                        aria-label={`${label} player ${index + 1}`}
                        className="w-52"
                        value={row.playerId === null ? "" : `p:${row.playerId}`}
                        aria-invalid={Boolean(playerError)}
                        title={playerError}
                        onChange={(e) => onChoose(row.id, e.target.value)}
                      >
                        <option value="">Choose a player…</option>
                        <optgroup label={`${year} roster`}>
                          {choices.roster.map((p) => (
                            <option
                              key={p.playerId}
                              value={`p:${p.playerId}`}
                              disabled={chosen.has(p.playerId) && p.playerId !== row.playerId}
                            >
                              {playerName(p)}
                              {p.position ? ` · ${p.position}` : ""}
                            </option>
                          ))}
                        </optgroup>
                        {choices.returning.length > 0 && (
                          <optgroup label={`Back from ${year - 1}`}>
                            {choices.returning.map((r) => (
                              <option key={r.lastSeason.playerId} value={`r:${r.lastSeason.playerId}`}>
                                {playerName(r.lastSeason)}
                                {r.suggested.position ? ` · ${r.suggested.position}` : ""}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <option value="new">New player…</option>
                      </NativeSelect>
                      {row.read && (
                        <p
                          className={cn(
                            "mt-1 w-52 text-xs",
                            row.read.uncertain ? "text-warning" : "text-muted-foreground",
                          )}
                        >
                          {row.read.note}
                        </p>
                      )}
                      {rowNote?.(row)}
                    </td>
                    {columns.map((column) => {
                      if (isCalculatedColumn(column)) {
                        return (
                          <td
                            key={column.label}
                            className="px-2 pt-3 text-center align-top text-muted-foreground tabular-nums"
                          >
                            {column.calculated(values) ?? "—"}
                          </td>
                        );
                      }
                      const error = errors[`${prefix}.${index}.${column.key}`];
                      const flag = row.read?.flags[column.key];
                      return (
                        <td key={column.label} className="px-1 py-1 align-top">
                          <Input
                            aria-label={`${name} ${column.title}`}
                            inputMode={column.decimal ? "decimal" : "numeric"}
                            className={cn("w-16 px-2 text-center tabular-nums", READ_CLASSES)}
                            value={row.texts[column.key] ?? ""}
                            aria-invalid={Boolean(error)}
                            data-read={row.read?.filled.has(column.key) ? "true" : undefined}
                            data-flagged={flag && !error ? "true" : undefined}
                            data-unsure={
                              !flag && !error && isFairlySure(row.read?.confidence[column.key]) ? "true" : undefined
                            }
                            title={
                              error ??
                              ([flag, confidenceText(row.read?.confidence[column.key])].filter(Boolean).join(" ") ||
                                undefined)
                            }
                            onChange={(e) => onChange(row.id, column.key, e.target.value)}
                          />
                        </td>
                      );
                    })}
                    <td className="py-1 pl-1 align-top">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Remove ${name} from ${label.toLowerCase()}`}
                        onClick={() => onRemove(row.id)}
                      >
                        <X />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {children}
      <div>
        <Button type="button" size="sm" variant="outline" onClick={onAdd}>
          <Plus />
          {addLabel}
        </Button>
      </div>
    </section>
  );
}

/** Adds a player who is new to the dynasty to the season's roster. */
export function NewPlayerForm({
  seasonId,
  year,
  roster,
  onAdded,
  onCancel,
}: {
  seasonId: number;
  year: number;
  roster: RosterEntry[];
  onAdded: (playerId: number) => Promise<void>;
  onCancel: () => void;
}) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [position, setPosition] = useState("");
  const [saving, setSaving] = useState(false);
  const { errors, formError, clear, show } = useFormErrors();

  async function add() {
    clear();
    setSaving(true);
    try {
      const before = new Set(roster.map((e) => e.playerId));
      const result = await addRosterPlayer(
        seasonId,
        { firstName: firstName.trim() || null, lastName: lastName.trim(), position: position || null },
        {
          jerseyNumber: null,
          classYear: null,
          redshirting: false,
          redshirted: false,
          position: position || null,
          nil: null,
          devTrait: null,
          overall: null,
        },
      );
      const added = result.players.find((p) => !before.has(p.playerId));
      if (added) await onAdded(added.playerId);
    } catch (e) {
      show(e, ["firstName", "lastName", "position"]);
    } finally {
      setSaving(false);
    }
  }

  // Not a nested <form>: this sits inside the player statistics form.
  return (
    <div role="group" aria-label="New player" className="grid max-w-2xl gap-3 rounded-md border bg-muted/20 p-3">
      <p className="text-sm text-muted-foreground">
        Adds the player to the {year} roster. Jersey number, class, and overall can be filled in on the Roster page.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor="new-first">First name</Label>
          <Input id="new-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
          {errors.firstName && <p className="text-xs text-destructive">{errors.firstName}</p>}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="new-last">Last name</Label>
          <Input
            id="new-last"
            value={lastName}
            aria-invalid={Boolean(errors.lastName)}
            onChange={(e) => setLastName(e.target.value)}
          />
          {errors.lastName && <p className="text-xs text-destructive">{errors.lastName}</p>}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="new-position">Position</Label>
          <NativeSelect id="new-position" value={position} onChange={(e) => setPosition(e.target.value)}>
            <option value="">—</option>
            {POSITIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={saving} onClick={() => void add()}>
          Add to roster
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
