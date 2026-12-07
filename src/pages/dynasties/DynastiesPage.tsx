import { Trophy } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { PlannedFeature } from "@/components/PlannedFeature";

export function DynastiesPage() {
  return (
    <>
      <PageHeader title="Dynasties" description="Your dynasties, coach, and coaching history." />
      <PlannedFeature
        icon={Trophy}
        title="Dynasty management"
        description="Create dynasties and follow your coach from job to job."
        version="v0.3"
        items={[
          "Create and switch between dynasties",
          "Create your coach",
          "Coaching stints: team and role (HC, OC, DC) over time",
          "Seasons from Week 0 through the playoffs",
          "Team rosters by season",
          "Dynasty overview that expands to weeks and games",
        ]}
      />
    </>
  );
}
