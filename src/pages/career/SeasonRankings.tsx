import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ListOrdered, Trophy as TrophyIcon } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { rankSeasons, SCORE_PARTS, type Trophy, trophies } from "@/lib/seasonRankings";
import { getTeamTrends } from "@/services/teamTrends";
import type { CareerDashboard } from "@/types/career";
import type { SeasonTrend } from "@/types/teamTrends";
import { cellStyle } from "../analytics/WeeklyHeatmap";
import { recordText } from "./CareerDashboard";

const th = "px-4 py-3 font-medium";
const td = "px-4 py-2.5";

/** "+12.4", "−3.0", or "–" when not recorded. */
function marginText(value: number | null): string {
  if (value === null) return "–";
  const text = Math.abs(value).toFixed(1);
  return value > 0 ? `+${text}` : value < 0 ? `−${text}` : text;
}

/** The coach's seasons ranked best to worst, and the trophy case. */
export function SeasonRankings({ dynastyId, dashboard }: { dynastyId: number; dashboard: CareerDashboard }) {
  const [trends, setTrends] = useState<SeasonTrend[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    getTeamTrends(dynastyId)
      .then((found) => current && setTrends(found.seasons))
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [dynastyId]);

  const ranked = trends ? rankSeasons(dashboard.seasons, trends) : [];
  const cases = trophies(dashboard.seasons, dashboard.postseason);

  return (
    <>
      <TrophyCase trophies={cases} />
      <Card className="gap-0 overflow-hidden py-0">
        <CardHeader className="border-b px-4 py-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ListOrdered className="size-4 text-primary" />
            Your seasons ranked
          </CardTitle>
          <CardDescription>
            Every season you coached a game, scored out of 100: winning percentage ({SCORE_PARTS.winning}), final rank (
            {SCORE_PARTS.finalRank} for No. 1, less down to No. 25), scoring margin per game ({SCORE_PARTS.margin} at
            +28 or better, none at −14 or worse), and titles ({SCORE_PARTS.conferenceTitle} conference,{" "}
            {SCORE_PARTS.nationalTitle} national). Ranking the whole country waits for other teams' results in v2.0.
          </CardDescription>
        </CardHeader>
        <CardContent className="relative overflow-x-auto px-0">
          {error && <p className="px-4 py-3 text-sm text-destructive">{error}</p>}
          {trends && ranked.length === 0 && (
            <p className="px-4 py-3 text-sm text-muted-foreground">No seasons with a finished game yet.</p>
          )}
          {ranked.length > 0 && (
            <table className="w-full text-sm">
              <caption className="sr-only">Your seasons ranked</caption>
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className={`${th} text-right`}>Rank</th>
                  <th scope="col" className={th}>Season</th>
                  <th scope="col" className={`${th} text-right`}>Record</th>
                  <th scope="col" className={`${th} text-right`}>Final rank</th>
                  <th scope="col" className={`${th} text-right`} title="Points scored minus allowed, per game">
                    Margin
                  </th>
                  <th scope="col" className={th}>Titles</th>
                  <th scope="col" className={`${th} text-right`}>Score</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {ranked.map((r) => {
                  const titles = [r.season.nationalTitle && "National", r.season.conferenceTitle && "Conference"]
                    .filter(Boolean)
                    .join(", ");
                  return (
                    <tr key={r.season.seasonId}>
                      <td className={`${td} text-right font-semibold tabular-nums`}>{r.rank}</td>
                      <th scope="row" className={`${td} text-left font-medium whitespace-nowrap`}>
                        {r.season.year} {r.season.team.schoolName}
                      </th>
                      <td className={`${td} text-right tabular-nums`}>{recordText(r.season.record)}</td>
                      <td className={`${td} text-right tabular-nums`}>
                        {r.season.finalRank?.rank ? `No. ${r.season.finalRank.rank}` : "–"}
                      </td>
                      <td className={`${td} text-right tabular-nums`}>{marginText(r.marginPerGame)}</td>
                      <td className={td}>{titles || "–"}</td>
                      <td className="px-4 py-1.5 text-right">
                        <span
                          className="inline-flex h-8 min-w-14 items-center justify-center rounded-md px-2 font-semibold tabular-nums"
                          style={cellStyle(r.score)}
                          title={`Winning ${r.parts.winning}, final rank ${r.parts.finalRank}, margin ${r.parts.margin}, titles ${r.parts.titles}`}
                        >
                          {r.score.toFixed(1)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </>
  );
}

const KIND_LABELS = { national: "National titles", conference: "Conference titles", bowl: "Bowl wins" } as const;

/** Titles and bowl wins, newest first, each linked to the game that won it. */
function TrophyCase({ trophies: list }: { trophies: Trophy[] }) {
  const counts = (["national", "conference", "bowl"] as const).map((kind) => ({
    kind,
    count: list.filter((t) => t.kind === kind).length,
  }));
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="border-b px-4 py-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <TrophyIcon className="size-4 text-primary" />
          Trophy case
        </CardTitle>
        <CardDescription>
          Conference and national titles and bowl wins, from your schedules and playoff brackets.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 px-4 py-4">
        <dl className="flex flex-wrap gap-x-10 gap-y-2">
          {counts.map(({ kind, count }) => (
            <div key={kind}>
              <dt className="text-xs text-muted-foreground">{KIND_LABELS[kind]}</dt>
              <dd className="text-2xl font-semibold tabular-nums">{count}</dd>
            </div>
          ))}
        </dl>
        {list.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No titles or bowl wins yet. They show here once a conference championship, bowl, or playoff game is won.
          </p>
        ) : (
          <ul aria-label="Trophies" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((t) => (
              <li
                key={`${t.kind}-${t.year}-${t.title}`}
                className="flex gap-3 rounded-lg border p-3"
                style={{ borderColor: t.kind === "bowl" ? undefined : "var(--primary)" }}
              >
                <TrophyIcon
                  aria-hidden
                  className={`mt-0.5 size-5 shrink-0 ${t.kind === "bowl" ? "text-muted-foreground" : "text-primary"}`}
                />
                <div className="min-w-0">
                  <p className="font-medium">
                    {t.year} {t.title}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {t.schoolName}
                    {t.detail && (
                      <>
                        {" · "}
                        {t.gameId !== null ? (
                          <Link to={`/games/${t.gameId}`} className="underline-offset-2 hover:underline">
                            {t.detail}
                          </Link>
                        ) : (
                          t.detail
                        )}
                      </>
                    )}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
