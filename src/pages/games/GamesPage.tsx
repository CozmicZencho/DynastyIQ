import { CalendarDays } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { PlannedFeature } from "@/components/PlannedFeature";

export function GamesPage() {
  return (
    <>
      <PageHeader title="Games" description="Schedules, results, and box scores." />
      <PlannedFeature
        icon={CalendarDays}
        title="Game statistics"
        description="Record games by hand, then by importing post-game screenshots."
        version="v0.4"
        items={[
          "Final and quarter-by-quarter scores",
          "Team box score for both teams",
          "Player passing, rushing, and receiving",
          "Consistency checks that flag mismatches",
          "Screenshot import and recognition (v0.5)",
          "Game history by season and week",
        ]}
      />
    </>
  );
}
