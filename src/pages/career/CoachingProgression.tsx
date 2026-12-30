import { lazy, Suspense } from "react";
import { TrendingUp } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { finalRankText, pctText, progression, trendText } from "@/lib/coachingProgression";
import { coachRoleLabel } from "@/lib/format";
import type { CoachingSeason } from "@/types/career";
import { recordText } from "./CareerDashboard";

/** Charts load on first use, so Recharts stays out of the app's first download. */
const CoachingProgressionChart = lazy(() => import("./CoachingProgressionChart"));

const th = "px-4 py-3 font-medium";
const td = "px-4 py-2.5";
const num = `${td} text-right tabular-nums`;

/** The Career page's coaching progression: winning and final rank season by season, across every job. */
export function CoachingProgression({ seasons }: { seasons: CoachingSeason[] }) {
  const points = progression(seasons);
  const trend = trendText(points);
  const ranked = points.some((p) => p.finalRank !== null);
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="border-b px-4 py-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <TrendingUp className="size-4 text-primary" />
          Coaching progression
        </CardTitle>
        <CardDescription>
          Each season's winning percentage, with your career percentage after it, and your final rank. A dashed line
          marks each new job.{trend && ` ${trend}.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 px-0">
        {points.length < 2 ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            The chart starts once you've coached two seasons.
          </p>
        ) : (
          <div className="space-y-2 px-4 pt-4" role="group" aria-label="Coaching progression charts">
            <Suspense fallback={<div className="aspect-[2.6] w-full max-w-[960px]" />}>
              <figure aria-label="Winning percentage by season" className="m-0">
                <CoachingProgressionChart points={points} kind="winning" />
              </figure>
              {ranked && (
                <figure aria-label="Final rank by season" className="m-0">
                  <figcaption className="text-center text-xs text-muted-foreground">Final rank (No. 1 at the top)</figcaption>
                  <CoachingProgressionChart points={points} kind="rank" />
                </figure>
              )}
            </Suspense>
          </div>
        )}
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm" aria-label="Coaching progression by season">
            <thead className="border-y text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className={th}>Season</th>
                <th scope="col" className={th}>Job</th>
                <th scope="col" className={`${th} text-right`}>Record</th>
                <th scope="col" className={`${th} text-right`}>Win %</th>
                <th scope="col" className={`${th} text-right`}>Career so far</th>
                <th scope="col" className={`${th} text-right`}>Career win %</th>
                <th scope="col" className={`${th} text-right`}>Final rank</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {points.map((p) => (
                <tr key={p.key}>
                  <th scope="row" className={`${td} text-left font-medium`}>{p.year}</th>
                  <td className={td}>
                    {p.team.schoolName}, {coachRoleLabel(p.role).toLowerCase()}
                    {p.newJob && points[0] !== p && <span className="ml-2 text-xs text-muted-foreground">New job</span>}
                  </td>
                  <td className={num}>{recordText(p.record)}</td>
                  <td className={num}>{pctText(p.winPct)}</td>
                  <td className={num}>{recordText(p.career)}</td>
                  <td className={num}>{pctText(p.careerWinPct)}</td>
                  <td className={num}>{finalRankText(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
