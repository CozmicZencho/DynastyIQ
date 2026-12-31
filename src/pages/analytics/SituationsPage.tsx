import { lazy, Suspense, useEffect, useState } from "react";
import { BarChart3, ChartBarStacked, Clock, Split, Target } from "lucide-react";

import { scrollToTop } from "@/components/chartHint";
import { NoDynasty } from "@/components/NoDynasty";
import { ChartBesideTable } from "@/components/layout/ChartBesideTable";
import { PageHeader } from "@/components/PageHeader";
import { SeasonPicker } from "@/components/SeasonPicker";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSeasons } from "@/hooks/useSeasons";
import { getOffensiveIdentity, getSituations } from "@/services/situations";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { OffensiveIdentity, SeasonSituations } from "@/types/situations";
import { recordText, winPercentage } from "../career/CareerDashboard";
import { AnalyticsNav } from "./AnalyticsNav";
import {
  conversionText,
  identityRows,
  margin,
  MOMENT_LABELS,
  numberText,
  percentText,
  possessionText,
  splitLabel,
  STANDING_LABELS,
  STYLE_LABELS,
} from "./situationsFormat";

/** Charts load on first use, so Recharts stays out of the app's first download. */
const SplitMarginChart = lazy(() => import("./SplitMarginChart"));
const QuarterChart = lazy(() => import("./QuarterChart"));
const IdentityChart = lazy(() => import("./IdentityChart"));

const description = "Trends, records, and comparisons.";
const th = "px-3 py-3 font-medium";
const td = "px-3 py-2.5";
const num = `${td} text-right tabular-nums`;

