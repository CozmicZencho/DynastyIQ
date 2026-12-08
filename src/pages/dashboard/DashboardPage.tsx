import { Link } from "react-router";
import { ArrowRight, Plus, Trophy } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { coachRoleLabel } from "@/lib/format";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { DynastySummary } from "@/types/dynasty";

function tiles(summary: DynastySummary | null) {
  const job = summary?.currentJob;
  return [
    { label: "Current team", value: job ? job.team.schoolName : "—" },
    { label: "Role", value: job ? coachRoleLabel(job.role) : "—" },
    { label: "Seasons", value: summary ? String(summary.seasonCount) : "—" },
    // The career record arrives with the dynasty overview (v0.3 step 3e).
    { label: "Career record", value: "—" },
  ];
}

export function DashboardPage() {
  const active = useActiveDynasty();
  const status = useDynastyStore((state) => state.status);
  const coach = active?.coach;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={
          active
            ? `${active.dynasty.name}${coach ? ` · Coach ${coach.firstName} ${coach.lastName}` : ""}`
            : "Your dynasty at a glance."
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles(active).map((tile) => (
          <Card key={tile.label} className="gap-2 py-5">
            <CardHeader className="px-5">
              <CardDescription>{tile.label}</CardDescription>
            </CardHeader>
            <CardContent className="px-5">
              <p className="text-2xl font-semibold">{tile.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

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
