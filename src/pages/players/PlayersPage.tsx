import { Users } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { PlannedFeature } from "@/components/PlannedFeature";

export function PlayersPage() {
  return (
    <>
      <PageHeader title="Players" description="Your roster and player statistics." />
      <PlannedFeature
        icon={Users}
        title="Players"
        description="Follow players across seasons, from game lines to career totals."
        version="v0.3"
        items={[
          "Rosters by season",
          "Class year, position, and jersey number",
          "Game, season, and career statistics (v0.4)",
          "Player comparisons (v0.6)",
        ]}
      />
    </>
  );
}
