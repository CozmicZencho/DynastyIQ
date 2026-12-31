import { Link } from "react-router";

import { gamePath } from "@/lib/chartLinks";
import type { TeamEfficiency } from "@/types/teamEfficiency";
import { QUADRANT_LABELS, quadrant, resultText, yardsPerPlayText } from "./gameFormat";

const th = "px-4 py-3 font-medium";
const td = "px-4 py-2.5";

/** The game chart's values as a table: each game's yards per play both ways, and where it falls. */
export function GameTable({ profile }: { profile: TeamEfficiency }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" aria-label={`Yards per play by game, ${profile.year}`}>
        <thead className="border-b text-left text-muted-foreground">
          <tr>
            <th className={th}>Week</th>
            <th className={th}>Opponent</th>
            <th className={th}>Result</th>
            <th className={`${th} text-right`}>Yards per play</th>
            <th className={`${th} text-right`}>Allowed</th>
            <th className={th}>Kind of game</th>
          </tr>
        </thead>
        <tbody>
          {profile.byGame.map((game) => {
            const kind = quadrant(game, profile.typicalYardsPerPlay);
            return (
              <tr key={game.gameId} className="border-b last:border-0">
                <td className={`${td} whitespace-nowrap`}>{game.weekLabel}</td>
                <td className={td}>
                  <Link to={gamePath(game.gameId)} className="font-medium hover:underline">
                    {game.opponent.schoolName}
                  </Link>
                </td>
                <td className={`${td} whitespace-nowrap tabular-nums`}>{resultText(game)}</td>
                <td className={`${td} text-right tabular-nums`}>{yardsPerPlayText(game.yardsPerPlay)}</td>
                <td className={`${td} text-right tabular-nums`}>{yardsPerPlayText(game.yardsPerPlayAllowed)}</td>
                <td className={`${td} text-muted-foreground`}>{kind ? QUADRANT_LABELS[kind] : "Not plotted"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
