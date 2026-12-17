import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";

import { type IdentityRow, percentText } from "./situationsFormat";

const axis = { stroke: "var(--border)", tick: { fill: "var(--muted-foreground)", fontSize: 12 } };
const tooltip = { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6 };

interface Props {
  rows: IdentityRow[];
  /** The season picked on the page, marked by a dotted line. */
  year: number | null;
  runFirstShare: number;
  passFirstShare: number;
}

/**
 * Each season's plays split into runs (the school's color) and passes (muted), stacked to 100%,
 * with dashed lines where a season turns run-first or pass-first.
 */
export default function IdentityChart({ rows, year, runFirstShare, passFirstShare }: Props) {
  return (
    <figure aria-label="Run and pass share of plays by season" className="min-w-0">
      <BarChart
        data={rows}
        responsive
        style={{ width: "100%", aspectRatio: 1.8 }}
        margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
      >
        <CartesianGrid stroke="var(--border)" strokeOpacity={0.6} vertical={false} />
        <XAxis dataKey="year" {...axis} />
        <YAxis width={44} domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" {...axis} />
        {year !== null && rows.some((r) => r.year === year) && (
          <ReferenceLine x={year} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeDasharray="2 4" />
        )}
        <Tooltip
          formatter={(value) => percentText(typeof value === "number" ? value : null)}
          contentStyle={tooltip}
          cursor={{ fill: "var(--muted)", fillOpacity: 0.4 }}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} itemSorter={null} />
        <Bar dataKey="run" name="Runs" stackId="plays" fill="var(--primary)" isAnimationActive={false} maxBarSize={56} />
        <Bar
          dataKey="pass"
          name="Passes"
          stackId="plays"
          fill="var(--muted-foreground)"
          fillOpacity={0.45}
          isAnimationActive={false}
          maxBarSize={56}
        />
        <ReferenceLine y={runFirstShare} stroke="var(--foreground)" strokeOpacity={0.6} strokeDasharray="6 4" />
        <ReferenceLine y={passFirstShare} stroke="var(--foreground)" strokeOpacity={0.6} strokeDasharray="6 4" />
      </BarChart>
    </figure>
  );
}
