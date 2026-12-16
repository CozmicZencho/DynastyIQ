import type { TeamEfficiency } from "@/types/teamEfficiency";
import { measureText, scoreText } from "./efficiencyFormat";

const th = "px-4 py-3 font-medium";
const td = "px-4 py-2.5";

/** The chart's values as a table: what each measure is, its value, and its score. */
export function TeamEfficiencyTable({
  profile,
  compare,
}: {
  profile: TeamEfficiency;
  compare: TeamEfficiency | null;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" aria-label={`Team efficiency measures, ${profile.year}`}>
        <thead className="border-b text-left text-muted-foreground">
          <tr>
            <th className={th}>Measure</th>
            <th className={`${th} text-right`}>{profile.year}</th>
            <th className={`${th} text-right`}>Score</th>
            {compare && <th className={`${th} text-right`}>{compare.year}</th>}
            {compare && <th className={`${th} text-right`}>Score</th>}
            <th className={`${th} text-right`}>Scale (0 to 100)</th>
          </tr>
        </thead>
        <tbody>
          {profile.measures.map((m) => {
            const other = compare?.measures.find((c) => c.key === m.key) ?? null;
            return (
              <tr key={m.key} className="border-b last:border-0">
                <td className={td}>
                  <div>{m.label}</div>
                  <div className="text-xs text-muted-foreground">
                    {m.description} {m.games === 1 ? "1 game." : `${m.games} games.`}
                  </div>
                </td>
                <td className={`${td} text-right tabular-nums`}>{measureText(m.value, m.unit)}</td>
                <td className={`${td} text-right font-medium tabular-nums`}>{scoreText(m.score)}</td>
                {compare && (
                  <td className={`${td} text-right tabular-nums`}>{measureText(other?.value ?? null, m.unit)}</td>
                )}
                {compare && <td className={`${td} text-right tabular-nums`}>{scoreText(other?.score ?? null)}</td>}
                <td className={`${td} text-right whitespace-nowrap text-muted-foreground tabular-nums`}>
                  {measureText(m.worst, m.unit)} to {measureText(m.best, m.unit)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
