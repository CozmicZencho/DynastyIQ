import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Sigma, TriangleAlert } from "lucide-react";

import { NoDynasty } from "@/components/NoDynasty";
import { ImportButton } from "@/components/ImportButton";
import { PageHeader } from "@/components/PageHeader";
import { ScreenshotReader, summaryText } from "@/components/ScreenshotReader";
import { SeasonPicker } from "@/components/SeasonPicker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { useSeasons } from "@/hooks/useSeasons";
import { confidenceText, isFairlySure } from "@/lib/confidence";
import { READ_CLASSES } from "@/lib/readMarks";
import { cn } from "@/lib/utils";
import { readSeasonScreenshots } from "@/services/recognition";
import { getSeasonTotals, saveSeasonTotals } from "@/services/seasonStats";
import { SEASON_CATEGORIES, SEASON_CATEGORY_LABELS } from "@/lib/seasonPlayerColumns";
import { SeasonPlayersCard } from "./SeasonPlayers";
import { SeasonStatsNav } from "./SeasonStatsNav";
import { CommandError } from "@/services/tauri";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { RecognizedSeasonTotals } from "@/types/recognition";
import type { SeasonStatField, SeasonTotals, TeamSeasonStats } from "@/types/seasonStats";

/** The form's fields, grouped like the game's tables. Values the game calculates are shown, not typed. */
const GROUPS: { title: string; fields: [SeasonStatField, string][] }[] = [
  {
    title: "Offense",
    fields: [
      ["games", "Games played"],
      ["points", "Points"],
      ["totalYards", "Total yards"],
      ["passYards", "Passing yards"],
      ["passTds", "Passing TDs"],
      ["rushYards", "Rushing yards"],
      ["rushTds", "Rushing TDs"],
      ["firstDowns", "First downs"],
    ],
  },
  {
    title: "Defense",
    fields: [
      ["pointsAllowed", "Points allowed"],
      ["yardsAllowed", "Yards allowed"],
      ["passYardsAllowed", "Passing yards allowed"],
      ["rushYardsAllowed", "Rushing yards allowed"],
      ["sacks", "Sacks"],
    ],
  },
  {
    title: "Turnovers",
    fields: [
      ["interceptionsThrown", "Interceptions thrown"],
      ["fumblesLost", "Fumbles lost"],
      ["interceptions", "Interceptions"],
      ["fumblesRecovered", "Fumbles recovered"],
    ],
  },
];
const FIELDS = GROUPS.flatMap((g) => g.fields.map(([field]) => field));
/** Fields that are per game on the game's screen; shown next to the total once games played is filled in. */
const PER_GAME: SeasonStatField[] = ["points", "totalYards", "passYards", "rushYards", "pointsAllowed", "yardsAllowed"];
/** Yardage can be negative; everything else is a count. */
const MAY_BE_NEGATIVE = new Set<SeasonStatField>([
  "totalYards",
  "passYards",
  "rushYards",
  "yardsAllowed",
  "passYardsAllowed",
  "rushYardsAllowed",
]);

type Draft = Record<SeasonStatField, string>;

function toDraft(stats: TeamSeasonStats): Draft {
  return Object.fromEntries(FIELDS.map((f) => [f, stats[f] === null ? "" : String(stats[f])])) as Draft;
}

/** What was read from screenshots, shown until the form is saved. */
interface ReadMarks {
  filled: Set<string>;
  flagged: Set<string>;
  confidence: Partial<Record<string, number>>;
  notes: string[];
}

export function SeasonStatsPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const { seasons, seasonId, setSeasonId, error: seasonsError } = useSeasons(dynastyId, active?.seasonCount ?? 0);
  const [totals, setTotals] = useState<SeasonTotals | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const load = useCallback(async (id: number) => {
    try {
      setTotals(await getSeasonTotals(id));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (seasonId !== null) void load(seasonId);
  }, [seasonId, load]);

  const description = "Your team's and players' season totals, from the game's season statistics tables.";
  if (!active) {
    return (
      <>
        <PageHeader title="Season stats" description={description} />
        {dynastyStatus !== "loading" && (
          <NoDynasty icon={Sigma} description="Start a dynasty to record its season totals." />
        )}
      </>
    );
  }
  const season = seasons?.find((s) => s.id === seasonId) ?? null;
  return (
    <>
      <PageHeader
        title="Season stats"
        description={description}
        actions={
          totals?.team &&
          totals.seasonId === seasonId && <ImportButton open={importOpen} onClick={() => setImportOpen(!importOpen)} />
        }
      />
      <SeasonStatsNav />
      <SeasonPicker seasons={seasons} seasonId={seasonId} onChange={setSeasonId} />
      {(error ?? seasonsError) && (
        <p role="alert" className="mb-4 text-sm text-destructive">
          {error ?? seasonsError}
        </p>
      )}
      {totals && season && totals.seasonId === season.id && (
        <SeasonTotalsForm
          key={totals.seasonId}
          totals={totals}
          year={season.year}
          onSaved={setTotals}
          onReload={() => load(season.id)}
          importOpen={importOpen}
          onImportOpenChange={setImportOpen}
        />
      )}
    </>
  );
}

