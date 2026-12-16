import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { TREND_CHARTS, type TrendChart, type TrendRow, trendText } from "./trendsFormat";

const STYLES = [
  { stroke: "var(--primary)", dash: undefined },
  { stroke: "var(--muted-foreground)", dash: "6 4" },
];

const axis = { stroke: "var(--border)", tick: { fill: "var(--muted-foreground)", fontSize: 12 } };
const tooltip = { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6 };
const chartStyle = { width: "100%", aspectRatio: 1.8 };
const margin = { top: 8, right: 16, bottom: 0, left: 0 };

/** The small trend charts, one per measure, with the season picked on the page marked. */
export default function TeamTrendCharts({ rows, year }: { rows: TrendRow[]; year: number | null }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {TREND_CHARTS.map((chart) => (
        <figure key={chart.title} aria-label={`${chart.title} by season, ${chart.unit}`} className="min-w-0">
          <figcaption className="mb-2 text-sm font-medium">
            {chart.title} <span className="font-normal text-muted-foreground">({chart.unit})</span>
          </figcaption>
          {chart.signed ? (
            <MarginChart chart={chart} rows={rows} year={year} />
          ) : (
            <LinesChart chart={chart} rows={rows} year={year} />
          )}
        </figure>
      ))}
    </div>
  );
}

type ChartProps = { chart: TrendChart; rows: TrendRow[]; year: number | null };

function Marker({ year, rows }: { year: number | null; rows: TrendRow[] }) {
  if (year === null || !rows.some((r) => r.year === year)) return null;
  return <ReferenceLine x={year} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeDasharray="2 4" />;
}

function LinesChart({ chart, rows, year }: ChartProps) {
  return (
    <LineChart data={rows} responsive style={chartStyle} margin={margin}>
      <CartesianGrid stroke="var(--border)" strokeOpacity={0.6} vertical={false} />
      <XAxis dataKey="year" padding={{ left: 16, right: 16 }} {...axis} />
      <YAxis width={44} domain={[0, "auto"]} allowDecimals={false} {...axis} />
      {Marker({ year, rows })}
      <Tooltip
        formatter={(value) => trendText(typeof value === "number" ? value : null, chart.decimals)}
        contentStyle={tooltip}
      />
      <Legend wrapperStyle={{ fontSize: 12 }} itemSorter={null} />
      {chart.lines.map((line, i) => (
        <Line
          key={line.key}
          dataKey={line.key}
          name={line.name}
          stroke={STYLES[i].stroke}
          strokeDasharray={STYLES[i].dash}
          strokeWidth={2.5}
          dot={{ r: 3.5, fill: STYLES[i].stroke }}
          connectNulls={false}
          isAnimationActive={false}
        />
      ))}
    </LineChart>
  );
}

/** Bars above zero in the school's color, below zero muted (red schools would make a red "bad" bar unreadable). */
function MarginChart({ chart, rows, year }: ChartProps) {
  const key = chart.lines[0].key;
  return (
    <BarChart data={rows} responsive style={chartStyle} margin={margin}>
      <CartesianGrid stroke="var(--border)" strokeOpacity={0.6} vertical={false} />
      <XAxis dataKey="year" {...axis} />
      <YAxis width={44} domain={([min, max]: readonly number[]) => [Math.min(min, -1), Math.max(max, 1)]} {...axis} />
      <ReferenceLine y={0} stroke="var(--muted-foreground)" />
      {Marker({ year, rows })}
      <Tooltip
        formatter={(value) => trendText(typeof value === "number" ? value : null, chart.decimals, true)}
        contentStyle={tooltip}
        cursor={{ fill: "var(--muted)", fillOpacity: 0.4 }}
      />
      <Bar dataKey={key} name={chart.lines[0].name} isAnimationActive={false} maxBarSize={48}>
        {rows.map((row) => (
          <Cell key={row.year} fill={(row[key] ?? 0) < 0 ? "var(--muted-foreground)" : "var(--primary)"} />
        ))}
      </Bar>
    </BarChart>
  );
}
