import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Medal, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";

import { ImportButton } from "@/components/ImportButton";
import { NoDynasty } from "@/components/NoDynasty";
import { PageHeader } from "@/components/PageHeader";
import { ScreenshotReader, summaryText } from "@/components/ScreenshotReader";
import { SeasonPicker } from "@/components/SeasonPicker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { useSeasons } from "@/hooks/useSeasons";
import { NATIONAL_STATS, formatValue, playerValue, statInfo } from "@/lib/nationalStats";
import { READ_CLASSES } from "@/lib/readMarks";
import { cn } from "@/lib/utils";
import { getNationalRanks, saveNationalRanks } from "@/services/nationalRanks";
import { readNationalRankScreenshots } from "@/services/recognition";
import { getSeasonTotals } from "@/services/seasonStats";
import { CommandError } from "@/services/tauri";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { NationalRank, NationalRanks, NationalStat, RecognizedNationalRanks, RecognizedRank } from "@/types/nationalRanks";
import type { RosterEntry } from "@/types/roster";
import type { SeasonTotals } from "@/types/seasonStats";

import { SeasonStatsNav } from "./SeasonStatsNav";

/** The best ranks get the school's color. */
const TOP = 10;

function playerName(entry: RosterEntry | undefined): string {
  if (!entry) return "Unknown player";
  return entry.firstName ? `${entry.firstName} ${entry.lastName}` : entry.lastName;
}

/** Season stats > National leaders: where your players rank in the country. */
export function NationalLeadersPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const { seasons, seasonId, setSeasonId, error: seasonsError } = useSeasons(dynastyId, active?.seasonCount ?? 0);
  const [data, setData] = useState<{ ranks: NationalRanks; totals: SeasonTotals } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  /** The ranks editor, with the read it was opened for (a new read reopens it). */
  const [editor, setEditor] = useState<{ key: number; read: RecognizedNationalRanks | null } | null>(null);

  const load = useCallback(async (id: number) => {
    try {
      const [ranks, totals] = await Promise.all([getNationalRanks(id), getSeasonTotals(id)]);
      setData({ ranks, totals });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    setEditor(null);
    if (seasonId !== null) void load(seasonId);
  }, [seasonId, load]);

  const description = "Where your players rank in the country, from the game's national season statistics tables.";
  if (!active) {
    return (
      <>
        <PageHeader title="Season stats" description={description} />
        {dynastyStatus !== "loading" && (
          <NoDynasty icon={Medal} description="Start a dynasty to keep its players' national ranks." />
        )}
      </>
    );
  }

  const season = seasons?.find((s) => s.id === seasonId) ?? null;
  const current = data && data.ranks.seasonId === seasonId ? data : null;
  const team = current?.ranks.team ?? null;

  return (
    <>
      <PageHeader
        title="Season stats"
        description={description}
        actions={
          team && (
            <>
              {editor === null && (
                <Button variant="outline" onClick={() => setEditor({ key: Date.now(), read: null })}>
                  <Pencil />
                  Edit ranks
                </Button>
              )}
              <ImportButton open={importOpen} onClick={() => setImportOpen(!importOpen)} />
            </>
          )
        }
      />
      <SeasonStatsNav />
      <SeasonPicker seasons={seasons} seasonId={seasonId} onChange={setSeasonId} />
      {(error ?? seasonsError) && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {error ?? seasonsError}
        </p>
      )}
      {season && current && !team && (
        <p className="text-sm text-muted-foreground">
          The coach had no team in {season.year}, so there are no national ranks to record.
        </p>
      )}
      {season && current && team && seasonId !== null && (
        <div className="grid gap-6">
          <ScreenshotReader
            key={seasonId}
            open={importOpen}
            onOpenChange={setImportOpen}
            description={`Add screenshots of the game's season player tables (Passing, Rushing, Receiving or Defense) switched to National, sorted by the statistic you want: yards, touchdowns, receptions, tackles, tackles for loss, sacks or interceptions. Start at the top of each list, and scroll for more; a list can span several screenshots. Only ${team.schoolName}'s players are kept. Check the ranks below, then save; nothing is saved until you do. Screenshots are read on this computer and never kept.`}
            read={(files) => readNationalRankScreenshots(seasonId, files)}
            onRead={(read) => {
              if (read.stats.length > 0) setEditor({ key: Date.now(), read });
            }}
            summary={(read) => <ReadSummary read={read} />}
          />
          {editor && (
            <RanksEditor
              key={editor.key}
              seasonId={seasonId}
              saved={current.ranks.ranks}
              totals={current.totals}
              read={editor.read}
              onSaved={(ranks) => {
                setData({ ranks, totals: current.totals });
                setEditor(null);
              }}
              onCancel={() => setEditor(null)}
            />
          )}
          <LeaderBoard year={season.year} school={team.schoolName} ranks={current.ranks.ranks} totals={current.totals} />
        </div>
      )}
    </>
  );
}

