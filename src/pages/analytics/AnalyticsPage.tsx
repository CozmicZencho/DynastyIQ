import { lazy, Suspense, useEffect, useState } from "react";
import { BarChart3, ChartRadar, ChartScatter, Gauge, Grid3x3 } from "lucide-react";

import { scrollToTop } from "@/components/chartHint";
import { NoDynasty } from "@/components/NoDynasty";
import { ChartBesideTable } from "@/components/layout/ChartBesideTable";
import { PageHeader } from "@/components/PageHeader";
import { PlannedFeature } from "@/components/PlannedFeature";
import { SeasonPicker } from "@/components/SeasonPicker";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, NativeSelect } from "@/components/ui/input";
import { useSeasons } from "@/hooks/useSeasons";
import { getTeamEfficiency } from "@/services/teamEfficiency";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { TeamEfficiency } from "@/types/teamEfficiency";
import { AdvancedEfficiencyTable } from "./AdvancedEfficiencyTable";
import { AnalyticsNav } from "./AnalyticsNav";
import { GameTable } from "./GameTable";
import { ProfileTable } from "./ProfileTable";
import { TeamTrends } from "./TeamTrends";
import { WeeklyHeatmap } from "./WeeklyHeatmap";

/** Charts load on first use, so Recharts stays out of the app's first download. */
const ProfileRadarChart = lazy(() => import("./ProfileRadarChart"));
const GameScatterChart = lazy(() => import("./GameScatterChart"));

const description = "Trends, records, and comparisons.";

