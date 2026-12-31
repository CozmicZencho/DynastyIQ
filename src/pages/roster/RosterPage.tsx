import { Fragment, useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { LayoutGrid, Pencil, Rows3, Trash2, UserPlus, Users } from "lucide-react";

import { Field } from "@/components/Field";
import { ImportButton } from "@/components/ImportButton";
import { NoDynasty } from "@/components/NoDynasty";
import { PageHeader } from "@/components/PageHeader";
import { ScreenshotReader } from "@/components/ScreenshotReader";
import { SeasonPicker } from "@/components/SeasonPicker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { useFormErrors } from "@/hooks/useFormErrors";
import { useSeasons } from "@/hooks/useSeasons";
import { playerFromSearch } from "@/lib/chartLinks";
import { plural } from "@/lib/format";
import { readRosterScreenshots } from "@/services/recognition";
import { addRosterPlayer, getRoster, removeRosterEntry, renamePlayer, saveRosterEntry } from "@/services/roster";
import { CommandError } from "@/services/tauri";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import { useUiStore } from "@/stores/uiStore";
import { cn } from "@/lib/utils";
import { POSITIONS } from "@/lib/positions";
import type { RecognizedRoster } from "@/types/recognition";
import type { ClassYear, DevTrait, RosterEntry, RosterEntryInput, ReturningPlayer, SeasonRoster } from "@/types/roster";

import { RosterCards } from "./RosterCards";
import { TeamRatingsCard } from "./TeamRatings";
import { CLASSES, DEV_LABELS, DEV_TRAITS, RosterImport, RosterReadSummary, type Redshirt } from "./RosterImport";

function redshirtOf(entry: { redshirting: boolean; redshirted: boolean }): Redshirt {
  if (entry.redshirting) return "redshirting";
  return entry.redshirted ? "redshirted" : "none";
}

/** "FR (RS)", as the game shows it. */
export function classLabel(entry: { classYear: ClassYear | null; redshirted: boolean }): string {
  if (!entry.classYear) return "—";
  return entry.redshirted ? `${entry.classYear} (RS)` : entry.classYear;
}

/** Brings the row a chart click linked to into view. */
function scrollToRow(row: HTMLTableRowElement | null) {
  row?.scrollIntoView?.({ block: "center" });
}

function playerName(entry: { firstName: string | null; lastName: string }): string {
  return entry.firstName ? `${entry.firstName} ${entry.lastName}` : entry.lastName;
}

export function RosterPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const { seasons, seasonId, setSeasonId, error: seasonsError } = useSeasons(dynastyId, active?.seasonCount ?? 0);
  // A chart click links to a player's card (`?season=2027&player=12`).
  const [params] = useSearchParams();
  const pickedPlayerId = playerFromSearch(params);

  const [roster, setRoster] = useState<SeasonRoster | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const view = useUiStore((state) => state.rosterView);
  const setView = useUiStore((state) => state.setRosterView);
  /** Players read from screenshots, waiting for review; `key` starts the review afresh on each read. */
  const [read, setRead] = useState<{ key: number; roster: RecognizedRoster } | null>(null);

  const load = useCallback(async (id: number) => {
    try {
      setRoster(await getRoster(id));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    setAdding(false);
    setEditingId(null);
    setRemovingId(null);
    setRead(null);
    if (seasonId !== null) void load(seasonId);
  }, [seasonId, load]);

  if (!active) {
    return (
      <>
        <PageHeader title="Roster" description="Your team's players, season by season." />
        {dynastyStatus !== "loading" && (
          <NoDynasty icon={Users} description="Start a dynasty to keep your team's roster." />
        )}
      </>
    );
  }

  const description = roster
    ? [String(roster.season.year), roster.team?.schoolName ?? "No team", plural(roster.players.length, "player")].join(" · ")
    : "Your team's players, season by season.";

  return (
    <>
      <PageHeader
        title="Roster"
        description={description}
        actions={
          roster?.team && (
            <>
              {!adding && (
                <Button variant="outline" onClick={() => setAdding(true)}>
                  <UserPlus />
                  Add player
                </Button>
              )}
              <ImportButton open={importOpen} onClick={() => setImportOpen(!importOpen)} />
            </>
          )
        }
      />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <SeasonPicker seasons={seasons} seasonId={seasonId} onChange={setSeasonId} />
        {roster?.team && <ViewSwitch view={view} onChange={setView} />}
      </div>

      {(error ?? seasonsError) && (
        <p role="alert" className="mb-4 text-sm text-muted-foreground">
          {error ?? seasonsError}
        </p>
      )}

      {roster && !roster.team && (
        <p className="text-sm text-muted-foreground">The coach had no team in {roster.season.year}, so there is no roster.</p>
      )}

      {roster?.team && (
        <div className="space-y-6">
          <ScreenshotReader
            key={roster.season.id}
            open={importOpen}
            onOpenChange={setImportOpen}
            description={`Add screenshots of ${roster.team.schoolName}'s roster screen in the game. Scroll down for the rest of the roster and add those screenshots too. The name, class, redshirt, position, overall, NIL and dev trait are read, and the team's overall, offense and defense from the Rosters screen's title; the players' ratings columns are not. Check the players below, then save; nothing is saved until you do. Screenshots are read on this computer and never kept.`}
            read={(files) => readRosterScreenshots(roster.season.id, files)}
            onRead={(result) => setRead({ key: Date.now(), roster: result })}
            summary={(result) => <RosterReadSummary read={result} />}
          />
          {read &&
            (read.roster.players.length > 0 ||
              Object.values(read.roster.ratings).some((rating) => rating !== null)) && (
            <RosterImport
              key={read.key}
              roster={roster}
              read={read.roster}
              onSaved={(next) => {
                setRoster(next);
                setRead(null);
                setImportOpen(false);
              }}
              onDiscard={() => setRead(null)}
            />
          )}
          <TeamRatingsCard roster={roster} onSaved={setRoster} />
          {adding && (
            <Card>
              <CardHeader>
                <CardTitle>Add a player</CardTitle>
                <CardDescription>
                  Add players as they show up in your games. Only the last name is needed; game screens often show
                  just an initial.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <PlayerForm
                  label="Add a player"
                  submitText="Add player"
                  onCancel={() => setAdding(false)}
                  onSubmit={(player, entry) => addRosterPlayer(roster.season.id, player, entry)}
                  onSaved={(next) => {
                    setRoster(next);
                    setAdding(false);
                  }}
                />
              </CardContent>
            </Card>
          )}

          {view === "cards" && <RosterCards roster={roster} seasons={seasons} pickedPlayerId={pickedPlayerId} />}

          {view === "table" && (
            <Card className="py-0">
              <table className="w-full text-sm">
                <caption className="sr-only">Roster</caption>
                <thead className="border-b text-left text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="w-14 px-4 py-3 font-medium">#</th>
                    <th scope="col" className="px-4 py-3 font-medium">Name</th>
                    <th scope="col" className="px-4 py-3 font-medium">Pos</th>
                    <th scope="col" className="px-4 py-3 font-medium">Class</th>
                    <th scope="col" className="px-4 py-3 font-medium">OVR</th>
                    <th scope="col" className="px-4 py-3 font-medium">NIL</th>
                    <th scope="col" className="px-4 py-3 font-medium">Dev</th>
                    <th scope="col" className="px-4 py-3">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {roster.players.map((entry) => (
                    <Fragment key={entry.id}>
                      <tr
                        aria-current={entry.playerId === pickedPlayerId ? "true" : undefined}
                        className={entry.playerId === pickedPlayerId ? "bg-primary/10" : undefined}
                        ref={entry.playerId === pickedPlayerId ? scrollToRow : undefined}
                      >
                        <td className="px-4 py-2.5 tabular-nums">{entry.jerseyNumber ?? "—"}</td>
                        <td className="px-4 py-2.5 font-medium">{playerName(entry)}</td>
                        <td className="px-4 py-2.5">{entry.position ?? "—"}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          {classLabel(entry)}
                          {entry.redshirting && (
                            <Badge variant="outline" className="ml-2">
                              Redshirting
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums">{entry.overall ?? "—"}</td>
                        <td className="px-4 py-2.5 tabular-nums">{entry.nil ?? "—"}</td>
                        <td className="px-4 py-2.5">{entry.devTrait ? DEV_LABELS[entry.devTrait] : "—"}</td>
                        <td className="px-4 py-1.5 text-right whitespace-nowrap">
                          {removingId === entry.id ? (
                            <RemoveConfirm
                              entry={entry}
                              seasonId={roster.season.id}
                              onCancel={() => setRemovingId(null)}
                              onRemoved={(next) => {
                                setRoster(next);
                                setRemovingId(null);
                              }}
                            />
                          ) : (
                            editingId !== entry.id && (
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Edit ${playerName(entry)}`}
                                  onClick={() => setEditingId(entry.id)}
                                >
                                  <Pencil />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Remove ${playerName(entry)}`}
                                  onClick={() => setRemovingId(entry.id)}
                                >
                                  <Trash2 />
                                </Button>
                              </>
                            )
                          )}
                        </td>
                      </tr>
                      {editingId === entry.id && (
                        <tr className="bg-muted/30">
                          <td colSpan={8} className="px-4 py-4">
                            <PlayerForm
                              label={`Edit ${playerName(entry)}`}
                              submitText="Save"
                              initial={entry}
                              onCancel={() => setEditingId(null)}
                              onSubmit={async (player, input) => {
                                if (player.firstName !== entry.firstName || player.lastName !== entry.lastName) {
                                  await renamePlayer(roster.season.id, entry.playerId, player);
                                }
                                return saveRosterEntry(roster.season.id, entry.playerId, input);
                              }}
                              onSaved={(next) => {
                                setRoster(next);
                                setEditingId(null);
                              }}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
              {roster.players.length === 0 && (
                <p className="px-4 py-6 text-sm text-muted-foreground">
                  No players yet. Add them as they show up in your games, or import screenshots of the game's roster screen.
                </p>
              )}
            </Card>
          )}

          {roster.returning.length > 0 && (
            <ReturningCard roster={roster} onChanged={setRoster} />
          )}
        </div>
      )}
    </>
  );
}

/** Cards or Table: how the roster is shown. Editing happens in the table. */
function ViewSwitch({ view, onChange }: { view: "cards" | "table"; onChange: (view: "cards" | "table") => void }) {
  const options = [
    { value: "cards" as const, label: "Cards", icon: LayoutGrid },
    { value: "table" as const, label: "Table", icon: Rows3 },
  ];
  return (
    <div role="group" aria-label="Roster view" className="mb-6 inline-flex rounded-lg border bg-card p-1">
      {options.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          onClick={() => onChange(value)}
          className={cn(
            "inline-flex min-h-9 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors",
            view === value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon aria-hidden className="size-4" />
          {label}
        </button>
      ))}
    </div>
  );
}

function RemoveConfirm({
  entry,
  seasonId,
  onCancel,
  onRemoved,
}: {
  entry: RosterEntry;
  seasonId: number;
  onCancel: () => void;
  onRemoved: (roster: SeasonRoster) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    try {
      onRemoved(await removeRosterEntry(seasonId, entry.id));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <span className="inline-flex items-center gap-2">
      {error ? (
        <span role="alert" className="text-xs text-destructive whitespace-normal">
          {error}
        </span>
      ) : (
        <span className="text-xs text-muted-foreground">Remove from this roster?</span>
      )}
      {!error && (
        <Button size="sm" variant="destructive" disabled={busy} onClick={() => void remove()}>
          Remove
        </Button>
      )}
      <Button size="sm" variant="outline" disabled={busy} onClick={onCancel}>
        {error ? "Close" : "Cancel"}
      </Button>
    </span>
  );
}

function ReturningCard({ roster, onChanged }: { roster: SeasonRoster; onChanged: (roster: SeasonRoster) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(players: ReturningPlayer[]) {
    setBusy(true);
    setError(null);
    try {
      let next = roster;
      for (const p of players) {
        next = await saveRosterEntry(roster.season.id, p.lastSeason.playerId, p.suggested);
        onChanged(next);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Returning from {roster.season.year - 1}</CardTitle>
        <CardDescription>
          Last season's players with eligibility left. Each moves up a class, or shows (RS) after a redshirt year.
          Players who left or transferred can be skipped.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <table className="w-full text-sm">
          <caption className="sr-only">Returning players</caption>
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 pr-4 font-medium">Name</th>
              <th scope="col" className="py-2 pr-4 font-medium">{roster.season.year - 1}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{roster.season.year}</th>
              <th scope="col" className="py-2">
                <span className="sr-only">Add</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {roster.returning.map((p) => (
              <tr key={p.lastSeason.playerId}>
                <td className="py-2 pr-4 font-medium">{playerName(p.lastSeason)}</td>
                <td className="py-2 pr-4 text-muted-foreground">
                  {[p.lastSeason.position, classLabel(p.lastSeason)].filter(Boolean).join(" · ")}
                  {p.lastSeason.redshirting && " · redshirted"}
                </td>
                <td className="py-2 pr-4">{classLabel(p.suggested)}</td>
                <td className="py-1.5 text-right">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    aria-label={`Add ${playerName(p.lastSeason)}`}
                    onClick={() => void add([p])}
                  >
                    Add
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button disabled={busy} onClick={() => void add(roster.returning)}>
          Add all {roster.returning.length}
        </Button>
      </CardContent>
    </Card>
  );
}

function PlayerForm({
  label,
  submitText,
  initial,
  onSubmit,
  onSaved,
  onCancel,
}: {
  label: string;
  submitText: string;
  initial?: RosterEntry;
  onSubmit: (
    player: { firstName: string | null; lastName: string; position: string | null },
    entry: RosterEntryInput,
  ) => Promise<SeasonRoster>;
  onSaved: (roster: SeasonRoster) => void;
  onCancel: () => void;
}) {
  const [firstName, setFirstName] = useState(initial?.firstName ?? "");
  const [lastName, setLastName] = useState(initial?.lastName ?? "");
  const [position, setPosition] = useState(initial?.position ?? "");
  const [jersey, setJersey] = useState(initial?.jerseyNumber?.toString() ?? "");
  const [classYear, setClassYear] = useState<string>(initial?.classYear ?? "");
  const [overall, setOverall] = useState(initial?.overall?.toString() ?? "");
  const [nil, setNil] = useState(initial?.nil?.toString() ?? "");
  const [devTrait, setDevTrait] = useState<string>(initial?.devTrait ?? "");
  const [redshirt, setRedshirt] = useState<Redshirt>(initial ? redshirtOf(initial) : "none");
  const [saving, setSaving] = useState(false);
  const { errors, formError, clear, show } = useFormErrors();

  const number = (text: string) => (text.trim() === "" ? null : Number(text));

  async function submit(event: FormEvent) {
    event.preventDefault();
    clear();
    for (const [field, text, what] of [
      ["jerseyNumber", jersey, "the jersey number"],
      ["overall", overall, "the overall rating"],
      ["nil", nil, "NIL"],
    ] as const) {
      if (text.trim() !== "" && !Number.isInteger(Number(text))) {
        show(new CommandError(`Enter ${what} as a whole number.`, "validation", field), [field]);
        return;
      }
    }
    setSaving(true);
    try {
      const next = await onSubmit(
        { firstName: firstName.trim() || null, lastName, position: position || null },
        {
          jerseyNumber: number(jersey),
          classYear: (classYear || null) as ClassYear | null,
          redshirting: redshirt === "redshirting",
          redshirted: redshirt === "redshirted",
          position: position || null,
          overall: number(overall),
          nil: number(nil),
          devTrait: (devTrait || null) as DevTrait | null,
        },
      );
      onSaved(next);
    } catch (e) {
      show(e, ["firstName", "lastName", "position", "jerseyNumber", "classYear", "overall", "nil", "devTrait", "redshirting", "redshirted"]);
    } finally {
      setSaving(false);
    }
  }

  // Positions recorded before this list existed still show.
  const positions = position && !POSITIONS.includes(position) ? [position, ...POSITIONS] : POSITIONS;

  return (
    <form onSubmit={submit} noValidate aria-label={label} className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
      <Field label="First name" error={errors.firstName}>
        <Input value={firstName} onChange={(e) => setFirstName(e.target.value)} />
      </Field>
      <Field label="Last name" error={errors.lastName}>
        <Input value={lastName} onChange={(e) => setLastName(e.target.value)} />
      </Field>
      <Field label="Position" error={errors.position}>
        <NativeSelect value={position} onChange={(e) => setPosition(e.target.value)}>
          <option value="">—</option>
          {positions.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Jersey #" error={errors.jerseyNumber}>
        <Input inputMode="numeric" value={jersey} onChange={(e) => setJersey(e.target.value)} />
      </Field>
      <Field label="Class" error={errors.classYear}>
        <NativeSelect value={classYear} onChange={(e) => setClassYear(e.target.value)}>
          <option value="">—</option>
          {CLASSES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Overall" error={errors.overall}>
        <Input inputMode="numeric" value={overall} onChange={(e) => setOverall(e.target.value)} />
      </Field>
      <Field label="NIL" error={errors.nil}>
        <Input inputMode="numeric" value={nil} onChange={(e) => setNil(e.target.value)} />
      </Field>
      <Field label="Dev trait" error={errors.devTrait}>
        <NativeSelect value={devTrait} onChange={(e) => setDevTrait(e.target.value)}>
          <option value="">—</option>
          {DEV_TRAITS.map((t) => (
            <option key={t} value={t}>
              {DEV_LABELS[t]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="sm:col-span-3 lg:col-span-4">
        <Field label="Redshirt" error={errors.redshirting ?? errors.redshirted}>
          <NativeSelect value={redshirt} onChange={(e) => setRedshirt(e.target.value as Redshirt)}>
            <option value="none">Not redshirted</option>
            <option value="redshirting">Redshirting this season</option>
            <option value="redshirted">Already redshirted (RS)</option>
          </NativeSelect>
        </Field>
      </div>
      {formError && (
        <p role="alert" className="text-sm text-destructive sm:col-span-3 lg:col-span-6">
          {formError}
        </p>
      )}
      <div className="flex gap-2 sm:col-span-3 lg:col-span-6">
        <Button type="submit" disabled={saving}>
          {submitText}
        </Button>
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
