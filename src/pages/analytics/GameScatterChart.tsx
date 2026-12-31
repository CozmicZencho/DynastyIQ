import {
  CartesianGrid,
  ReferenceArea,
  ReferenceLine,
  Scatter,
  ScatterChart,
  type ScatterShapeProps,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useNavigate } from "react-router";

import { CLICK_HINT, gamePath } from "@/lib/chartLinks";
import type { GameEfficiency, TeamEfficiency } from "@/types/teamEfficiency";
import { outcome, QUADRANT_LABELS, resultText, yardsPerPlayText } from "./gameFormat";

interface Point {
  game: GameEfficiency;
  x: number;
  y: number;
}

function plotted(profile: TeamEfficiency): Point[] {
  return profile.byGame.flatMap((game) =>
    game.yardsPerPlay === null || game.yardsPerPlayAllowed === null
      ? []
      : [{ game, x: game.yardsPerPlay, y: game.yardsPerPlayAllowed }],
  );
}

/** Whole yards around every game and the typical line, with room to spare. */
function domain(values: number[], typical: number): [number, number] {
  const low = Math.min(typical, ...values);
  const high = Math.max(typical, ...values);
  return [Math.max(0, Math.floor(low - 0.5)), Math.ceil(high + 0.5)];
}

/** A game's dot, which opens the game when clicked; it grows a little under the pointer. */
function dot(win: boolean, open: (gameId: number) => void) {
  return function GameDot({ cx, cy, payload, isActive }: ScatterShapeProps) {
    if (cx == null || cy == null) return null;
    const point = payload as Point | undefined;
    const r = (win ? 7 : 6) + (isActive ? 2 : 0);
    return (
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill={win ? "var(--primary)" : "var(--card)"}
        stroke={win ? "var(--card)" : "var(--muted-foreground)"}
        strokeWidth={win ? 1.5 : 2.5}
        className="cursor-pointer"
        onClick={() => point && open(point.game.gameId)}
      />
    );
  };
}

function ChartTooltip({ active, payload }: { active?: boolean; payload?: { payload: Point }[] }) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  const { game } = point;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
      <div className="font-medium">
        {game.weekLabel}: {game.opponent.schoolName}
      </div>
      <div className="mb-1 text-xs text-muted-foreground">{resultText(game)}</div>
      <div className="flex justify-between gap-4 tabular-nums">
        <span className="text-muted-foreground">Yards per play</span>
        <span>{yardsPerPlayText(game.yardsPerPlay)}</span>
      </div>
      <div className="flex justify-between gap-4 tabular-nums">
        <span className="text-muted-foreground">Allowed</span>
        <span>{yardsPerPlayText(game.yardsPerPlayAllowed)}</span>
      </div>
      <div className="mt-1 text-xs text-muted-foreground">{CLICK_HINT.game}</div>
    </div>
  );
}

const quadrantLabel = { fill: "var(--muted-foreground)", fontSize: 12 };

/**
 * One dot per game: the coach's yards per play across, the opponent's down, with less allowed
 * at the top so the best games sit top right. Dashed lines mark a typical FBS team and split the
 * games into four kinds. Wins are filled in the school's accent; losses are hollow. A dot opens its game.
 * Recharts is large, so the Analytics page loads this file lazily: import only types from it elsewhere.
 */
export default function GameScatterChart({ profile }: { profile: TeamEfficiency }) {
  const navigate = useNavigate();
  const open = (gameId: number) => void navigate(gamePath(gameId));
  const points = plotted(profile);
  const typical = profile.typicalYardsPerPlay;
  const [xMin, xMax] = domain(
    points.map((p) => p.x),
    typical,
  );
  const [yMin, yMax] = domain(
    points.map((p) => p.y),
    typical,
  );
  const wins = points.filter((p) => outcome(p.game) === "win");
  const others = points.filter((p) => outcome(p.game) !== "win");
  return (
    <figure aria-label={`Offense and defense by game, ${profile.year}`}>
      <ScatterChart
        responsive
        margin={{ top: 8, right: 16, bottom: 24, left: 8 }}
        style={{ width: "100%", maxWidth: 720, aspectRatio: 1.5, marginInline: "auto" }}
      >
        <ReferenceArea
          x1={typical}
          x2={xMax}
          y1={yMin}
          y2={typical}
          fill="var(--primary)"
          fillOpacity={0.08}
          label={{ ...quadrantLabel, value: QUADRANT_LABELS.dominant, position: "insideTopRight" }}
        />
        <ReferenceArea
          x1={xMin}
          x2={typical}
          y1={yMin}
          y2={typical}
          fillOpacity={0}
          label={{ ...quadrantLabel, value: QUADRANT_LABELS.defensiveBattle, position: "insideTopLeft" }}
        />
        <ReferenceArea
          x1={typical}
          x2={xMax}
          y1={typical}
          y2={yMax}
          fillOpacity={0}
          label={{ ...quadrantLabel, value: QUADRANT_LABELS.shootout, position: "insideBottomRight" }}
        />
        <ReferenceArea
          x1={xMin}
          x2={typical}
          y1={typical}
          y2={yMax}
          fill="var(--muted-foreground)"
          fillOpacity={0.08}
          label={{ ...quadrantLabel, value: QUADRANT_LABELS.struggle, position: "insideBottomLeft" }}
        />
        <CartesianGrid stroke="var(--border)" strokeOpacity={0.6} />
        <ReferenceLine x={typical} stroke="var(--muted-foreground)" strokeDasharray="5 4" />
        <ReferenceLine y={typical} stroke="var(--muted-foreground)" strokeDasharray="5 4" />
        <XAxis
          type="number"
          dataKey="x"
          domain={[xMin, xMax]}
          allowDataOverflow
          tickCount={xMax - xMin + 1}
          stroke="var(--border)"
          tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
          label={{
            value: "Your yards per play →",
            position: "bottom",
            offset: 8,
            fill: "var(--muted-foreground)",
            fontSize: 12,
          }}
        />
        <YAxis
          type="number"
          dataKey="y"
          reversed
          domain={[yMin, yMax]}
          allowDataOverflow
          tickCount={yMax - yMin + 1}
          width={56}
          stroke="var(--border)"
          tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
          label={{
            value: "← Yards per play allowed",
            angle: -90,
            position: "insideLeft",
            offset: 12,
            style: { textAnchor: "middle" },
            fill: "var(--muted-foreground)",
            fontSize: 12,
          }}
        />
        <Scatter name="Losses" data={others} shape={dot(false, open)} isAnimationActive={false} />
        <Scatter name="Wins" data={wins} shape={dot(true, open)} isAnimationActive={false} />
        <Tooltip cursor={false} content={<ChartTooltip />} />
      </ScatterChart>
      <figcaption className="flex flex-wrap justify-center gap-x-6 gap-y-1 text-sm text-muted-foreground">
        <span className="flex items-center gap-2">
          <span className="size-3 rounded-full bg-primary" />
          Win
        </span>
        <span className="flex items-center gap-2">
          <span className="size-3 rounded-full border-2 border-muted-foreground" />
          Loss
        </span>
        <span className="flex items-center gap-2">
          <span className="w-5 border-t-2 border-dashed border-muted-foreground" />
          Typical FBS team ({typical.toFixed(1)} yards per play)
        </span>
      </figcaption>
    </figure>
  );
}

