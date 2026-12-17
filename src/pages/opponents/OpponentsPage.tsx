import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Flame, Swords } from "lucide-react";

import { NoDynasty } from "@/components/NoDynasty";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { recordText, winPercentage } from "@/pages/career/CareerDashboard";
import { getOpponents } from "@/services/opponents";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { Opponents, RivalrySeries } from "@/types/opponents";

import { resultText, streakText, teamName, whenText } from "./opponentFormat";

const th = "px-4 py-3 font-medium";
const td = "px-4 py-2.5";

/** Every team the coach has played, with the series record, and the rivalries of the coach's schools. */
export function OpponentsPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const [data, setData] = useState<Opponents | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (dynastyId === null) return;
    let cancelled = false;
    setLoaded(false);
    getOpponents(dynastyId)
      .then((next) => {
        if (cancelled) return;
        setData(next);
        setError(null);
        setLoaded(true);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [dynastyId]);

  const header = (
    <PageHeader
      title="Opponents"
      description="Your series against every team you have played, and your schools' rivalries. Only games you coached count."
    />
  );

  if (!active) {
    return (
      <>
        {header}
        {dynastyStatus !== "loading" && (
          <NoDynasty icon={Swords} description="Start a dynasty to follow your series against each opponent." />
        )}
      </>
    );
  }

  return (
    <>
      {header}
      {error && (
        <p role="alert" className="mb-6 text-sm text-destructive">
          {error}
        </p>
      )}
      {loaded && !data && <p className="text-sm text-muted-foreground">This dynasty has no coach yet.</p>}
      {data && (
        <div className="space-y-6">
          <RivalriesCard rivalries={data.rivalries} />
          <Card>
            <CardHeader>
              <CardTitle>Every opponent</CardTitle>
              <CardDescription>
                Most games first. A team on the schedule but not played yet shows its next meeting.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              {data.opponents.length === 0 ? (
                <p className="px-6 text-sm text-muted-foreground">
                  No games yet. Fill in a schedule and your opponents appear here.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table aria-label="Opponents" className="w-full text-left text-sm">
                    <thead className="border-b text-muted-foreground">
                      <tr>
                        <th className={th}>Opponent</th>
                        <th className={th}>Record</th>
                        <th className={th}>Win %</th>
                        <th className={th}>Streak</th>
                        <th className={th}>Last meeting</th>
                        <th className={th}>Next meeting</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.opponents.map(({ opponent, series, rivalries }) => (
                        <tr key={opponent.id}>
                          <td className={td}>
                            <span className="flex flex-wrap items-center gap-2">
                              <Link to={`/opponents/${opponent.id}`} className="font-medium hover:underline">
                                {teamName(opponent)}
                              </Link>
                              {rivalries.map((name) => (
                                <Badge key={name} variant="secondary">
                                  {name}
                                </Badge>
                              ))}
                            </span>
                          </td>
                          <td className={`${td} tabular-nums`}>{recordText(series.record)}</td>
                          <td className={`${td} tabular-nums`}>{winPercentage(series.record)}</td>
                          <td className={td}>{streakText(series.streak)}</td>
                          <td className={td}>
                            {series.lastMeeting
                              ? `${whenText(series.lastMeeting)} · ${resultText(series.lastMeeting)}`
                              : "—"}
                          </td>
                          <td className={td}>{series.nextMeeting ? whenText(series.nextMeeting) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}

function RivalriesCard({ rivalries }: { rivalries: RivalrySeries[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Rivalries</CardTitle>
        <CardDescription>
          The well-known rivalries of the schools you have coached. Each counts only the games you coached at that
          school.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rivalries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Your schools have no rivalries on the built-in list.</p>
        ) : (
          <ul aria-label="Rivalries" className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {rivalries.map((r) => (
              <RivalryTile key={`${r.team.id}-${r.opponentName}`} rivalry={r} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function RivalryTile({ rivalry: r }: { rivalry: RivalrySeries }) {
  const { series } = r;
  const played = series.record.wins + series.record.losses > 0;
  const rival = r.opponent ? (
    <Link to={`/opponents/${r.opponent.id}`} className="hover:underline">
      {r.opponent.schoolName}
    </Link>
  ) : (
    r.opponentName
  );
  return (
    <li aria-label={r.name} className="rounded-lg border bg-card p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 font-semibold">
            <Flame aria-hidden className="size-4 text-primary" />
            {r.name}
          </p>
          <p className="text-sm text-muted-foreground">
            {r.team.schoolName} vs {rival}
          </p>
        </div>
        {!r.current && <Badge variant="outline">Past school</Badge>}
      </div>
      {played ? (
        <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
          <div>
            <dt className="text-muted-foreground">Series</dt>
            <dd className="text-lg font-semibold tabular-nums">{recordText(series.record)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Streak</dt>
            <dd className="text-lg font-semibold">{streakText(series.streak)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Last</dt>
            <dd className="font-medium">
              {series.lastMeeting && (
                <Link to={`/games/${series.lastMeeting.gameId}`} className="hover:underline">
                  {series.lastMeeting.year} · {resultText(series.lastMeeting)}
                </Link>
              )}
            </dd>
          </div>
        </dl>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          {series.nextMeeting ? `First meeting: ${whenText(series.nextMeeting)}.` : "Not played yet."}
        </p>
      )}
    </li>
  );
}
