import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { ChartPie } from "lucide-react";
import { Link } from "react-router";

import { ChartBesideTable } from "@/components/layout/ChartBesideTable";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, NativeSelect } from "@/components/ui/input";
import { CLICK_HINT, playerPath } from "@/lib/chartLinks";
import {
  concentration,
  type Dependency,
  playerDependency,
  type ShareMeasure,
  shareHistory,
  type ShareSource,
  shareText,
  shareTiles,
} from "@/lib/dependency";
import { getSeasonTotals } from "@/services/seasonStats";
import type { Season } from "@/types/schedule";
import { cellStyle } from "./WeeklyHeatmap";

/** Loads on first use, so Recharts stays out of the app's first download. */
const ShareTreemap = lazy(() => import("./ShareTreemap"));

const MEASURES: Record<ShareMeasure, { label: string; unit: string; noun: string }> = {
  yards: { label: "Yards from scrimmage", unit: "yards", noun: "yards" },
  tds: { label: "Touchdowns scored", unit: "TD", noun: "touchdowns" },
};

interface SeasonDependency {
  seasonId: number;
  year: number;
  /** Null when the coach had no team that season. */
  dependency: Dependency | null;
}

const th = "px-3 py-2.5 font-medium";
const td = "px-3 py-2 tabular-nums";

/** "season totals", "the recorded games", or both, for the note under the card. */
function sourceNote({ rushing, receiving }: Dependency["sources"]): string {
  const text = (source: ShareSource) => (source === "season" ? "saved season totals" : "recorded game lines");
  if (rushing && receiving && rushing !== receiving) {
    return `Rushing from ${text(rushing)}, receiving from ${text(receiving)}.`;
  }
  const one = rushing ?? receiving;
  return one ? `From ${text(one)}.` : "";
}

/**
 * Player dependency: each player's share of the team's yards from scrimmage and touchdowns in the season picked, as a
 * treemap with a table, and the biggest shares season by season over the dynasty.
 */
