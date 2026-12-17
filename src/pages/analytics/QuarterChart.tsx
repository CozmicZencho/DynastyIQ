import { Bar, BarChart, CartesianGrid, Legend, Tooltip, XAxis, YAxis } from "recharts";

import type { PeriodLine } from "@/types/situations";
import { numberText } from "./situationsFormat";

const axis = { stroke: "var(--border)", tick: { fill: "var(--muted-foreground)", fontSize: 12 } };
const tooltip = { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6 };

/** Points scored and allowed per game in each quarter: scored in the school's color, allowed muted. */
export default function QuarterChart({ periods, year }: { periods: PeriodLine[]; year: number }) {
  return (
    <figure aria-label={`Points by quarter, ${year}`} className="min-w-0">
      <BarChart
        data={periods}
        responsive
        style={{ width: "100%", aspectRatio: 1.8 }}
        margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
      >
        <CartesianGrid stroke="var(--border)" strokeOpacity={0.6} vertical={false} />
        <XAxis dataKey="label" {...axis} />
        <YAxis width={36} allowDecimals={false} {...axis} />
        <Tooltip
          formatter={(value) => numberText(typeof value === "number" ? value : null)}
          contentStyle={tooltip}
          cursor={{ fill: "var(--muted)", fillOpacity: 0.4 }}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} itemSorter={null} />
        <Bar dataKey="points" name="Scored" fill="var(--primary)" isAnimationActive={false} maxBarSize={36} />
        <Bar
          dataKey="pointsAllowed"
          name="Allowed"
          fill="var(--muted-foreground)"
          fillOpacity={0.55}
          isAnimationActive={false}
          maxBarSize={36}
        />
      </BarChart>
    </figure>
  );
}
