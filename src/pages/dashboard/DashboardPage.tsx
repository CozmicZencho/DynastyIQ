import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ArrowRight, Plus, Trophy } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { TeamBanner } from "@/components/TeamBanner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { coachRoleLabel } from "@/lib/format";
import { getDynastyOverview } from "@/services/career";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { DynastyOverview as Overview } from "@/types/career";

import { seasonFacts } from "./bannerFacts";
import { DynastyOverview } from "./DynastyOverview";
import { StatTiles } from "./StatTiles";

export function DashboardPage() {
  const active = useActiveDynasty();
  const status = useDynastyStore((state) => state.status);
  const coach = active?.coach;
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The summary changes after any change to seasons, jobs, or games, so the overview follows it.
  useEffect(() => {
    if (!active) {
      setOverview(null);
      return;
    }
    let current = true;
    getDynastyOverview(active.dynasty.id)
      .then((o) => {
        if (current) {
          setOverview(o);
          setError(null);
        }
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [active]);

  const job = active?.currentJob;
  const season = seasonFacts(overview);

  return (
    <>
      {active && job ? (
        <TeamBanner
          title="Dashboard"
          context={[season && `${season.year} season`, job.team.conference].filter(Boolean).join(" · ")}
          schoolName={job.team.schoolName}
          rank={season?.rank}
          subtitle={[coach && `Coach ${coach.firstName} ${coach.lastName}`, coachRoleLabel(job.role), active.dynasty.name]
            .filter(Boolean)
            .join(" · ")}
          stats={[
            ...(season ? [{ label: `${season.year} record`, value: season.record }] : []),
            { label: "Career", value: `${active.record.wins}–${active.record.losses}` },
          ]}
          highlight={season?.next ? { label: "Next", value: season.next } : null}
        />
      ) : (
        <PageHeader
          title="Dashboard"
          description={
            active
              ? `${active.dynasty.name}${coach ? ` · Coach ${coach.firstName} ${coach.lastName}` : ""}`
              : "Your dynasty at a glance."
          }
        />
      )}

      {active && overview && <StatTiles key={active.dynasty.id} overview={overview} />}

      {error && (
        <p role="alert" className="mt-6 text-sm text-muted-foreground">
          {error}
        </p>
      )}
      {active && overview && (
        <div className="mt-6">
          <DynastyOverview overview={overview} />
        </div>
      )}

      {!active && status !== "loading" && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy className="size-5 text-primary" />
              No dynasty yet
            </CardTitle>
            <CardDescription>
              Start a dynasty with your coach and their first job to begin recording seasons and games.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild>
              <Link to="/dynasties/new">
                <Plus />
                Start a dynasty
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/dynasties">
                Go to Dynasties
                <ArrowRight />
              </Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </>
  );
}