/** The Analytics page's Situations tab: splits, quarters, downs, and offensive identity. */
export function SituationsPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const { seasons, seasonId, setSeasonId, error: seasonsError } = useSeasons(dynastyId, active?.seasonCount ?? 0);
  const [situations, setSituations] = useState<SeasonSituations | null>(null);
  const [identity, setIdentity] = useState<OffensiveIdentity | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (seasonId === null) return;
    let current = true;
    getSituations(seasonId)
      .then((result) => {
        if (!current) return;
        setSituations(result);
        setError(null);
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [seasonId]);

  useEffect(() => {
    if (dynastyId === null) return;
    let current = true;
    getOffensiveIdentity(dynastyId)
      .then((result) => current && setIdentity(result))
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [dynastyId]);

  if (!active) {
    return (
      <>
        <PageHeader title="Analytics" description={description} />
        {dynastyStatus !== "loading" && (
          <NoDynasty icon={BarChart3} description="Start a dynasty to see its analytics." />
        )}
      </>
    );
  }

  const shown = situations && situations.seasonId === seasonId ? situations : null;
  const year = seasons?.find((s) => s.id === seasonId)?.year ?? null;
  return (
    <>
      <PageHeader title="Analytics" description={description} />
      <AnalyticsNav />
      {(error ?? seasonsError) && <p className="mb-4 text-sm text-destructive">{error ?? seasonsError}</p>}
      <SeasonPicker seasons={seasons} seasonId={seasonId} onChange={setSeasonId} />
      {shown && <SituationCards situations={shown} />}
      {identity && (
        <IdentityCard
          identity={identity}
          year={year}
          onPickYear={(picked) => {
            const season = seasons?.find((s) => s.year === picked);
            if (season) {
              setSeasonId(season.id);
              scrollToTop();
            }
          }}
        />
      )}
    </>
  );
}

function SituationCards({ situations: s }: { situations: SeasonSituations }) {
  if (!s.team) {
    return <p className="mb-6 text-sm text-muted-foreground">The coach had no team in {s.year}.</p>;
  }
  if (s.games === 0) {
    return (
      <p className="mb-6 text-sm text-muted-foreground">
        No games played yet for {s.team.schoolName} in {s.year}. Enter final scores on the Schedule page to see your
        splits.
      </p>
    );
  }
  return (
    <>
      <SplitsCard situations={s} />
      <QuartersCard situations={s} />
      <DownsCard situations={s} />
    </>
  );
}

function SplitsCard({ situations: s }: { situations: SeasonSituations }) {
  const noBoxScores = s.splits.every((l) => l.boxScores === 0);
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Split className="size-5 text-primary" />
          Situational splits
        </CardTitle>
        <CardDescription>
          Your record and play in each kind of game. Points come from the final scores; yards per play, third downs and
          turnover margin from the games with a box score.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!s.ranksRecorded && (
          <p className="text-sm text-muted-foreground">
            No ranks entered for {s.year}, so the ranked splits aren't shown. Enter ranks on the Schedule page or
            import the Top 25 to see them.
          </p>
        )}
        <div className="max-w-3xl">
          <Suspense fallback={<div className="h-72 w-full" />}>
            <SplitMarginChart splits={s.splits} year={s.year} />
          </Suspense>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm" aria-label={`Situational splits, ${s.year}`}>
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th className={th}>Kind of game</th>
                <th className={th}>Record</th>
                <th className={`${th} text-right`}>Win %</th>
                <th className={`${th} text-right`}>Points</th>
                <th className={`${th} text-right`}>Allowed</th>
                <th className={`${th} text-right`}>Margin</th>
                <th className={`${th} text-right`}>Yards per play</th>
                <th className={`${th} text-right`}>Allowed</th>
                <th className={`${th} text-right`}>Third down</th>
                <th className={`${th} text-right`}>Turnover margin</th>
              </tr>
            </thead>
            <tbody>
              {s.splits.map((line) => (
                <tr key={line.kind} className="border-b last:border-0">
                  <th scope="row" className={`${td} text-left font-normal`}>
                    {splitLabel(line.kind, s)}
                  </th>
                  <td className={`${td} whitespace-nowrap tabular-nums`}>{recordText(line.record)}</td>
                  <td className={num}>{winPercentage(line.record)}</td>
                  <td className={num}>{numberText(line.points)}</td>
                  <td className={num}>{numberText(line.pointsAllowed)}</td>
                  <td className={num}>{numberText(margin(line), 1, true)}</td>
                  <td className={num}>{numberText(line.yardsPerPlay)}</td>
                  <td className={num}>{numberText(line.yardsPerPlayAllowed)}</td>
                  <td className={num}>{percentText(line.thirdDown)}</td>
                  <td className={num}>{numberText(line.turnoverMargin, 2, true)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {noBoxScores && (
          <p className="text-xs text-muted-foreground">
            No box scores recorded for {s.year} yet, so the yardage, third-down and turnover columns are empty.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function QuartersCard({ situations: s }: { situations: SeasonSituations }) {
  const recorded = s.periods.some((p) => p.games > 0);
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Clock className="size-5 text-primary" />
          By quarter
        </CardTitle>
        <CardDescription>
          Points scored and allowed per game in each quarter, and your record by the score at halftime and after three
          quarters. Only games with their quarter scores entered count.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {!recorded ? (
          <p className="text-sm text-muted-foreground">
            No quarter scores entered for {s.year} yet. Add them with a game's final score, or read them from the box
            score screenshot.
          </p>
        ) : (
          <>
            <ChartBesideTable className="xl:grid-cols-[2fr_3fr]">
              <Suspense fallback={<div className="aspect-[1.8] w-full" />}>
                <QuarterChart periods={s.periods} year={s.year} />
              </Suspense>
              <div className="overflow-x-auto">
                <table className="w-full text-sm" aria-label={`Points by quarter, ${s.year}`}>
                  <thead className="border-b text-left text-muted-foreground">
                    <tr>
                      <th className={th}>Quarter</th>
                      <th className={`${th} text-right`}>Scored</th>
                      <th className={`${th} text-right`}>Allowed</th>
                      <th className={`${th} text-right`}>Margin</th>
                      <th className={`${th} text-right`}>Games</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.periods.map((p) => (
                      <tr key={p.label} className="border-b last:border-0">
                        <th scope="row" className={`${td} text-left font-normal`}>
                          {p.label === "OT" ? "Overtime" : p.label}
                        </th>
                        <td className={num}>{numberText(p.points)}</td>
                        <td className={num}>{numberText(p.pointsAllowed)}</td>
                        <td className={num}>{numberText(margin(p), 1, true)}</td>
                        <td className={num}>{p.games}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </ChartBesideTable>
            <div className="overflow-x-auto">
              <table className="w-full max-w-3xl text-sm" aria-label={`Record by the score during the game, ${s.year}`}>
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    <th className={th}>Score</th>
                    {(["leading", "tied", "trailing"] as const).map((standing) => (
                      <th key={standing} className={`${th} text-right`}>
                        {STANDING_LABELS[standing]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(["halftime", "afterThird"] as const).map((moment) => (
                    <tr key={moment} className="border-b last:border-0">
                      <th scope="row" className={`${td} text-left font-normal`}>
                        {MOMENT_LABELS[moment]}
                      </th>
                      {(["leading", "tied", "trailing"] as const).map((standing) => {
                        const line = s.standings.find((l) => l.moment === moment && l.standing === standing);
                        const games = line ? line.record.wins + line.record.losses : 0;
                        return (
                          <td key={standing} className={num}>
                            {line && games > 0 ? recordText(line.record) : "—"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function DownsCard({ situations: s }: { situations: SeasonSituations }) {
  const d = s.downs;
  const rows = [
    { label: "Third down", ours: d.thirdDown, theirs: d.thirdDownAllowed },
    { label: "Fourth down", ours: d.fourthDown, theirs: d.fourthDownAllowed },
    { label: "Two-point tries", ours: d.twoPoint, theirs: d.twoPointAllowed },
  ];
  const recorded = rows.some((r) => r.ours.games > 0 || r.theirs.games > 0);
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Target className="size-5 text-primary" />
          Third and fourth down
        </CardTitle>
        <CardDescription>
          Conversions over the season, from the box scores: your offense, and what your defense allowed.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!recorded ? (
          <p className="text-sm text-muted-foreground">No box scores recorded for {s.year} yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full max-w-3xl text-sm" aria-label={`Third and fourth down, ${s.year}`}>
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className={th}>Down</th>
                  <th className={`${th} text-right`}>Offense</th>
                  <th className={`${th} text-right`}>Defense allowed</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label} className="border-b last:border-0">
                    <th scope="row" className={`${td} text-left font-normal`}>
                      {r.label}
                    </th>
                    <td className={num}>{conversionText(r.ours)}</td>
                    <td className={num}>{conversionText(r.theirs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function IdentityCard({
  identity,
  year,
  onPickYear,
}: {
  identity: OffensiveIdentity;
  year: number | null;
  onPickYear: (year: number) => void;
}) {
  const rows = identityRows(identity.seasons);
  const current = identity.seasons.find((s) => s.year === year);
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ChartBarStacked className="size-5 text-primary" />
          Offensive identity
        </CardTitle>
        <CardDescription>
          How much your offense ran and passed, season by season, from the box scores' carries and pass attempts (sacks
          count as runs, as the game counts them). A season running on {Math.round(identity.runFirstShare)}% of its
          plays or more is run-first; {Math.round(identity.passFirstShare)}% or less is pass-first.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No box scores with carries and pass attempts recorded yet. Record a game's box score to see your offense's
            identity.
          </p>
        ) : (
          <>
            {current?.style && (
              <p className="text-sm">
                <span className="font-semibold text-primary">{STYLE_LABELS[current.style]}</span> in {current.year}:{" "}
                {percentText(current.runShare)} of plays were runs, for {percentText(current.runYardShare)} of the yards.
              </p>
            )}
            <ChartBesideTable className="xl:grid-cols-[2fr_3fr]">
              <Suspense fallback={<div className="aspect-[1.8] w-full" />}>
                <IdentityChart
                  rows={rows}
                  year={year}
                  runFirstShare={identity.runFirstShare}
                  passFirstShare={identity.passFirstShare}
                  onPickYear={onPickYear}
                />
              </Suspense>
              <div className="overflow-x-auto">
                <table className="w-full text-sm" aria-label="Offensive identity by season">
                  <thead className="border-b text-left text-muted-foreground">
                    <tr>
                      <th className={th}>Season</th>
                      <th className={th}>Style</th>
                      <th className={`${th} text-right`}>Runs</th>
                      <th className={`${th} text-right`}>Run yards</th>
                      <th className={`${th} text-right`}>Yards per carry</th>
                      <th className={`${th} text-right`}>Yards per attempt</th>
                      <th className={`${th} text-right`}>Plays per game</th>
                      <th className={`${th} text-right`}>Possession</th>
                    </tr>
                  </thead>
                  <tbody>
                    {identity.seasons
                      .filter((s) => s.games > 0)
                      .map((s) => (
                        <tr key={s.seasonId} className="border-b last:border-0">
                          <th scope="row" className={`${td} text-left font-normal tabular-nums`}>
                            {s.year}
                          </th>
                          <td className={td}>{s.style ? STYLE_LABELS[s.style] : "—"}</td>
                          <td className={num}>{percentText(s.runShare)}</td>
                          <td className={num}>{percentText(s.runYardShare)}</td>
                          <td className={num}>{numberText(s.yardsPerCarry)}</td>
                          <td className={num}>{numberText(s.yardsPerAttempt)}</td>
                          <td className={num}>{numberText(s.playsPerGame)}</td>
                          <td className={num}>{possessionText(s.possessionSeconds)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </ChartBesideTable>
          </>
        )}
      </CardContent>
    </Card>
  );
}