/** Whether a read note is about a player table rather than the team tables. */
function aboutPlayers(message: string): boolean {
  return SEASON_CATEGORIES.some((c) => message.startsWith(`${SEASON_CATEGORY_LABELS[c]}:`));
}

function SeasonTotalsForm({
  totals,
  year,
  onSaved,
  onReload,
  importOpen,
  onImportOpenChange,
}: {
  totals: SeasonTotals;
  year: number;
  onSaved: (totals: SeasonTotals) => void;
  onReload: () => Promise<void>;
  importOpen: boolean;
  onImportOpenChange: (open: boolean) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(totals.stats));
  const [marks, setMarks] = useState<ReadMarks | null>(null);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  // The latest read, and how many reads so far: a new read refills the player card.
  const [lastRead, setLastRead] = useState<{ read: RecognizedSeasonTotals; count: number } | null>(null);

  if (!totals.team) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{year} season totals</CardTitle>
          <CardDescription>Your coach had no team in {year}, so there are no season totals to record.</CardDescription>
        </CardHeader>
      </Card>
    );
  }
  const team = totals.team;

  function applyRead(read: RecognizedSeasonTotals) {
    setLastRead((last) => ({ read, count: (last?.count ?? 0) + 1 }));
    if (Object.keys(read.stats).length === 0 && !read.issues.some((i) => !aboutPlayers(i.message))) return;
    const next = { ...draft };
    for (const field of FIELDS) {
      const value = read.stats[field];
      if (value !== undefined) next[field] = String(value);
    }
    setDraft(next);
    setMarks({
      filled: new Set(Object.keys(read.stats)),
      flagged: new Set(read.issues.flatMap((i) => (i.field ? [i.field] : []))),
      confidence: read.confidence,
      notes: read.issues.filter((i) => !aboutPlayers(i.message)).map((i) => i.message),
    });
    setSaved(false);
    setErrors({});
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    setErrors({});
    const stats = {} as TeamSeasonStats;
    for (const field of FIELDS) {
      const text = draft[field].trim().replace(/,/g, "");
      if (text === "") {
        stats[field] = null;
        continue;
      }
      if (!(MAY_BE_NEGATIVE.has(field) ? /^-?\d+$/ : /^\d+$/).test(text)) {
        setErrors({ [field]: "Enter a whole number." });
        return;
      }
      stats[field] = Number(text);
    }
    setSaving(true);
    try {
      const result = await saveSeasonTotals(totals.seasonId, stats);
      setMarks(null);
      setSaved(true);
      onSaved(result);
    } catch (e) {
      const field = e instanceof CommandError ? e.field : undefined;
      if (field && (FIELDS as string[]).includes(field)) setErrors({ [field]: (e as Error).message });
      else setFormError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const games = Number(draft.games);
  const perGame = (field: SeasonStatField) => {
    const value = Number(draft[field].replace(/,/g, ""));
    if (!PER_GAME.includes(field) || !games || draft[field].trim() === "" || Number.isNaN(value)) return null;
    return `${(value / games).toFixed(1)} per game`;
  };
  const number = (field: SeasonStatField) => {
    const text = draft[field].trim();
    return text === "" || !/^\d+$/.test(text) ? null : Number(text);
  };
  const giveaways = [number("interceptionsThrown"), number("fumblesLost")];
  const takeaways = [number("interceptions"), number("fumblesRecovered")];
  const margin =
    [...giveaways, ...takeaways].every((v) => v !== null) &&
    takeaways[0]! + takeaways[1]! - (giveaways[0]! + giveaways[1]!);

  return (
    <div className="grid gap-6">
      <ScreenshotReader
        open={importOpen}
        onOpenChange={onImportOpenChange}
        description={`Add screenshots of the game's season statistics tables: the team tables (Offense, Defense and Turnovers, with ${team.schoolName}'s row showing; only that row is read) and ${team.schoolName}'s player tables (Passing, Rushing, Receiving and Defense). Scroll for the rest of a table and add that screenshot too. Check the values below, then save each card; nothing is saved until you do. Screenshots are read on this computer and never kept.`}
        read={(files) => readSeasonScreenshots(totals.seasonId, files)}
        onRead={applyRead}
        summary={(read) => <SeasonReadSummary read={read} />}
      />
      <Card>
        <CardHeader>
          <CardTitle>
            {year} season totals · {team.schoolName}
          </CardTitle>
          <CardDescription>
            Every value is optional. Averages and turnover margin are worked out from these, so they aren't typed. An
            empty box shows in grey what your recorded games add up to so far; that isn't saved, and it grows as you
            record games. Once you save the game's season total, your games can add up to it but never past it.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={save} noValidate aria-label="Season totals" className="grid gap-6">
            {GROUPS.map((group) => (
              <fieldset key={group.title} className="grid gap-3">
                <legend className="mb-2 text-sm font-semibold">{group.title}</legend>
                <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
                  {group.fields.map(([field, label]) => {
                    const flagged = marks?.flagged.has(field) ?? false;
                    const filled = marks?.filled.has(field) ?? false;
                    const confidence = marks?.confidence[field];
                    const fromGames = totals.teamGameTotals[field] ?? null;
                    const gamesNote =
                      fromGames !== null && draft[field].trim() !== "" && Number(draft[field].replace(/,/g, "")) !== fromGames
                        ? `Recorded games: ${fromGames.toLocaleString()}`
                        : null;
                    return (
                      <div key={field} className="grid content-start gap-1.5">
                        <Label htmlFor={`season-${field}`}>{label}</Label>
                        <Input
                          id={`season-${field}`}
                          inputMode="numeric"
                          className={cn("tabular-nums", READ_CLASSES)}
                          value={draft[field]}
                          placeholder={fromGames === null ? undefined : String(fromGames)}
                          aria-describedby={fromGames === null ? undefined : `season-${field}-games`}
                          aria-invalid={errors[field] ? true : undefined}
                          data-read={filled ? "true" : undefined}
                          data-flagged={flagged ? "true" : undefined}
                          data-unsure={!flagged && filled && isFairlySure(confidence) ? "true" : undefined}
                          title={filled ? confidenceText(confidence) : undefined}
                          onChange={(e) => {
                            setDraft({ ...draft, [field]: e.target.value });
                            setSaved(false);
                          }}
                        />
                        {fromGames !== null && (
                          <span id={`season-${field}-games`} className="sr-only">
                            Recorded games add up to {fromGames}.
                          </span>
                        )}
                        {errors[field] ? (
                          <p className="text-xs text-destructive">{errors[field]}</p>
                        ) : (
                          <>
                            {perGame(field) && <p className="text-xs text-muted-foreground">{perGame(field)}</p>}
                            {gamesNote && <p className="text-xs text-muted-foreground">{gamesNote}</p>}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
                {group.title === "Turnovers" && margin !== false && (
                  <p className="text-sm text-muted-foreground">Turnover margin: {margin > 0 ? `+${margin}` : margin}</p>
                )}
              </fieldset>
            ))}

            {marks && marks.notes.length > 0 && (
              <ul aria-label="Values to check" className="grid gap-1 text-sm text-warning">
                {marks.notes.map((note) => (
                  <li key={note} className="flex gap-2">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {note}
                  </li>
                ))}
              </ul>
            )}
            {formError && (
              <p role="alert" className="text-sm text-destructive">
                {formError}
              </p>
            )}
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save season totals"}
              </Button>
              {saved && <span className="text-sm text-success">Saved.</span>}
            </div>
          </form>
        </CardContent>
      </Card>
      <SeasonPlayersCard
        key={lastRead?.count ?? 0}
        totals={totals}
        year={year}
        read={lastRead?.read ?? null}
        onSaved={onSaved}
        onRosterChanged={onReload}
      />
    </div>
  );
}

function SeasonReadSummary({ read }: { read: RecognizedSeasonTotals }) {
  const count = Object.keys(read.stats).length;
  const players = SEASON_CATEGORIES.reduce((n, c) => n + read.players[c].length, 0);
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
        {count === 0 && players === 0
          ? "Nothing was read, so nothing was filled in."
          : `${[
              count > 0 && `${count === 1 ? "1 team value" : `${count} team values`}`,
              players > 0 && `${players === 1 ? "1 player row" : `${players} player rows`}`,
            ]
              .filter(Boolean)
              .join(" and ")} read. They are tinted gold below; check them against the screenshots, then save.`}
      </p>
    </div>
  );
}
