import { useState, type FormEvent } from "react";
import { TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { parseCell } from "@/lib/playerColumns";
import {
  SEASON_CATEGORIES,
  SEASON_CATEGORY_LABELS,
  SEASON_COLUMNS,
  seasonTypedColumns,
} from "@/lib/seasonPlayerColumns";
import {
  CategoryTable,
  emptyRow,
  matchNote,
  newRowId,
  NewPlayerForm,
  type PlayerChoices,
  playerName,
  type Row,
} from "@/pages/games/PlayerStats";
import { saveRosterEntry } from "@/services/roster";
import { saveSeasonPlayerTotals } from "@/services/seasonStats";
import { CommandError } from "@/services/tauri";
import type { RecognizedSeasonTotals } from "@/types/recognition";
import type { SeasonCategory, SeasonPlayerLine, SeasonPlayerLines, SeasonTotals } from "@/types/seasonStats";

const ADD_LABELS: Record<SeasonCategory, string> = {
  passing: "Add a passer",
  rushing: "Add a rusher",
  receiving: "Add a receiver",
  defense: "Add a defender",
};

/** What game lines and season totals both have, and how each is named in a note. */
const COMPARED: Record<SeasonCategory, [string, string][]> = {
  passing: [
    ["completions", "completions"],
    ["attempts", "attempts"],
    ["yards", "yards"],
    ["tds", "TD"],
    ["interceptions", "INT"],
  ],
  rushing: [
    ["carries", "carries"],
    ["yards", "yards"],
    ["tds", "TD"],
  ],
  receiving: [
    ["receptions", "catches"],
    ["yards", "yards"],
    ["tds", "TD"],
  ],
  defense: [],
};

function rowsFrom(totals: SeasonTotals): Record<SeasonCategory, Row[]> {
  const rows = (category: SeasonCategory): Row[] =>
    totals.players[category].map((line) => ({
      id: newRowId(),
      playerId: line.playerId,
      texts: Object.fromEntries(seasonTypedColumns(category).map((c) => [c.key, line.values[c.key]?.toString() ?? ""])),
    }));
  return { passing: rows("passing"), rushing: rows("rushing"), receiving: rows("receiving"), defense: rows("defense") };
}

/** Saved rows, with rows read from screenshots filled in on top. A matched player's saved row is updated in place. */
function rowsWithRead(
  totals: SeasonTotals,
  choices: PlayerChoices,
  read: RecognizedSeasonTotals | null,
): Record<SeasonCategory, Row[]> {
  const all = rowsFrom(totals);
  if (!read) return all;
  for (const category of SEASON_CATEGORIES) {
    for (const line of read.players[category]) {
      const playerId = line.player.kind === "roster" ? line.player.playerId : null;
      let row = playerId !== null ? all[category].find((r) => r.playerId === playerId) : undefined;
      if (!row) {
        row = { ...emptyRow(), playerId };
        all[category].push(row);
      }
      const filled = new Set<string>();
      const texts = { ...row.texts };
      for (const column of seasonTypedColumns(category)) {
        const value = line.values[column.key];
        if (value == null) continue;
        texts[column.key] = String(value);
        filled.add(column.key);
      }
      const flags = Object.fromEntries(line.issues.flatMap((i) => (i.field ? [[i.field, i.message]] : [])));
      row.texts = texts;
      row.read = { ...matchNote(line, choices), filled, flags, confidence: line.confidence };
    }
  }
  return all;
}

/** A note when the player's recorded games don't add up to the season totals typed in. */
function gamesNote(category: SeasonCategory, row: Row, totals: SeasonTotals): string | null {
  const games = totals.gameTotals[category].find((l) => l.playerId === row.playerId);
  if (!games) return null;
  const differs = COMPARED[category].filter(([key]) => {
    const text = row.texts[key]?.trim() ?? "";
    const recorded = games.values[key];
    return text !== "" && recorded != null && Number(text) !== recorded;
  });
  if (differs.length === 0) return null;
  const count = games.values.games ?? 0;
  const parts = COMPARED[category]
    .filter(([key]) => games.values[key] != null)
    .map(([key, label]) => `${games.values[key]} ${label}`);
  return `${count === 1 ? "The 1 game recorded adds" : `The ${count} games recorded add`} up to ${parts.join(", ")}.`;
}

/** Your players' season totals, from the game's season player tables, with players from that season's roster. */
export function SeasonPlayersCard({
  totals,
  year,
  read = null,
  onSaved,
  onRosterChanged,
}: {
  totals: SeasonTotals;
  year: number;
  /** Values read from screenshots, to fill the form with for review. */
  read?: RecognizedSeasonTotals | null;
  onSaved: (totals: SeasonTotals) => void;
  onRosterChanged: () => Promise<void>;
}) {
  const choices: PlayerChoices = { year, roster: totals.roster, returning: totals.returning };
  const [rows, setRows] = useState(() => rowsWithRead(totals, choices, read));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [adding, setAdding] = useState<{ category: SeasonCategory; rowId: number } | null>(null);
  const tableNotes =
    read?.issues.filter((i) => SEASON_CATEGORIES.some((c) => i.message.startsWith(`${SEASON_CATEGORY_LABELS[c]}:`))) ??
    [];

  function update(category: SeasonCategory, rowId: number, change: (row: Row) => Row) {
    setSaved(false);
    setRows((all) => ({ ...all, [category]: all[category].map((r) => (r.id === rowId ? change(r) : r)) }));
  }

  async function choose(category: SeasonCategory, rowId: number, value: string) {
    if (value === "new") {
      setAdding({ category, rowId });
      return;
    }
    if (value.startsWith("r:")) {
      // A player from last season: put them on this season's roster first.
      const returning = totals.returning.find((r) => r.lastSeason.playerId === Number(value.slice(2)));
      if (!returning) return;
      try {
        await saveRosterEntry(totals.seasonId, returning.lastSeason.playerId, returning.suggested);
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
    const lines = {} as SeasonPlayerLines;
    // Which on-screen row each sent line came from, to place backend messages.
    const sentRows = {} as Record<SeasonCategory, number[]>;
    for (const category of SEASON_CATEGORIES) {
      lines[category] = [];
      sentRows[category] = [];
      rows[category].forEach((row, index) => {
        const line: SeasonPlayerLine = { playerId: row.playerId ?? 0, values: {} };
        let any = false;
        for (const column of seasonTypedColumns(category)) {
          const text = (row.texts[column.key] ?? "").replace(/,/g, "");
          any ||= text.trim() !== "";
          try {
            line.values[column.key] = parseCell(column, text);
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
      const result = await saveSeasonPlayerTotals(totals.seasonId, lines);
      onSaved(result);
      setRows(rowsFrom(result));
      setSaved(true);
    } catch (e) {
      const parts = e instanceof CommandError && e.field ? e.field.split(".") : [];
      const category = parts[0] as SeasonCategory;
      if (parts.length === 3 && SEASON_CATEGORIES.includes(category)) {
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
        <CardTitle>
          {year} player totals · {totals.team?.schoolName}
        </CardTitle>
        <CardDescription>
          Season passing, rushing, receiving, and defense lines, as the game's season player tables show them. Choose
          players from the {year} roster, or add a new one. Averages, percentages, and total tackles are calculated.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate aria-label="Player season totals" className="grid gap-6">
          {SEASON_CATEGORIES.map((category) => (
            <CategoryTable
              key={category}
              name={category}
              label={SEASON_CATEGORY_LABELS[category]}
              addLabel={ADD_LABELS[category]}
              columns={SEASON_COLUMNS[category]}
              choices={choices}
              flags={new Map()}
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
              rowNote={(row) => {
                const note = gamesNote(category, row, totals);
                return note && <p className="mt-1 w-52 text-xs text-muted-foreground">{note}</p>;
              }}
            >
              {adding?.category === category && (
                <NewPlayerForm
                  seasonId={totals.seasonId}
                  year={year}
                  onAdded={async (playerId) => {
                    await onRosterChanged();
                    update(category, adding.rowId, (r) => ({ ...r, playerId }));
                    setAdding(null);
                  }}
                  onCancel={() => setAdding(null)}
                  roster={totals.roster}
                />
              )}
            </CategoryTable>
          ))}
          {tableNotes.length > 0 && (
            <ul aria-label="Player tables to check" className="grid gap-1 text-sm text-warning">
              {tableNotes.map((issue) => (
                <li key={issue.message} className="flex gap-2">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {issue.message}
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
              {saving ? "Saving…" : "Save player totals"}
            </Button>
            {saved && <span className="text-sm text-success">Saved.</span>}
          </div>
        </form>
        <FromGames totals={totals} />
      </CardContent>
    </Card>
  );
}

/**
 * What the recorded games add up to for players with no saved season line in a category, so the season shows the
 * games' totals until the game's own are saved. Read only: they aren't season totals.
 */
function FromGames({ totals }: { totals: SeasonTotals }) {
  const roster = new Map(totals.roster.map((r) => [r.playerId, r]));
  const groups = SEASON_CATEGORIES.flatMap((category) => {
    const saved = new Set(totals.players[category].map((l) => l.playerId));
    const lines = totals.gameTotals[category].filter((l) => !saved.has(l.playerId));
    return lines.length > 0 && COMPARED[category].length > 0 ? [{ category, lines }] : [];
  });
  if (groups.length === 0) return null;
  return (
    <section aria-labelledby="from-games" className="mt-8 grid gap-4">
      <div>
        <h3 id="from-games" className="text-sm font-semibold">
          From your recorded games
        </h3>
        <p className="text-sm text-muted-foreground">
          Players with no saved season line yet, with what their recorded games add up to. These aren't saved; add the
          player above to save the game's season totals.
        </p>
      </div>
      {groups.map(({ category, lines }) => (
        <div key={category} className="relative overflow-x-auto">
          <table className="text-sm" aria-label={`${SEASON_CATEGORY_LABELS[category]} from recorded games`}>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">{SEASON_CATEGORY_LABELS[category]}</th>
                <th className="px-3 py-2 text-right font-medium">Games</th>
                {COMPARED[category].map(([key, label]) => (
                  <th key={key} className="px-3 py-2 text-right font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => {
                const entry = roster.get(line.playerId);
                return (
                  <tr key={line.playerId} className="border-b last:border-0">
                    <th scope="row" className="px-3 py-2 text-left font-normal whitespace-nowrap">
                      {entry ? playerName(entry) : "Unknown player"}
                    </th>
                    <td className="px-3 py-2 text-right tabular-nums">{line.values.games ?? "–"}</td>
                    {COMPARED[category].map(([key]) => (
                      <td key={key} className="px-3 py-2 text-right tabular-nums">
                        {line.values[key]?.toLocaleString() ?? "–"}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}
    </section>
  );
}
