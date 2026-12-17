import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";

import type { SplitLine } from "@/types/situations";
import { margin, numberText, splitShortLabel } from "./situationsFormat";

const axis = { stroke: "var(--border)", tick: { fill: "var(--muted-foreground)", fontSize: 12 } };
const tooltip = { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6 };

/**
 * Points per game scored minus allowed, one bar per split. Above zero in the school's color,
 * below zero muted rather than red, since a red school's color would clash with a red "bad" bar.
 */
export default function SplitMarginChart({ splits, year }: { splits: SplitLine[]; year: number }) {
  const rows = splits.map((s) => ({ name: splitShortLabel(s.kind), margin: margin(s) }));
  // Even ticks a touchdown apart, the same distance each side of zero.
  const widest = Math.max(7, ...rows.map((r) => Math.abs(r.margin ?? 0)));
  const bound = Math.ceil(widest / 7) * 7;
  const ticks = Array.from({ length: (2 * bound) / 7 + 1 }, (_, i) => i * 7 - bound);
  return (
    <figure aria-label={`Scoring margin by kind of game, ${year}`} className="min-w-0">
      <BarChart
        data={rows}
        layout="vertical"
        responsive
        style={{ width: "100%", height: Math.max(200, rows.length * 34 + 40) }}
        margin={{ top: 8, right: 24, bottom: 0, left: 8 }}
      >
        <CartesianGrid stroke="var(--border)" strokeOpacity={0.6} horizontal={false} />
        <XAxis
          type="number"
          domain={[-bound, bound]}
          ticks={ticks}
          {...axis}
        />
        <YAxis type="category" dataKey="name" width={96} interval={0} {...axis} />
        <ReferenceLine x={0} stroke="var(--muted-foreground)" />
        <Tooltip
          formatter={(value) => [numberText(typeof value === "number" ? value : null, 1, true), "Margin per game"]}
          contentStyle={tooltip}
          cursor={{ fill: "var(--muted)", fillOpacity: 0.4 }}
        />
        <Bar dataKey="margin" isAnimationActive={false} maxBarSize={22}>
          {rows.map((row) => (
            <Cell key={row.name} fill={(row.margin ?? 0) < 0 ? "var(--muted-foreground)" : "var(--primary)"} />
          ))}
        </Bar>
      </BarChart>
      <figcaption className="mt-2 text-xs text-muted-foreground">Scoring margin per game, points.</figcaption>
    </figure>
  );
}