export function AnalyticsPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const { seasons, seasonId, setSeasonId, error: seasonsError } = useSeasons(dynastyId, active?.seasonCount ?? 0);
  const [compareId, setCompareId] = useState<number | null>(null);
  const [profile, setProfile] = useState<TeamEfficiency | null>(null);
  const [compare, setCompare] = useState<TeamEfficiency | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (seasonId === null) return;
    let current = true;
    Promise.all([getTeamEfficiency(seasonId), compareId === null ? null : getTeamEfficiency(compareId)])
      .then(([season, other]) => {
        if (!current) return;
        setProfile(season);
        setCompare(other);
        setError(null);
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [seasonId, compareId]);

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

  function pickSeason(id: number) {
    setSeasonId(id);
    if (id === compareId) setCompareId(null);
  }

  const others = seasons?.filter((s) => s.id !== seasonId) ?? [];
  return (
    <>
      <PageHeader title="Analytics" description={description} />
      <AnalyticsNav />
      {(error ?? seasonsError) && <p className="mb-4 text-sm text-destructive">{error ?? seasonsError}</p>}
      <SeasonPicker seasons={seasons} seasonId={seasonId} onChange={pickSeason} />
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ChartRadar className="size-5 text-primary" />
            Team efficiency profile
          </CardTitle>
          <CardDescription>
            Eight measures from your games' box scores, each scored from 0 to 100 against fixed benchmarks. Higher is
            always better; 50 is about a typical FBS team.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {others.length > 0 && (
            <div className="flex items-center gap-3">
              <Label htmlFor="compare-season">Compare with</Label>
              <NativeSelect
                id="compare-season"
                className="w-40"
                value={compareId ?? ""}
                onChange={(event) => setCompareId(event.target.value === "" ? null : Number(event.target.value))}
              >
                <option value="">No season</option>
                {others.map((season) => (
                  <option key={season.id} value={season.id}>
                    {season.year}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
          {profile && profile.seasonId === seasonId && (
            <EfficiencyBody profile={profile} compare={compareId === null ? null : compare} />
          )}
        </CardContent>
      </Card>
      {profile && profile.seasonId === seasonId && profile.games > 0 && <AdvancedCard profile={profile} />}
      {profile && profile.seasonId === seasonId && profile.byGame.length > 0 && <GameCards profile={profile} />}
      <TeamTrends
        dynastyId={active.dynasty.id}
        year={seasons?.find((s) => s.id === seasonId)?.year ?? null}
        onPickYear={(year) => {
          const season = seasons?.find((s) => s.year === year);
          if (season) {
            pickSeason(season.id);
            scrollToTop();
          }
        }}
      />
      <PlannedFeature
        icon={BarChart3}
        title="More analytics"
        description="Dashboards built from every game you record."
        version="v0.6"
        items={[
          "Team and player dashboards",
          "Season and career records",
          "Historical reports",
        ]}
      />
    </>
  );
}

function EfficiencyBody({ profile, compare }: { profile: TeamEfficiency; compare: TeamEfficiency | null }) {
  if (!profile.team) {
    return <p className="text-sm text-muted-foreground">The coach had no team in {profile.year}.</p>;
  }
  if (profile.games === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No box scores recorded for {profile.team.schoolName} in {profile.year} yet. Record a game's box scores to see
        the profile.
      </p>
    );
  }
  const season = { name: String(profile.year), measures: profile.measures };
  const other = compare && { name: String(compare.year), measures: compare.measures };
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {profile.team.schoolName}, {profile.year}: {profile.games === 1 ? "1 game" : `${profile.games} games`} with a
        box score.
      </p>
      <ChartBesideTable>
        <Suspense fallback={<div className="aspect-[1.25] w-full max-w-[640px]" />}>
          <ProfileRadarChart series={season} compare={other} label={`Team efficiency profile, ${profile.year}`} />
        </Suspense>
        <ProfileTable series={season} compare={other} label={`Team efficiency measures, ${profile.year}`} />
      </ChartBesideTable>
    </>
  );
}

/** The advanced measures: scoring, ball security, possession and field position, both ways. */
function AdvancedCard({ profile }: { profile: TeamEfficiency }) {
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Gauge className="size-5 text-primary" />
          Advanced efficiency
        </CardTitle>
        <CardDescription>
          How well your offense turned plays, yards and time with the ball into points, held on to it, and won the hidden
          yards, beside the same numbers for your opponents (what your defense allowed). Points come from the final
          scores; the rest from the box scores, counting only the games that recorded what a measure needs. The edge is
          in your favor when positive.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <AdvancedEfficiencyTable measures={profile.advanced} label={`Advanced efficiency, ${profile.year}`} />
      </CardContent>
    </Card>
  );
}

/** The game-by-game charts: offense against defense, and the weekly heatmap. */
function GameCards({ profile }: { profile: TeamEfficiency }) {
  const plotted = profile.byGame.filter((g) => g.yardsPerPlay !== null && g.yardsPerPlayAllowed !== null).length;
  return (
    <>
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ChartScatter className="size-5 text-primary" />
            Offense and defense by game
          </CardTitle>
          <CardDescription>
            One dot per game: yards per play gained across, yards per play allowed down, with less allowed at the top.
            The dashed lines mark a typical FBS team ({profile.typicalYardsPerPlay.toFixed(1)} yards per play), so the
            best games sit top right.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {plotted === 0 ? (
            <p className="text-sm text-muted-foreground">
              No game has yards per play for both teams yet. Record both box scores to place a game on the chart.
            </p>
          ) : (
            <>
              {plotted < profile.byGame.length && (
                <p className="text-sm text-muted-foreground">
                  {profile.byGame.length - plotted === 1
                    ? "1 game isn't plotted: it needs yards per play for both teams."
                    : `${profile.byGame.length - plotted} games aren't plotted: they need yards per play for both teams.`}
                </p>
              )}
              <Suspense fallback={<div className="aspect-[1.5] w-full max-w-[720px]" />}>
                <GameScatterChart profile={profile} />
              </Suspense>
            </>
          )}
          <GameTable profile={profile} />
        </CardContent>
      </Card>
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Grid3x3 className="size-5 text-primary" />
            Weekly performance
          </CardTitle>
          <CardDescription>
            The efficiency profile's eight measures, scored game by game on the same 0 to 100 benchmarks. The stronger the
            color, the better the game.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <WeeklyHeatmap profile={profile} />
        </CardContent>
      </Card>
    </>
  );
}
