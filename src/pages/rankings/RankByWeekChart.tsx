import { CartesianGrid, Legend, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";

import { pollLabel } from "@/lib/format";
import type { Poll } from "@/types/rankings";
import type { CalendarWeek } from "@/types/schedule";

import { type RankRow } from "./weeklyRanks";

/** Each poll's line: the first in the school's color, the others muted and dashed. */
const STYLES = [
  { stroke: "var(--primary)", dash: undefined },
  { stroke: "var(--muted-foreground)", dash: "6 4" },
  { stroke: "var(--team-secondary, var(--muted-foreground))", dash: "2 3" },
];

/** Rank by week, No. 1 at the top. Unranked weeks and weeks without the team leave a gap. */
export default function RankByWeekChart({
  rows,
  polls,
  calendar,
}: {
  rows: RankRow[];
  polls: Poll[];
  calendar: CalendarWeek[];
}) {
  const data = rows.map((row) => ({
    week: row.week,
    ...Object.fromEntries(polls.map((p) => [p, typeof row.ranks[p] === "number" ? row.ranks[p] : null])),
  }));
  const label = (week: number) => calendar.find((w) => w.week === week)?.label ?? `Week ${week}`;
  return (
    <LineChart
      data={data}
      responsive
      style={{ width: "100%", maxWidth: 720, aspectRatio: 2, marginInline: "auto" }}
      margin={{ top: 8, right: 16, bottom: 8, left: 0 }}
    >
      <CartesianGrid stroke="var(--border)" strokeOpacity={0.6} />
      <XAxis
        dataKey="week"
        type="number"
        domain={["dataMin", "dataMax"]}
        allowDecimals={false}
        stroke="var(--border)"
        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
      />
      <YAxis
        reversed
        domain={[1, 25]}
        ticks={[1, 5, 10, 15, 20, 25]}
        width={36}
        padding={{ top: 8, bottom: 8 }}
        stroke="var(--border)"
        tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
      />
      <Tooltip
        labelFormatter={(week) => label(Number(week))}
        formatter={(value, name) => [`No. ${value}`, pollLabel(name as Poll)]}
        contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6 }}
      />
      <Legend formatter={(name) => pollLabel(name as Poll)} wrapperStyle={{ fontSize: 12 }} />
      {polls.map((poll, i) => (
        <Line
          key={poll}
          dataKey={poll}
          name={poll}
          stroke={STYLES[i % STYLES.length].stroke}
          strokeDasharray={STYLES[i % STYLES.length].dash}
          strokeWidth={2.5}
          dot={{ r: 3.5, fill: STYLES[i % STYLES.length].stroke }}
          connectNulls={false}
          isAnimationActive={false}
        />
      ))}
    </LineChart>
  );
}
