import { lazy, Suspense, useEffect, useState } from "react";
import { ChartLine } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getTeamTrends } from "@/services/teamTrends";
import type { SeasonTrend, TeamTrends as Trends, TrendValue } from "@/types/teamTrends";
import { hasTrendValues, sourceText, trendRows, trendText } from "./trendsFormat";

/** Loads on first use, so Recharts stays out of the app's first download. */
const TeamTrendCharts = lazy(() => import("./TeamTrendCharts"));

const th = "px-3 py-3 font-medium";
const td = "px-3 py-2.5";

/** The coach's team season by season: scoring, yards, and turnover margin per game. */
export function TeamTrends({
  dynastyId,
  year,
  onPickYear,
}: {
  dynastyId: number;
  year: number | null;
  /** Clicking a season on a chart picks it on the page. */
  onPickYear?: (year: number) => void;
}) {
  const [trends, setTrends] = useState<Trends | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    getTeamTrends(dynastyId)
      .then((result) => {
        if (!current) return;
        setTrends(result);
        setError(null);
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [dynastyId]);

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ChartLine className="size-5 text-primary" />
          Season trends
        </CardTitle>
        <CardDescription>
          Your team season by season, per game so that seasons with different numbers of games compare. Saved season
          totals are used where they have the numbers; otherwise the games you recorded.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {error && <p className="text-sm text-destructive">{error}</p>}
        {trends && <TrendsBody seasons={trends.seasons} year={year} onPickYear={onPickYear} />}
      </CardContent>
    </Card>
  );
}

function TrendsBody({
  seasons,
  year,
  onPickYear,
}: {
  seasons: SeasonTrend[];
  year: number | null;
  onPickYear?: (year: number) => void;
}) {
  if (!hasTrendValues(seasons)) {
    return (
      <p className="text-sm text-muted-foreground">
        Nothing to chart yet. Record game scores and box scores, or save a season's totals, to see your trends.
      </p>
    );
  }
  return (
    <>
      {seasons.length === 1 && (
        <p className="text-sm text-muted-foreground">One season so far: each line gets a direction from your second.</p>
      )}
      <Suspense fallback={<div className="aspect-[3.6] w-full" />}>
        <TeamTrendCharts rows={trendRows(seasons)} year={year} onPickYear={onPickYear} />
      </Suspense>
      <TrendTable seasons={seasons} />
    </>
  );
}

function Value({ value, decimals, signed }: { value: TrendValue; decimals: number; signed?: boolean }) {
  return (
    <td className={`${td} text-right tabular-nums`} title={sourceText(value)}>
      {trendText(value.value, decimals, signed)}
      {value.source === "seasonTotals" && (
        <span className="text-muted-foreground" aria-label="from the season totals">
          *
        </span>
      )}
    </td>
  );
}

/** The charts' values as a table, one row per season. */
function TrendTable({ seasons }: { seasons: SeasonTrend[] }) {
  const fromTotals = seasons.some((s) =>
    [s.points, s.pointsAllowed, s.yards, s.yardsAllowed, s.passYards, s.rushYards, s.turnoverMargin].some(
      (v) => v.source === "seasonTotals",
    ),
  );
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm" aria-label="Season trends per game">
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th className={th}>Season</th>
              <th className={th}>Team</th>
              <th className={th}>Record</th>
              <th className={`${th} text-right`}>Points</th>
              <th className={`${th} text-right`}>Allowed</th>
              <th className={`${th} text-right`}>Yards</th>
              <th className={`${th} text-right`}>Allowed</th>
              <th className={`${th} text-right`}>Passing</th>
              <th className={`${th} text-right`}>Rushing</th>
              <th className={`${th} text-right`}>Turnover margin</th>
            </tr>
          </thead>
          <tbody>
            {seasons.map((s) => (
              <tr key={s.seasonId} className="border-b last:border-0">
                <td className={`${td} tabular-nums`}>{s.year}</td>
                <td className={td}>{s.team?.schoolName ?? <span className="text-muted-foreground">No team</span>}</td>
                <td className={`${td} whitespace-nowrap tabular-nums`}>
                  {s.wins + s.losses === 0 ? "—" : `${s.wins}–${s.losses}`}
                </td>
                <Value value={s.points} decimals={1} />
                <Value value={s.pointsAllowed} decimals={1} />
                <Value value={s.yards} decimals={0} />
                <Value value={s.yardsAllowed} decimals={0} />
                <Value value={s.passYards} decimals={0} />
                <Value value={s.rushYards} decimals={0} />
                <Value value={s.turnoverMargin} decimals={2} signed />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {fromTotals && <p className="mt-2 text-xs text-muted-foreground">* From the saved season totals.</p>}
    </div>
  );
}
