import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";

import { clickedIndex, hintLabel } from "@/components/chartHint";
import { CLICK_HINT } from "@/lib/chartLinks";

import { type IdentityRow, percentText } from "./situationsFormat";

const axis = { stroke: "var(--border)", tick: { fill: "var(--muted-foreground)", fontSize: 12 } };
const tooltip = { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6 };

interface Props {
  rows: IdentityRow[];
  /** The season picked on the page, marked by a dotted line. */
  year: number | null;
  runFirstShare: number;
  passFirstShare: number;
  /** Clicking a season's bar picks it on the page. */
  onPickYear?: (year: number) => void;
}

/**
 * Each season's plays split into runs (the school's color) and passes (muted), stacked to 100%,
 * with dashed lines where a season turns run-first or pass-first.
 */
export default function IdentityChart({ rows, year, runFirstShare, passFirstShare, onPickYear }: Props) {
  return (
    <figure aria-label="Run and pass share of plays by season" className="min-w-0">
      <BarChart
        data={rows}
        responsive
        style={{ width: "100%", aspectRatio: 1.8, cursor: onPickYear ? "pointer" : undefined }}
        margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
        onClick={(state) => {
          const index = clickedIndex(state);
          if (onPickYear && index !== null && rows[index]) onPickYear(rows[index].year);
        }}
      >
        <CartesianGrid stroke="var(--border)" strokeOpacity={0.6} vertical={false} />
        <XAxis dataKey="year" {...axis} />
        <YAxis width={44} domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" {...axis} />
        {year !== null && rows.some((r) => r.year === year) && (
          <ReferenceLine x={year} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeDasharray="2 4" />
        )}
        <Tooltip
          formatter={(value) => percentText(typeof value === "number" ? value : null)}
          labelFormatter={(label) => (onPickYear ? hintLabel(label, CLICK_HINT.season) : label)}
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
