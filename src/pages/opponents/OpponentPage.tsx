import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, Swords } from "lucide-react";

import { NoDynasty } from "@/components/NoDynasty";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { plural } from "@/lib/format";
import { recordText, winPercentage } from "@/pages/career/CareerDashboard";
import { classText } from "@/pages/scouting/ScoutingPage";
import { getOpponentReport } from "@/services/opponents";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { OpponentMeeting, OpponentReport } from "@/types/opponents";

import { RivalryTile } from "./OpponentsPage";
import { averageScore, resultText, signed, streakText, teamName, whenText } from "./opponentFormat";

const th = "px-4 py-3 font-medium";
const td = "px-4 py-2.5";

/** One opponent's scouting report: the series, key games, every meeting, and their roster when it was read. */
export function OpponentPage() {
  const { teamId } = useParams();
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const [report, setReport] = useState<OpponentReport | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (dynastyId === null || !teamId) return;
    let cancelled = false;
    setLoaded(false);
    getOpponentReport(dynastyId, Number(teamId))
      .then((next) => {
        if (cancelled) return;
        setReport(next);
        setError(null);
        setLoaded(true);
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [dynastyId, teamId]);

  const back = (
    <Link to="/opponents" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
      <ArrowLeft aria-hidden className="size-4" />
      All opponents
    </Link>
  );

  if (!active) {
    return (
      <>
        <PageHeader title="Opponent" />
        {dynastyStatus !== "loading" && (
          <NoDynasty icon={Swords} description="Start a dynasty to follow your series against each opponent." />
        )}
      </>
    );
  }

  if (!report) {
    return (
      <>
        <PageHeader title="Opponent" actions={back} />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {loaded && !report && <p className="text-sm text-muted-foreground">This dynasty has no coach yet.</p>}
      </>
    );
  }

  const { series, averages, scouting } = report;
  const name = teamName(report.opponent);
  const played = series.record.wins + series.record.losses;
  const keyGames: { label: string; meeting: OpponentMeeting | null }[] = [
    { label: "First meeting", meeting: series.firstMeeting },
    { label: "Last meeting", meeting: series.lastMeeting },
    { label: "Next meeting", meeting: series.nextMeeting },
    { label: "Biggest win", meeting: series.biggestWin },
    { label: "Toughest loss", meeting: series.biggestLoss },
  ];

  return (
    <>
      <PageHeader
        title={`vs ${name}`}
        description={[report.opponent.nickname, report.opponent.conference].filter(Boolean).join(" · ") || undefined}
        actions={back}
      />
      <div className="space-y-6">
        <section aria-label="Series" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Tile label="Series record" value={recordText(series.record)} note={winPercentage(series.record)} />
          <Tile label="Streak" value={streakText(series.streak)} />
          <Tile label="Longest winning streak" value={String(series.longestWinStreak)} />
          <Tile label="Average score" value={averageScore(series)} />
        </section>

        {report.rivalries.length > 0 && (
          <ul aria-label="Rivalries" className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {report.rivalries.map((r) => (
              <RivalryTile key={`${r.team.id}-${r.name}`} rivalry={r} />
            ))}
          </ul>
        )}

        <div className="grid gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Key games</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="divide-y text-sm">
                {keyGames.map(({ label, meeting }) => (
                  <div key={label} className="flex flex-wrap justify-between gap-2 py-2">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd>
                      {meeting ? (
                        <Link to={`/games/${meeting.gameId}`} className="font-medium hover:underline">
                          {whenText(meeting)} · {resultText(meeting)}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>How the games went</CardTitle>
              <CardDescription>
                {averages.games > 0
                  ? `Per game, from the ${plural(averages.games, "box score")} recorded.`
                  : "Enter a box score for a game against them to see yards and turnovers."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="divide-y text-sm">
                <Row label="Games played" value={String(played)} />
                <Row label="Points scored per game" value={per(series.pointsFor, played)} />
                <Row label="Points allowed per game" value={per(series.pointsAgainst, played)} />
                <Row label="Yards gained per game" value={fixed(averages.yardsFor)} />
                <Row label="Yards allowed per game" value={fixed(averages.yardsAgainst)} />
                <Row label="Turnover margin per game" value={signed(averages.turnoverMargin)} />
              </dl>
              {report.bySchool.length > 1 && (
                <p className="mt-3 text-sm text-muted-foreground">
                  {report.bySchool.map((s) => `${s.team.schoolName} ${recordText(s.record)}`).join(" · ")}
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Every meeting</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            {report.meetings.length === 0 ? (
              <p className="px-6 text-sm text-muted-foreground">You haven't played {name} yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table aria-label="Meetings" className="w-full text-left text-sm">
                  <thead className="border-b text-muted-foreground">
                    <tr>
                      <th className={th}>Game</th>
                      <th className={th}>Your team</th>
                      <th className={th}>Where</th>
                      <th className={th}>Ranks</th>
                      <th className={th}>Result</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {report.meetings.map((m) => (
                      <tr key={m.gameId}>
                        <td className={td}>
                          <Link to={`/games/${m.gameId}`} className="font-medium hover:underline">
                            {whenText(m)}
                          </Link>
                        </td>
                        <td className={td}>{m.team.schoolName}</td>
                        <td className={td}>{m.location === "home" ? "Home" : m.location === "away" ? "Away" : "Neutral"}</td>
                        <td className={`${td} tabular-nums`}>
                          {m.teamRank || m.opponentRank ? `${rank(m.teamRank)} vs ${rank(m.opponentRank)}` : "—"}
                        </td>
                        <td className={td}>
                          <span className="flex items-center gap-2">
                            <span
                              className={
                                m.outcome === "win"
                                  ? "font-semibold text-success"
                                  : m.outcome === "loss"
                                    ? "font-semibold text-destructive"
                                    : "text-muted-foreground"
                              }
                            >
                              {resultText(m)}
                            </span>
                            {!m.coached && <Badge variant="outline">Not coaching</Badge>}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Scouting report</CardTitle>
            <CardDescription>
              {scouting
                ? `${name}'s roster as read in ${scouting.year}: their best players by overall.`
                : "Read their roster on the Scouting page to see their ratings and best players here."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {scouting ? (
              <>
                <dl aria-label="Team ratings" className="flex gap-8 text-sm">
                  {(
                    [
                      ["Overall", scouting.ratings.overall],
                      ["Offense", scouting.ratings.offense],
                      ["Defense", scouting.ratings.defense],
                    ] as const
                  ).map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="text-2xl font-semibold tabular-nums">{value ?? "—"}</dd>
                    </div>
                  ))}
                </dl>
                {scouting.players.length > 0 && (
                  <table aria-label="Best players" className="w-full max-w-3xl text-left text-sm">
                    <thead className="border-b text-muted-foreground">
                      <tr>
                        <th className="py-2 pr-4 font-medium">Player</th>
                        <th className="py-2 pr-4 font-medium">Position</th>
                        <th className="py-2 pr-4 font-medium">Class</th>
                        <th className="py-2 font-medium">Overall</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {scouting.players.map((p) => (
                        <tr key={p.name}>
                          <td className="py-2 pr-4 font-medium">{p.name}</td>
                          <td className="py-2 pr-4">{p.position ?? "—"}</td>
                          <td className="py-2 pr-4">{classText(p)}</td>
                          <td className="py-2 tabular-nums">{p.overall ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <p className="text-sm text-muted-foreground">
                  {plural(scouting.rosterSize, "player")} on the saved list.{" "}
                  <Link to="/scouting" className="text-foreground hover:underline">
                    Open the Scouting page
                  </Link>
                </p>
              </>
            ) : (
              <Link to="/scouting" className="text-sm hover:underline">
                Open the Scouting page
              </Link>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">
        {value}
        {note && <span className="ml-2 text-sm font-normal text-muted-foreground">{note}</span>}
      </p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-2 py-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function per(total: number, games: number): string {
  return games === 0 ? "—" : (total / games).toFixed(1);
}

function fixed(value: number | null): string {
  return value == null ? "—" : value.toFixed(1);
}

function rank(value: number | null): string {
  return value ? `#${value}` : "NR";
}
