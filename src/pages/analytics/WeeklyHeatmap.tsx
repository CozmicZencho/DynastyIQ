import type { CSSProperties } from "react";
import { Link } from "react-router";

import { gamePath } from "@/lib/chartLinks";
import type { EfficiencyMeasure, TeamEfficiency } from "@/types/teamEfficiency";
import { beyondBest, measureText, scoreText } from "./efficiencyFormat";
import { opponentShort, resultText, shortWeek } from "./gameFormat";

/**
 * A score's cell: the school's accent mixed into the card, stronger the higher the score. Theme
 * tokens only, so the scale follows the school colors; the number in the cell carries the value.
 */
export function cellStyle(score: number | null): CSSProperties | undefined {
  if (score === null) return undefined;
  const share = Math.round(10 + Math.min(100, Math.max(0, score)) * 0.8);
  return {
    backgroundColor: `color-mix(in oklab, var(--primary) ${share}%, var(--card))`,
    color: share >= 55 ? "var(--primary-foreground)" : "var(--foreground)",
  };
}

function Cell({ measure }: { measure: EfficiencyMeasure | undefined }) {
  const score = measure?.score ?? null;
  const star = measure !== undefined && beyondBest(measure);
  const title = measure
    ? `${measure.label}: ${measureText(measure.value, measure.unit)}, score ${scoreText(score)}${star ? ", past the top of the scale" : ""}`
    : undefined;
  return (
    <td className="p-0.5">
      <div
        className={`flex h-9 min-w-12 items-center justify-center rounded-md text-sm font-medium tabular-nums ${
          score === null ? "bg-muted/40 text-muted-foreground" : ""
        }`}
        style={cellStyle(score)}
        title={title}
      >
        {star && (
          <span className="mr-0.5 text-xs" aria-label="Past the top of the scale">
            ★
          </span>
        )}
        {scoreText(score)}
      </div>
    </td>
  );
}

/**
 * The weekly heatmap: the radar's eight measures down the side, one column per game, each cell
 * that game's 0–100 score on the same benchmarks. It is a real table, so it needs no second one.
 */
export function WeeklyHeatmap({ profile }: { profile: TeamEfficiency }) {
  return (
    <div className="relative overflow-x-auto">
      <table
        className="w-full border-separate border-spacing-0 text-sm"
        aria-label={`Weekly performance scores, ${profile.year}`}
      >
        <thead>
          <tr>
            <th className="px-2 pb-2 text-left font-medium text-muted-foreground">Measure</th>
            {profile.byGame.map((game) => (
              <th
                key={game.gameId}
                scope="col"
                className="px-0.5 pb-2 text-center font-medium whitespace-nowrap"
                title={`${game.weekLabel}: ${game.opponent.schoolName}, ${resultText(game)}`}
              >
                <Link to={gamePath(game.gameId)} className="block rounded hover:bg-muted/60">
                  <div>{shortWeek(game.weekLabel)}</div>
                  <div className="text-xs font-normal text-muted-foreground">{opponentShort(game)}</div>
                  <div className="text-xs font-normal text-muted-foreground tabular-nums">{resultText(game)}</div>
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {profile.measures.map((m) => (
            <tr key={m.key}>
              <th scope="row" className="px-2 py-0.5 text-left font-normal whitespace-nowrap">
                {m.label}
              </th>
              {profile.byGame.map((game) => (
                <Cell key={game.gameId} measure={game.measures.find((g) => g.key === m.key)} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 flex items-center justify-end gap-2 text-xs text-muted-foreground">
        <span>0</span>
        <span
          className="h-2.5 w-32 rounded-full"
          style={{
            backgroundImage: "linear-gradient(to right, color-mix(in oklab, var(--primary) 10%, var(--card)), var(--primary))",
          }}
        />
        <span>100</span>
        <span className="ml-3">— not recorded</span>
      </div>
    </div>
  );
}
