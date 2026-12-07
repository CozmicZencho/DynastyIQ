import { Link } from "react-router";
import { ArrowRight, Trophy } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const summaryTiles = [
  { label: "Career record", value: "—" },
  { label: "Seasons", value: "—" },
  { label: "Games recorded", value: "—" },
  { label: "Current team", value: "—" },
];

export function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" description="Your dynasty at a glance." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {summaryTiles.map((tile) => (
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

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Trophy className="size-5 text-primary" />
            No dynasty yet
          </CardTitle>
          <CardDescription>
            Create a dynasty and its coach to start recording seasons and games. Dynasty creation
            arrives in v0.3.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link to="/dynasties">
              Go to Dynasties
              <ArrowRight />
            </Link>
          </Button>
        </CardContent>
      </Card>
    </>
  );
}
