import type { AdvancedMeasure } from "@/types/teamEfficiency";
import { ADVANCED_GROUP_LABELS, advancedEdge, advancedEdgeText, advancedText } from "./efficiencyFormat";

const th = "px-3 py-3 font-medium";
const td = "px-3 py-2.5";
const num = `${td} text-right tabular-nums`;

/** "4 games.", or "No games." for one side of a measure. */
function gamesText(count: number): string {
  return count === 0 ? "No games" : count === 1 ? "1 game" : `${count} games`;
}

/** The advanced measures, the team's value beside its opponents', grouped, with the edge in the team's favor. */
export function AdvancedEfficiencyTable({ measures, label }: { measures: AdvancedMeasure[]; label: string }) {
  const groups = [...new Set(measures.map((m) => m.group))];
  return (
    <div className="max-w-5xl overflow-x-auto">
      <table className="w-full text-sm" aria-label={label}>
        <thead className="border-b text-left text-muted-foreground">
          <tr>
            <th className={th}>Measure</th>
            <th className={`${th} text-right`}>Your team</th>
            <th className={`${th} text-right`}>Opponents</th>
            <th className={`${th} text-right`}>Edge</th>
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group}>
            <tr className="border-b bg-muted/40">
              <th colSpan={4} scope="colgroup" className={`${td} text-left text-xs font-semibold text-muted-foreground`}>
                {ADVANCED_GROUP_LABELS[group]}
              </th>
            </tr>
            {measures
              .filter((m) => m.group === group)
              .map((m) => {
                const edge = advancedEdge(m);
                const cell = (value: number | null, side: "team" | "opponents", games: number) => (
                  <td className={`${num} ${edge === side ? "font-semibold" : edge ? "text-muted-foreground" : ""}`}>
                    <div>
                      {advancedText(value, m.unit)}
                      {edge === side && <span className="sr-only"> (the edge)</span>}
                    </div>
                    <div className="text-xs font-normal text-muted-foreground">{gamesText(games)}</div>
                  </td>
                );
                return (
                  <tr key={m.key} className="border-b last:border-0">
                    <th scope="row" className={`${td} text-left font-normal`}>
                      <div>{m.label}</div>
                      <div className="text-xs text-muted-foreground">{m.description}</div>
                    </th>
                    {cell(m.value, "team", m.games)}
                    {cell(m.allowed, "opponents", m.allowedGames)}
                    <td className={`${num} whitespace-nowrap`}>{advancedEdgeText(m)}</td>
                  </tr>
                );
              })}
          </tbody>
        ))}
      </table>
    </div>
  );
}
