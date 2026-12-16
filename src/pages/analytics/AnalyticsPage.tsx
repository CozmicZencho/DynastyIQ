import { lazy, Suspense, useEffect, useState } from "react";
import { BarChart3, ChartRadar } from "lucide-react";

import { NoDynasty } from "@/components/NoDynasty";
import { PageHeader } from "@/components/PageHeader";
import { PlannedFeature } from "@/components/PlannedFeature";
import { SeasonPicker } from "@/components/SeasonPicker";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, NativeSelect } from "@/components/ui/input";
import { useSeasons } from "@/hooks/useSeasons";
import { getTeamEfficiency } from "@/services/teamEfficiency";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { TeamEfficiency } from "@/types/teamEfficiency";
import { TeamEfficiencyTable } from "./TeamEfficiencyTable";

/** Charts load on first use, so Recharts stays out of the app's first download. */
const TeamEfficiencyChart = lazy(() => import("./TeamEfficiencyChart"));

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
      <PlannedFeature
        icon={BarChart3}
        title="More analytics"
        description="Dashboards built from every game you record."
        version="v0.6"
        items={[
          "Team and player dashboards",
          "Season and career records",
          "Team and player comparisons",
          "Player profiles: quarterbacks, running backs, and receivers",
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
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {profile.team.schoolName}, {profile.year}: {profile.games === 1 ? "1 game" : `${profile.games} games`} with a
        box score.
      </p>
      <Suspense fallback={<div className="aspect-[1.25] w-full max-w-[640px]" />}>
        <TeamEfficiencyChart profile={profile} compare={compare} />
      </Suspense>
      <TeamEfficiencyTable profile={profile} compare={compare} />
    </>
  );
}