function LeaderBoard({
  year,
  school,
  ranks,
  totals,
}: {
  year: number;
  school: string;
  ranks: NationalRank[];
  totals: SeasonTotals;
}) {
  const roster = new Map(totals.roster.map((e) => [e.playerId, e]));
  const ranked = NATIONAL_STATS.filter((info) => ranks.some((r) => r.stat === info.stat));
  const unranked = NATIONAL_STATS.filter((info) => !ranks.some((r) => r.stat === info.stat));
  return (
    <section aria-label={`${year} national leaders`} className="grid gap-4">
      <div>
        <h2 className="text-lg font-semibold">
          {year} national leaders · {school}
        </h2>
        <p className="text-sm text-muted-foreground">
          {ranks.length === 0
            ? "No national ranks yet. Import screenshots of the game's national tables, or add ranks by hand."
            : "Your players' places in the country. Values are your season totals, or your recorded games where none are saved."}
        </p>
      </div>
      {ranked.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {ranked.map((info) => (
            <Card key={info.stat} className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="text-base">{info.label}</CardTitle>
              </CardHeader>
              <CardContent className="px-4">
                <ol aria-label={info.label} className="grid gap-2">
                  {ranks
                    .filter((r) => r.stat === info.stat)
                    .map((r) => {
                      const entry = roster.get(r.playerId);
                      const value = playerValue(info.stat, r.playerId, totals.players, totals.gameTotals);
                      return (
                        <li key={r.playerId} className="flex items-center gap-3">
                          <span
                            className={cn(
                              "flex h-9 min-w-12 items-center justify-center rounded-md px-2 text-sm font-bold tabular-nums",
                              r.rank <= TOP ? "bg-primary text-primary-foreground" : "bg-muted text-foreground",
                            )}
                          >
                            No. {r.rank}
                          </span>
                          <span className="grid min-w-0 flex-1">
                            <span className="truncate font-medium">{playerName(entry)}</span>
                            {entry?.position && <span className="text-xs text-muted-foreground">{entry.position}</span>}
                          </span>
                          <span className="text-sm font-semibold tabular-nums">{formatValue(value)}</span>
                        </li>
                      );
                    })}
                </ol>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {ranks.length > 0 && unranked.length > 0 && (
        <p className="text-sm text-muted-foreground">
          No ranks recorded for {unranked.map((s) => s.label.toLowerCase()).join(", ")}.
        </p>
      )}
    </section>
  );
}

interface Row {
  key: number;
  stat: NationalStat;
  playerId: string;
  rank: string;
  /** The row as read from a screenshot, until saved. */
  read: RecognizedRank | null;
}

let nextKey = 1;

function rowsFor(saved: NationalRank[], read: RecognizedNationalRanks | null): Row[] {
  const kept = saved.filter((r) => !read?.stats.includes(r.stat));
  const rows: Row[] = kept.map((r) => ({
    key: nextKey++,
    stat: r.stat,
    playerId: String(r.playerId),
    rank: String(r.rank),
    read: null,
  }));
  for (const r of read?.ranks ?? []) {
    rows.push({
      key: nextKey++,
      stat: r.stat,
      playerId: r.player.kind === "roster" ? String(r.player.playerId) : "",
      rank: String(r.rank),
      read: r,
    });
  }
  const order = (stat: NationalStat) => NATIONAL_STATS.findIndex((s) => s.stat === stat);
  return rows.sort((a, b) => order(a.stat) - order(b.stat) || Number(a.rank) - Number(b.rank));
}

function RanksEditor({
  seasonId,
  saved,
  totals,
  read,
  onSaved,
  onCancel,
}: {
  seasonId: number;
  saved: NationalRank[];
  totals: SeasonTotals;
  read: RecognizedNationalRanks | null;
  onSaved: (ranks: NationalRanks) => void;
  onCancel: () => void;
}) {
  const [rows, setRows] = useState<Row[]>(() => rowsFor(saved, read));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const roster = [...totals.roster].sort((a, b) => playerName(a).localeCompare(playerName(b)));

  function update(key: number, change: Partial<Row>) {
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...change } : r)));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setErrors({});
    setFormError(null);
    const ranks: NationalRank[] = [];
    for (const [i, row] of rows.entries()) {
      if (row.playerId === "") {
        setErrors({ [`${i}.playerId`]: "Choose a player." });
        return;
      }
      const rank = Number(row.rank.trim());
      if (!/^\d+$/.test(row.rank.trim()) || rank < 1 || rank > 999) {
        setErrors({ [`${i}.rank`]: "Enter a rank from 1 to 999." });
        return;
      }
      ranks.push({ playerId: Number(row.playerId), stat: row.stat, rank });
    }
    setSaving(true);
    try {
      onSaved(await saveNationalRanks(seasonId, ranks));
    } catch (e) {
      const field = e instanceof CommandError ? e.field : undefined;
      const match = field?.match(/^ranks\.(\d+)\.(\w+)$/);
      if (match) setErrors({ [`${match[1]}.${match[2]}`]: (e as Error).message });
      else setFormError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>National ranks</CardTitle>
        <CardDescription>
          {read
            ? "Read from your screenshots and tinted gold; ranks for the other statistics are kept. Check each one, then save."
            : "Your players' ranks in the country. A rank shared with other players (a tie) is entered as the same number."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} noValidate aria-label="National ranks" className="grid gap-4">
          {read && read.notes.length > 0 && (
            <ul className="grid gap-1 text-sm text-muted-foreground">
              {read.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No ranks. Add one below.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full max-w-5xl text-sm">
                <thead className="border-b text-left text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2 pr-3 font-medium">Statistic</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Player</th>
                    <th scope="col" className="py-2 pr-3 font-medium">Rank</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Value</th>
                    <th scope="col" className="py-2">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {rows.map((row, i) => {
                    const info = statInfo(row.stat);
                    const label = `${info.label} rank ${i + 1}`;
                    const flagged = (row.read?.issues.length ?? 0) > 0;
                    const value =
                      row.read?.value ??
                      (row.playerId ? playerValue(row.stat, Number(row.playerId), totals.players, totals.gameTotals) : null);
                    const marks = {
                      "data-read": row.read ? "true" : undefined,
                      "data-flagged": flagged ? "true" : undefined,
                    };
                    const choices =
                      row.read?.player.kind === "several"
                        ? roster.filter((e) => row.read!.player.kind === "several" && row.read!.player.playerIds.includes(e.playerId))
                        : roster;
                    return (
                      <tr key={row.key} className="align-top">
                        <td className="py-2 pr-3">
                          <NativeSelect
                            aria-label={`${label}: statistic`}
                            className={READ_CLASSES}
                            value={row.stat}
                            data-read={marks["data-read"]}
                            onChange={(e) => update(row.key, { stat: e.target.value as NationalStat })}
                          >
                            {NATIONAL_STATS.map((s) => (
                              <option key={s.stat} value={s.stat}>
                                {s.label}
                              </option>
                            ))}
                          </NativeSelect>
                          {errors[`${i}.stat`] && <p className="mt-1 text-xs text-destructive">{errors[`${i}.stat`]}</p>}
                        </td>
                        <td className="py-2 pr-3">
                          <NativeSelect
                            aria-label={`${label}: player`}
                            className={READ_CLASSES}
                            value={row.playerId}
                            aria-invalid={errors[`${i}.playerId`] ? true : undefined}
                            {...marks}
                            onChange={(e) => update(row.key, { playerId: e.target.value })}
                          >
                            <option value="">Choose a player</option>
                            {(choices.length > 0 ? choices : roster).map((e) => (
                              <option key={e.playerId} value={e.playerId}>
                                {playerName(e)}
                                {e.position ? ` (${e.position})` : ""}
                              </option>
                            ))}
                          </NativeSelect>
                          {row.read && (
                            <p className="mt-1 text-xs text-muted-foreground">
                              Read as {row.read.screenName}
                              {row.read.position ? ` (${row.read.position})` : ""}
                            </p>
                          )}
                          {row.read?.issues.map((issue) => (
                            <p key={issue} className="mt-1 flex gap-1 text-xs text-warning">
                              <TriangleAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
                              {issue}
                            </p>
                          ))}
                          {errors[`${i}.playerId`] && (
                            <p className="mt-1 text-xs text-destructive">{errors[`${i}.playerId`]}</p>
                          )}
                        </td>
                        <td className="w-28 py-2 pr-3">
                          <Input
                            aria-label={`${label}: rank`}
                            inputMode="numeric"
                            className={cn("tabular-nums", READ_CLASSES)}
                            value={row.rank}
                            aria-invalid={errors[`${i}.rank`] ? true : undefined}
                            data-read={marks["data-read"]}
                            onChange={(e) => update(row.key, { rank: e.target.value })}
                          />
                          {errors[`${i}.rank`] && <p className="mt-1 text-xs text-destructive">{errors[`${i}.rank`]}</p>}
                        </td>
                        <td className="py-2 pr-3 pt-4 text-right tabular-nums">{formatValue(value)}</td>
                        <td className="py-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove ${label}`}
                            onClick={() => setRows((all) => all.filter((r) => r.key !== row.key))}
                          >
                            <Trash2 />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setRows((all) => [...all, { key: nextKey++, stat: "passing_yards", playerId: "", rank: "", read: null }])
              }
            >
              <Plus />
              Add a rank
            </Button>
          </div>
          {formError && (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          )}
          <div className="flex gap-3">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save national ranks"}
            </Button>
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function ReadSummary({ read }: { read: RecognizedNationalRanks }) {
  const lists = read.stats.length;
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
        {lists === 0
          ? "No national lists were read, so nothing was filled in."
          : `${lists === 1 ? "1 list" : `${lists} lists`} read (${read.stats
              .map((s) => statInfo(s).label.toLowerCase())
              .join(", ")}), with ${
              read.ranks.length === 1 ? "1 of your players" : `${read.ranks.length} of your players`
            }. Check them below, then save.`}
      </p>
    </div>
  );
}