export function PlayerDependency({ seasons, seasonId }: { seasons: Season[]; seasonId: number }) {
  const [all, setAll] = useState<SeasonDependency[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [measure, setMeasure] = useState<ShareMeasure>("yards");

  useEffect(() => {
    let current = true;
    Promise.all(
      seasons.map(async (season) => {
        const totals = await getSeasonTotals(season.id);
        return { seasonId: season.id, year: season.year, dependency: totals.team ? playerDependency(totals) : null };
      }),
    )
      .then((found) => {
        if (!current) return;
        setAll(found);
        setError(null);
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [seasons]);

  const shown = all?.find((s) => s.seasonId === seasonId) ?? null;
  const info = MEASURES[measure];
  const history = useMemo(
    () =>
      all
        ? shareHistory(
            all.flatMap((s) => (s.dependency ? [{ seasonId: s.seasonId, dependency: s.dependency }] : [])),
            measure,
          )
        : [],
    [all, measure],
  );
  const historySeasons = (all ?? []).filter((s) => s.dependency && s.dependency.players.length > 0);

  if (shown && !shown.dependency) return null;
  const dependency = shown?.dependency ?? null;
  const players = dependency?.players ?? [];
  const lean = concentration(players, measure);
  const tiles = shareTiles(players, measure);

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ChartPie className="size-5 text-primary" />
          Player dependency
        </CardTitle>
        <CardDescription>
          How much of the offense each player produced: their share of the team's yards from scrimmage (rushing plus
          receiving) and of the touchdowns they scored running or catching. Passing isn't added on top, because every
          completion's yards are already a receiver's. Season totals are used where you've saved them, game lines
          otherwise.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {error && <p className="text-sm text-destructive">{error}</p>}
        {shown && players.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No rushing or receiving recorded in {shown.year} yet. Record your players' game lines or season totals to
            see who the offense leans on.
          </p>
        )}
        {shown && dependency && players.length > 0 && (
          <>
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
              <div className="flex items-center gap-3">
                <Label htmlFor="dependency-measure">Share of</Label>
                <NativeSelect
                  id="dependency-measure"
                  className="w-56"
                  value={measure}
                  onChange={(event) => setMeasure(event.target.value as ShareMeasure)}
                >
                  <option value="yards">{MEASURES.yards.label}</option>
                  <option value="tds">{MEASURES.tds.label}</option>
                </NativeSelect>
              </div>
              <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
                <Fact label="Top player">
                  {lean.top ? `${lean.top.name}, ${shareText(lean.top.share)}` : "–"}
                </Fact>
                <Fact label="Top three">{shareText(lean.topThree)}</Fact>
                <Fact label={`Players to reach 75% of ${info.noun}`}>{lean.toThreeQuarters ?? "–"}</Fact>
              </dl>
            </div>
            {tiles.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No {info.noun} scored in {shown.year} yet.
              </p>
            ) : (
              <ChartBesideTable>
                <Suspense fallback={<div className="h-[360px] w-full" />}>
                  <ShareTreemap
                    tiles={tiles}
                    unit={info.unit}
                    label={`Share of ${info.noun} by player, ${shown.year}`}
                    year={shown.year}
                  />
                </Suspense>
                <ShareTable dependency={dependency} year={shown.year} />
              </ChartBesideTable>
            )}
            <p className="text-xs text-muted-foreground">
              {sourceNote(dependency.sources)} Shares are of what your players add up to (
              {dependency.teamYards.toLocaleString()} yards, {dependency.teamTds} touchdowns), so they add to 100%;
              the team's own totals can differ a little, as sacks count as team rushing yards.
            </p>
          </>
        )}
        {history.length > 0 && historySeasons.length > 1 && (
          <ShareHistoryTable
            history={history}
            seasons={historySeasons}
            seasonId={seasonId}
            noun={info.noun}
          />
        )}
      </CardContent>
    </Card>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

/** Every player's yards and touchdowns, and their shares. */
function ShareTable({ dependency, year }: { dependency: Dependency; year: number }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-sm" aria-label={`Player shares of yards and touchdowns, ${year}`}>
        <thead className="border-b text-left text-muted-foreground">
          <tr>
            <th className={th}>Player</th>
            <th className={`${th} text-right`} title="Rushing yards">
              Rush
            </th>
            <th className={`${th} text-right`} title="Receiving yards">
              Rec
            </th>
            <th className={`${th} text-right`} title="Yards from scrimmage">
              Yards
            </th>
            <th className={`${th} text-right`} title="Share of the team's yards">
              Share
            </th>
            <th className={`${th} text-right`} title="Touchdowns scored, rushing and receiving">
              TD
            </th>
            <th className={`${th} text-right`} title="Share of the team's touchdowns">
              Share
            </th>
          </tr>
        </thead>
        <tbody>
          {dependency.players.map((p) => (
            <tr key={p.playerId} className="border-b last:border-0">
              <th scope="row" className={`${td} text-left font-normal whitespace-nowrap`}>
                <Link to={playerPath(year, p.playerId)} className="font-medium hover:underline">
                  {p.name}
                </Link>
                {p.position && <span className="ml-1.5 text-xs text-muted-foreground">{p.position}</span>}
              </th>
              <td className={`${td} text-right`}>{p.rushYards.toLocaleString()}</td>
              <td className={`${td} text-right`}>{p.recYards.toLocaleString()}</td>
              <td className={`${td} text-right font-medium`}>{p.yards.toLocaleString()}</td>
              <td className={`${td} text-right`}>{shareText(p.yardShare)}</td>
              <td className={`${td} text-right font-medium`}>{p.tds}</td>
              <td className={`${td} text-right`}>{shareText(p.tdShare)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The players with the most over the dynasty, and their share in each season, shaded like the weekly heatmap. */
function ShareHistoryTable({
  history,
  seasons,
  seasonId,
  noun,
}: {
  history: ReturnType<typeof shareHistory>;
  seasons: SeasonDependency[];
  seasonId: number;
  noun: string;
}) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-medium">Share of {noun}, season by season</h3>
      <div className="relative overflow-x-auto">
        <table
          className="border-separate border-spacing-0 text-sm"
          aria-label={`Share of ${noun} by season, top players of the dynasty`}
        >
          <thead>
            <tr>
              <th className="px-2 pb-2 text-left font-medium text-muted-foreground">Player</th>
              {seasons.map((s) => (
                <th
                  key={s.seasonId}
                  scope="col"
                  className={`px-0.5 pb-2 text-center font-medium tabular-nums ${
                    s.seasonId === seasonId ? "text-primary" : ""
                  }`}
                >
                  {s.year}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {history.map((row) => (
              <tr key={row.playerId}>
                <th scope="row" className="px-2 py-0.5 text-left font-normal whitespace-nowrap">
                  {row.name}
                </th>
                {seasons.map((s) => {
                  const share = row.shares.get(s.seasonId);
                  return (
                    <td key={s.seasonId} className="p-0.5">
                      {share === undefined ? (
                        <div className="flex h-9 min-w-16 items-center justify-center rounded-md bg-muted/40 font-medium text-muted-foreground tabular-nums">
                          –
                        </div>
                      ) : (
                        <Link
                          to={playerPath(s.year, row.playerId)}
                          aria-label={`${row.name}, ${s.year}: ${shareText(share)}`}
                          title={`${row.name}, ${s.year}: ${shareText(share)}. ${CLICK_HINT.player}`}
                          className="flex h-9 min-w-16 items-center justify-center rounded-md font-medium tabular-nums ring-ring hover:ring-2"
                          // Half the team's output is the darkest shade.
                          style={cellStyle(Math.min(100, share * 200))}
                        >
                          {shareText(share)}
                        </Link>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
