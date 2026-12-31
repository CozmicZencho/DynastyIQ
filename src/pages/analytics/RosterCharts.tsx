import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart, Tooltip, XAxis, YAxis } from "recharts";

import { useNavigate } from "react-router";

import { clickedIndex, hintLabel } from "@/components/chartHint";
import { CLICK_HINT, playerPath } from "@/lib/chartLinks";
import type { DevSlice, Leader, OverallBin, WaterfallStep } from "@/lib/rosterCharts";

const axis = { stroke: "var(--border)", tick: { fill: "var(--muted-foreground)", fontSize: 12 } };
const tooltip = { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6 };
const grid = <CartesianGrid stroke="var(--border)" strokeOpacity={0.6} vertical={false} />;
const cursor = { fill: "var(--muted)", fillOpacity: 0.4 };

/** Darker for a better trait: the school's accent mixed into the card, so the order reads without a legend key. */
export const DEV_FILLS: Record<string, string> = {
  elite: "var(--primary)",
  star: "color-mix(in oklab, var(--primary) 72%, var(--card))",
  impact: "color-mix(in oklab, var(--primary) 46%, var(--card))",
  normal: "color-mix(in oklab, var(--muted-foreground) 45%, var(--card))",
};

export type RosterChart =
  | { kind: "histogram"; bins: OverallBin[] }
  | { kind: "donut"; slices: DevSlice[] }
  | { kind: "waterfall"; steps: WaterfallStep[] }
  /** `year` is the season shown: a leader's bar opens their card for it. */
  | { kind: "leaders"; leaders: Leader[]; unit: string; year: number }
  /** A season's point opens the player's card for that season. */
  | { kind: "career"; points: { year: number; total: number | null }[]; unit: string; playerId: number };

/** The Roster tab's Recharts charts, one file so Recharts loads once. */
export default function RosterChartView({ chart, label }: { chart: RosterChart; label: string }) {
  const navigate = useNavigate();
  return (
    <figure aria-label={label} className="min-w-0">
      {chart.kind === "histogram" && (
        <BarChart data={chart.bins} responsive style={{ width: "100%", aspectRatio: 1.8 }} margin={{ top: 20, right: 8 }}>
          {grid}
          <XAxis dataKey="label" {...axis} />
          <YAxis width={36} allowDecimals={false} {...axis} />
          <Tooltip contentStyle={tooltip} cursor={cursor} formatter={(v) => [`${v} players`, "Players"]} />
          <Bar dataKey="count" fill="var(--primary)" radius={[4, 4, 0, 0]} isAnimationActive={false} maxBarSize={56}>
            <LabelList dataKey="count" position="top" fill="var(--muted-foreground)" fontSize={12} />
          </Bar>
        </BarChart>
      )}
      {chart.kind === "donut" && (
        <PieChart responsive style={{ width: "100%", maxWidth: 360, aspectRatio: 1, margin: "0 auto" }}>
          <Tooltip contentStyle={tooltip} formatter={(v, n) => [`${v} players`, n]} />
          <Pie
            data={chart.slices}
            dataKey="count"
            nameKey="label"
            innerRadius="58%"
            outerRadius="92%"
            paddingAngle={1.5}
            stroke="var(--card)"
            strokeWidth={2}
            isAnimationActive={false}
          >
            {chart.slices.map((s) => (
              <Cell key={s.trait} fill={DEV_FILLS[s.trait]} />
            ))}
          </Pie>
        </PieChart>
      )}
      {chart.kind === "waterfall" && (
        <BarChart
          data={chart.steps.map((s) => ({ ...s, range: [Math.min(s.from, s.to), Math.max(s.from, s.to)] }))}
          responsive
          style={{ width: "100%", aspectRatio: 1.8 }}
          margin={{ top: 20, right: 8 }}
        >
          {grid}
          <XAxis dataKey="label" interval={0} {...axis} tick={{ ...axis.tick, fontSize: 11 }} />
          <YAxis width={36} allowDecimals={false} {...axis} />
          <Tooltip
            contentStyle={tooltip}
            cursor={cursor}
            formatter={(_v, _n, item) => {
              const step = item.payload as WaterfallStep;
              return [step.kind === "total" ? `${step.change} players` : `${step.change > 0 ? "+" : ""}${step.change}`, step.label];
            }}
          />
          <Bar dataKey="range" isAnimationActive={false} maxBarSize={64} radius={4}>
            {chart.steps.map((s) => (
              <Cell
                key={s.label}
                fill={
                  s.kind === "total"
                    ? "var(--primary)"
                    : s.kind === "up"
                      ? "color-mix(in oklab, var(--primary) 55%, var(--card))"
                      : "var(--muted-foreground)"
                }
              />
            ))}
            <LabelList
              dataKey="change"
              position="top"
              fill="var(--muted-foreground)"
              fontSize={12}
              formatter={(v) => {
                const n = Number(v);
                return n > 0 ? String(n) : n < 0 ? `−${-n}` : "0";
              }}
            />
          </Bar>
        </BarChart>
      )}
      {chart.kind === "leaders" && (
        <BarChart
          data={chart.leaders}
          layout="vertical"
          responsive
          style={{ width: "100%", height: Math.max(160, chart.leaders.length * 38 + 20), cursor: "pointer" }}
          margin={{ top: 0, right: 48, left: 8 }}
          onClick={(state) => {
            const index = clickedIndex(state);
            const leader = index === null ? undefined : chart.leaders[index];
            if (leader) void navigate(playerPath(chart.year, leader.playerId));
          }}
        >
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" width={130} {...axis} />
          <Tooltip
            contentStyle={tooltip}
            cursor={cursor}
            labelFormatter={(name) => hintLabel(String(name), CLICK_HINT.player)}
            formatter={(v) => [`${Number(v).toLocaleString()} ${chart.unit}`, ""]}
          />
          <Bar dataKey="value" fill="var(--primary)" radius={[0, 4, 4, 0]} isAnimationActive={false} barSize={22}>
            <LabelList
              dataKey="value"
              position="right"
              fill="var(--foreground)"
              fontSize={12}
              formatter={(v) => Number(v).toLocaleString()}
            />
          </Bar>
        </BarChart>
      )}
      {chart.kind === "career" && (
        <AreaChart
          data={chart.points}
          responsive
          style={{ width: "100%", aspectRatio: 2, cursor: "pointer" }}
          margin={{ top: 12, right: 16 }}
          onClick={(state) => {
            const index = clickedIndex(state);
            const point = index === null ? undefined : chart.points[index];
            if (point) void navigate(playerPath(point.year, chart.playerId));
          }}
        >
          {grid}
          <XAxis dataKey="year" {...axis} />
          <YAxis width={52} allowDecimals={false} {...axis} />
          <Tooltip
            contentStyle={tooltip}
            labelFormatter={(year) => hintLabel(String(year), CLICK_HINT.player)}
            formatter={(v) => [`${Number(v).toLocaleString()} ${chart.unit}`, "Career total"]}
          />
          <Area
            dataKey="total"
            type="linear"
            stroke="var(--primary)"
            strokeWidth={2}
            fill="var(--primary)"
            fillOpacity={0.2}
            dot={{ r: 4, fill: "var(--primary)" }}
            connectNulls={false}
            isAnimationActive={false}
          />
        </AreaChart>
      )}
    </figure>
  );
}
