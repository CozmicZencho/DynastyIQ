import { lazy, Suspense, useMemo } from "react";

import { ChartBesideTable } from "@/components/layout/ChartBesideTable";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { pollLabel } from "@/lib/format";
import type { SeasonRankings } from "@/types/rankings";
import type { CalendarWeek } from "@/types/schedule";

import { pollsWithWeeks, rankText, ranksByWeek } from "./weeklyRanks";

const RankByWeekChart = lazy(() => import("./RankByWeekChart"));

/** Where the coach's team stood in each recorded weekly Top 25, as a chart and a table. */
export function RankByWeek({ rankings, calendar }: { rankings: SeasonRankings; calendar: CalendarWeek[] }) {
  const team = rankings.team;
  const rows = useMemo(() => (team ? ranksByWeek(rankings, team.id) : []), [rankings, team]);
  const polls = pollsWithWeeks(rankings, rows);
  if (!team || rows.length === 0) return null;
  const label = (week: number) => calendar.find((w) => w.week === week)?.label ?? `Week ${week}`;
  const charted = rows.filter((r) => polls.some((p) => typeof r.ranks[p] === "number")).length;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{team.schoolName} by week</CardTitle>
        <CardDescription>
          {team.schoolName}'s rank in each weekly Top 25 recorded this season. NR is unranked in a full Top 25; a dash
          is a Top 25 recorded without {team.schoolName}, so its rank isn't known.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ChartBesideTable className="xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
          {charted >= 2 && (
            <figure aria-label={`${team.schoolName}'s rank by week`}>
              <Suspense fallback={<div className="aspect-[2] w-full max-w-[720px]" />}>
                <RankByWeekChart rows={rows} polls={polls} calendar={calendar} />
              </Suspense>
            </figure>
          )}
          <div className="overflow-x-auto">
            <table className="text-sm">
              <caption className="sr-only">{team.schoolName}'s rank by week</caption>
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="pr-6 pb-2 font-medium">
                    Week
                  </th>
                  {polls.map((poll) => (
                    <th key={poll} scope="col" className="pr-6 pb-2 text-right font-medium">
                      {pollLabel(poll)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.week}>
                    <th scope="row" className="py-1 pr-6 text-left font-medium">
                      {label(row.week)}
                    </th>
                    {polls.map((poll) => (
                      <td key={poll} className="py-1 pr-6 text-right tabular-nums">
                        {rankText(row.ranks[poll])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ChartBesideTable>
      </CardContent>
    </Card>
  );
}
