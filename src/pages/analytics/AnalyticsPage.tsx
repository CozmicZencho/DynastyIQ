import { BarChart3 } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { PlannedFeature } from "@/components/PlannedFeature";

export function AnalyticsPage() {
  return (
    <>
      <PageHeader title="Analytics" description="Trends, records, and comparisons." />
      <PlannedFeature
        icon={BarChart3}
        title="Statistical analytics"
        description="Dashboards built from every game you record."
        version="v0.6"
        items={[
          "Team and player dashboards",
          "Season and career records",
          "Team and player comparisons",
          "Efficiency metrics",
          "Historical reports",
        ]}
      />
    </>
  );
}
