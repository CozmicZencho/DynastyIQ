import { Bar, CartesianGrid, ComposedChart, Legend, Line, ReferenceLine, Tooltip, XAxis, YAxis } from "recharts";

import { useNavigate } from "react-router";

import { clickedIndex, hintLabel } from "@/components/chartHint";
import { CLICK_HINT, timelinePath } from "@/lib/chartLinks";
import { coachRoleAbbreviation } from "@/lib/format";
import { finalRankText, type ProgressionPoint } from "@/lib/coachingProgression";

const axis = { stroke: "var(--border)", tick: { fill: "var(--muted-foreground)", fontSize: 12 } };
const tooltip = { background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 6 };

/** A dashed line where each new job starts, named with the school and role on the top chart. */
function jobLines(points: ProgressionPoint[], named: boolean) {
  return points
    .filter((p, i) => p.newJob && i > 0)
    .map((p) => (
      <ReferenceLine
        key={p.key}
        x={p.label}
        stroke="var(--muted-foreground)"
        strokeOpacity={0.7}
        strokeDasharray="4 4"
        label={
          named
            ? {
                value: `${p.team.abbreviation ?? p.team.schoolName} ${coachRoleAbbreviation(p.role)}`,
                position: "insideTopLeft",
                fill: "var(--muted-foreground)",
                fontSize: 11,
              }
            : undefined
        }
      />
    ));
}

/**
 * The coaching progression: `winning` draws each season's winning percentage as bars with the career
 * percentage after it as a line; `rank` draws the final rank, No. 1 at the top (unranked seasons leave a gap).
 * Clicking a season opens it on the Timeline page.
 */
export default function CoachingProgressionChart({
  points,
  kind,
}: {
  points: ProgressionPoint[];
  kind: "winning" | "rank";
}) {
  const navigate = useNavigate();
  const style = {
    width: "100%",
    maxWidth: 960,
    aspectRatio: kind === "winning" ? 2.6 : 3.6,
    marginInline: "auto",
    cursor: "pointer",
  };
  const onClick = (state: { activeIndex?: unknown }) => {
    const index = clickedIndex(state);
    if (index !== null && points[index]) void navigate(timelinePath(points[index].year));
  };
  const labelFormatter = (label: unknown) => hintLabel(String(label), CLICK_HINT.timeline);
  if (kind === "rank") {
    return (
      // A band axis, like the bar chart above, so each season sits under its bar.
      <ComposedChart
        data={points}
        responsive
        style={style}
        margin={{ top: 8, right: 16, bottom: 8, left: 0 }}
        onClick={onClick}
      >
        <CartesianGrid stroke="var(--border)" strokeOpacity={0.6} />
        <XAxis dataKey="label" scale="band" {...axis} />
        <YAxis
          reversed
          domain={[1, 25]}
          ticks={[1, 5, 10, 15, 20, 25]}
          width={48}
          padding={{ top: 8, bottom: 8 }}
          {...axis}
        />
        <Tooltip
          contentStyle={tooltip}
          labelFormatter={labelFormatter}
          formatter={(_value, _name, item) => [finalRankText(item.payload as ProgressionPoint), "Final rank"]}
        />
        {jobLines(points, false)}
        <Line
          dataKey="finalRank"
          name="Final rank"
          stroke="var(--primary)"
          strokeWidth={2.5}
          dot={{ r: 4, fill: "var(--primary)" }}
          connectNulls={false}
          isAnimationActive={false}
        />
      </ComposedChart>
    );
  }
  return (
    <ComposedChart
      data={points}
      responsive
      style={style}
      margin={{ top: 16, right: 16, bottom: 8, left: 0 }}
      onClick={onClick}
    >
      <CartesianGrid stroke="var(--border)" strokeOpacity={0.6} vertical={false} />
      <XAxis dataKey="label" {...axis} />
      <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" width={48} {...axis} />
      <Tooltip
        contentStyle={tooltip}
        labelFormatter={labelFormatter}
        formatter={(value, name) => [value === null || value === undefined ? "—" : `${Math.round(Number(value))}%`, name]}
      />
      <Legend wrapperStyle={{ fontSize: 12 }} itemSorter={null} />
      {jobLines(points, true)}
      <Bar dataKey="winPct" name="Season" fill="var(--primary)" fillOpacity={0.85} radius={[3, 3, 0, 0]} maxBarSize={56} isAnimationActive={false} />
      <Line
        dataKey="careerWinPct"
        name="Career so far"
        stroke="var(--muted-foreground)"
        strokeDasharray="6 4"
        strokeWidth={2.5}
        dot={{ r: 3, fill: "var(--muted-foreground)" }}
        isAnimationActive={false}
      />
    </ComposedChart>
  );
}
