import { type DotItemDotProps, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, Tooltip } from "recharts";

import type { EfficiencyMeasure } from "@/types/teamEfficiency";
import { beyondBest, measureText, scoreText } from "./efficiencyFormat";

interface Point {
  label: string;
  measure: EfficiencyMeasure;
  compare: EfficiencyMeasure | null;
  /** Recharts needs numbers: a measure with no value sits at the center. */
  season: number;
  other: number | null;
}

/** One outline on the radar: a season, or a player. */
export interface RadarSeries {
  /** "2027", or a player's name: shown in the legend and tooltip. */
  name: string;
  measures: EfficiencyMeasure[];
}

function points(series: RadarSeries, compare: RadarSeries | null): Point[] {
  return series.measures.map((measure) => {
    const other = compare?.measures.find((m) => m.key === measure.key) ?? null;
    return {
      label: measure.label,
      measure,
      compare: other,
      season: measure.score ?? 0,
      other: compare ? (other?.score ?? 0) : null,
    };
  });
}

/** A five-pointed star centred on (cx, cy). */
function starPath(cx: number, cy: number, outer: number, inner: number): string {
  const corners = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  });
  return `M${corners.join("L")}Z`;
}

/** A dot at each measure, or a star where the value is past the top of the scale. */
function SeasonDot({ cx, cy, payload, index }: DotItemDotProps) {
  if (cx == null || cy == null) return null;
  const point = payload as Point | undefined;
  if (point && beyondBest(point.measure)) {
    return (
      <path
        key={index}
        d={starPath(cx, cy, 11, 4.5)}
        fill="var(--primary)"
        stroke="var(--card)"
        strokeWidth={1.5}
        role="img"
        aria-label={`${point.label}: past the top of the scale`}
      />
    );
  }
  return <circle key={index} cx={cx} cy={cy} r={3} fill="var(--primary)" />;
}

function ChartTooltip({
  active,
  payload,
  name,
  compareName,
}: {
  active?: boolean;
  payload?: { payload: Point }[];
  name: string;
  compareName: string | null;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  const rows: [string, EfficiencyMeasure][] = [[name, point.measure]];
  if (compareName !== null && point.compare) rows.push([compareName, point.compare]);
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
      <div className="font-medium">{point.label}</div>
      <div className="mb-1 text-xs text-muted-foreground">{point.measure.description}</div>
      {beyondBest(point.measure) && (
        <div className="mb-1 text-xs text-muted-foreground">★ Past the top of the scale; the score stops at 100.</div>
      )}
      {rows.map(([y, m]) => (
        <div key={y} className="flex justify-between gap-4 tabular-nums">
          <span className="text-muted-foreground">{y}</span>
          <span>
            {measureText(m.value, m.unit)} · score {scoreText(m.score)}
            {beyondBest(m) && " ★"}
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * A profile radar: the team efficiency profile, or a player's. Recharts is large, so the Analytics
 * pages load this file lazily: import only types from it elsewhere.
 *
 * Every measure is scored 0–100, higher always better. The series fills in the school's accent;
 * one to compare is a dashed outline. A value past the top benchmark scores 100 and is marked
 * with a star.
 */
export default function ProfileRadarChart({
  series,
  compare,
  label,
}: {
  series: RadarSeries;
  compare: RadarSeries | null;
  /** The figure's accessible name, like "Team efficiency profile, 2027". */
  label: string;
}) {
  const data = points(series, compare);
  const anyStar = series.measures.some(beyondBest);
  return (
    <figure aria-label={label}>
      <RadarChart
        responsive
        data={data}
        outerRadius="75%"
        margin={{ top: 16, right: 88, bottom: 16, left: 88 }}
        style={{ width: "100%", maxWidth: 640, aspectRatio: 1.25, marginInline: "auto" }}
      >
        <PolarGrid stroke="var(--border)" />
        <PolarAngleAxis dataKey="label" tickSize={16} tick={{ fill: "var(--muted-foreground)", fontSize: 12 }} />
        <PolarRadiusAxis domain={[0, 100]} tickCount={5} tick={false} axisLine={false} />
        {compare && (
          <Radar
            name={compare.name}
            dataKey="other"
            stroke="var(--muted-foreground)"
            strokeWidth={2}
            strokeDasharray="5 4"
            fill="none"
            isAnimationActive={false}
          />
        )}
        <Radar
          name={series.name}
          dataKey="season"
          stroke="var(--primary)"
          strokeWidth={2}
          fill="var(--primary)"
          fillOpacity={0.2}
          dot={SeasonDot}
          isAnimationActive={false}
        />
        <Tooltip content={<ChartTooltip name={series.name} compareName={compare?.name ?? null} />} />
      </RadarChart>
      {(compare || anyStar) && (
        <figcaption className="flex flex-wrap justify-center gap-x-6 gap-y-1 text-sm text-muted-foreground">
          {compare && (
            <>
              <span className="flex items-center gap-2">
                <span className="h-0.5 w-5 bg-primary" />
                {series.name}
              </span>
              <span className="flex items-center gap-2">
                <span className="w-5 border-t-2 border-dashed border-muted-foreground" />
                {compare.name}
              </span>
            </>
          )}
          {anyStar && (
            <span className="flex items-center gap-2">
              <span className="text-primary">★</span>
              Past the top of the scale (scores stop at 100)
            </span>
          )}
        </figcaption>
      )}
    </figure>
  );
}
