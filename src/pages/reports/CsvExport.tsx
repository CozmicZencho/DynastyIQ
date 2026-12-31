import { useState } from "react";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, NativeSelect } from "@/components/ui/input";
import { exportCsv } from "@/services/export";
import type { ExportResult, ExportTable } from "@/types/export";
import type { Season } from "@/types/schedule";

/** The tables, grouped as the app's pages are, with the file each becomes. */
export const EXPORT_GROUPS: { title: string; tables: { table: ExportTable; label: string; file: string }[] }[] = [
  {
    title: "Games",
    tables: [
      { table: "games", label: "Schedule and results", file: "games.csv" },
      { table: "boxScores", label: "Box scores (both teams)", file: "box-scores.csv" },
      { table: "passingLines", label: "Passing lines", file: "game-passing.csv" },
      { table: "rushingLines", label: "Rushing lines", file: "game-rushing.csv" },
      { table: "receivingLines", label: "Receiving lines", file: "game-receiving.csv" },
    ],
  },
  {
    title: "Season totals",
    tables: [
      { table: "teamSeasonTotals", label: "Team totals", file: "season-team-totals.csv" },
      { table: "passingSeasonTotals", label: "Passing", file: "season-passing.csv" },
      { table: "rushingSeasonTotals", label: "Rushing", file: "season-rushing.csv" },
      { table: "receivingSeasonTotals", label: "Receiving", file: "season-receiving.csv" },
      { table: "defenseSeasonTotals", label: "Defense", file: "season-defense.csv" },
    ],
  },
  {
    title: "Players",
    tables: [{ table: "roster", label: "Roster", file: "roster.csv" }],
  },
];

const ALL_TABLES = EXPORT_GROUPS.flatMap((g) => g.tables.map((t) => t.table));

/** Exports the dynasty's games, box scores, player lines, season totals and roster as CSV files. */
export function CsvExport({ dynastyId, seasons }: { dynastyId: number; seasons: Season[] | null }) {
  const [scope, setScope] = useState<string>("all");
  const [picked, setPicked] = useState<Set<ExportTable>>(() => new Set(ALL_TABLES));
  const [exporting, setExporting] = useState(false);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  function toggle(table: ExportTable, on: boolean) {
    setPicked((current) => {
      const next = new Set(current);
      if (on) next.add(table);
      else next.delete(table);
      return next;
    });
  }

  async function run() {
    setExporting(true);
    setError(null);
    setResult(null);
    try {
      const tables = ALL_TABLES.filter((t) => picked.has(t));
      const written = await exportCsv(dynastyId, scope === "all" ? null : Number(scope), tables);
      setResult(written);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  const allPicked = picked.size === ALL_TABLES.length;

  return (
    <Card className="mx-auto max-w-4xl">
      <CardHeader>
        <CardTitle>Export to CSV</CardTitle>
        <CardDescription>
          Save what you've recorded as CSV files for Excel, Google Sheets or any spreadsheet. Each table becomes one
          file, in a new folder in the place you choose. Blank cells were not recorded; percentages and averages are
          left for the spreadsheet to work out.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex items-center gap-3">
          <Label htmlFor="export-seasons">Seasons</Label>
          <NativeSelect
            id="export-seasons"
            className="w-44"
            value={scope}
            onChange={(event) => setScope(event.target.value)}
          >
            <option value="all">All seasons</option>
            {(seasons ?? []).map((season) => (
              <option key={season.id} value={season.id}>
                {season.year}
              </option>
            ))}
          </NativeSelect>
        </div>

        <fieldset className="space-y-3">
          <div className="flex items-center justify-between">
            <legend className="text-sm font-medium">Tables</legend>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setPicked(allPicked ? new Set() : new Set(ALL_TABLES))}
            >
              {allPicked ? "Clear all" : "Pick all"}
            </Button>
          </div>
          <div className="grid gap-6 sm:grid-cols-3">
            {EXPORT_GROUPS.map((group) => (
              <div key={group.title} className="space-y-2">
                <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.title}</p>
                {group.tables.map((t) => (
                  <Label key={t.table} className="font-normal">
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={picked.has(t.table)}
                      onChange={(event) => toggle(t.table, event.target.checked)}
                    />
                    {group.title === "Season totals" ? `Season ${t.label.toLowerCase()}` : t.label}
                  </Label>
                ))}
              </div>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={run} disabled={exporting || picked.size === 0}>
            <Download />
            {exporting ? "Exporting…" : "Export CSV files"}
          </Button>
          {picked.size === 0 && <p className="text-sm text-muted-foreground">Pick at least one table.</p>}
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {result && (
          <div role="status" className="rounded-md border bg-muted/40 p-3 text-sm">
            <p>
              Saved {result.files.length} {result.files.length === 1 ? "file" : "files"} to{" "}
              <span className="font-medium break-all">{result.folder}</span>.
            </p>
            <p className="mt-1 text-muted-foreground">{result.files.join(", ")}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
