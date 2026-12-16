import type { ReactNode } from "react";
import { Link } from "react-router";
import { Medal, Trophy } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { coachRoleAbbreviation, coachRoleLabel, pollLabel } from "@/lib/format";
import type { CareerDashboard as Dashboard, CareerSplits, CoachingSeason, PostseasonGame, Record } from "@/types/career";
import type { GamePhase } from "@/types/schedule";

/** "5–2". */
export function recordText(record: Record): string {
  return `${record.wins}–${record.losses}`;
}

/** ".714", "1.000", or "—" with no games. Calculated for display, never stored. */
export function winPercentage(record: Record): string {
  const games = record.wins + record.losses;
  if (games === 0) return "—";
  const pct = (record.wins / games).toFixed(3);
  return pct.startsWith("0") ? pct.slice(1) : pct;
}

type SplitKey = Exclude<keyof CareerSplits, "ranksRecorded">;

/** Splits that need opponents' ranks at kickoff, which are often left empty. */
const RANKED_SPLITS: SplitKey[] = ["vsRanked", "vsTop10"];

const SPLITS: { key: SplitKey; label: string }[] = [
  { key: "overall", label: "Overall" },
  { key: "conference", label: "Conference games" },
  { key: "regularSeason", label: "Regular season" },
  { key: "conferenceChampionship", label: "Conference championships" },
  { key: "bowl", label: "Bowl games" },
  { key: "playoff", label: "Playoff games" },
  { key: "vsRanked", label: "Against ranked teams" },
  { key: "vsTop10", label: "Against the top 10" },
  { key: "home", label: "Home" },
  { key: "away", label: "Away" },
  { key: "neutral", label: "Neutral site" },
];

const PHASE_LABELS: Partial<{ [phase in GamePhase]: string }> = {
  conference_championship: "Conference championship",
  bowl: "Bowl",
  playoff: "Playoff",
};

const th = "px-4 py-3 font-medium";
const td = "px-4 py-2.5";

/** The coaching career dashboard: records split every way, titles, and the postseason. */
export function CareerDashboard({ dashboard }: { dashboard: Dashboard }) {
  const { splits, byRole, bySchool, seasons, postseason } = dashboard;
  const conferenceTitles = seasons.filter((s) => s.conferenceTitle).length;
  const nationalTitles = seasons.filter((s) => s.nationalTitle).length;
  const unknown = (key: SplitKey) => !splits.ranksRecorded && RANKED_SPLITS.includes(key);
  const tiles: { label: string; value: string; note?: string }[] = [
    { label: "Career record", value: recordText(splits.overall), note: winPercentage(splits.overall) },
    { label: "Bowl record", value: recordText(splits.bowl) },
    { label: "Playoff record", value: recordText(splits.playoff) },
    splits.ranksRecorded
      ? { label: "Against ranked teams", value: recordText(splits.vsRanked) }
      : { label: "Against ranked teams", value: "—", note: "No ranks entered" },
    { label: "Conference titles", value: String(conferenceTitles) },
    { label: "National titles", value: String(nationalTitles) },
  ];

  return (
    <section aria-label="Career dashboard" className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-6">
        {tiles.map((tile) => (
          <Card key={tile.label} role="group" aria-label={tile.label} className="gap-2 py-5">
            <CardHeader className="px-5">
              <CardDescription>{tile.label}</CardDescription>
            </CardHeader>
            <CardContent className="flex items-baseline gap-2 px-5">
              <p className="text-2xl font-semibold tabular-nums">{tile.value}</p>
              {tile.note && <p className="text-sm text-muted-foreground tabular-nums">{tile.note}</p>}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <TableCard title="Records by game" caption="Records by kind of game">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className={th}>Games</th>
              <th scope="col" className={`${th} text-right`}>Record</th>
              <th scope="col" className={`${th} text-right`}>Pct</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {SPLITS.map(({ key, label }) => (
              <tr key={key}>
                <th scope="row" className={`${td} text-left font-normal`}>{label}</th>
                <td className={`${td} text-right tabular-nums`}>
                  {unknown(key) ? <span className="text-muted-foreground">—</span> : recordText(splits[key])}
                </td>
                <td className={`${td} text-right text-muted-foreground tabular-nums`}>
                  {unknown(key) ? "—" : winPercentage(splits[key])}
                </td>
              </tr>
            ))}
          </tbody>
          {!splits.ranksRecorded && splits.overall.wins + splits.overall.losses > 0 && (
            <tfoot className="border-t">
              <tr>
                <td colSpan={3} className="px-4 py-3 text-xs text-muted-foreground">
                  Records against ranked teams need each opponent's rank at kickoff. Turn on{" "}
                  <span className="font-medium">Show ranks</span> on the{" "}
                  <Link to="/schedule" className="underline hover:text-foreground">
                    Schedule
                  </Link>{" "}
                  page to enter them.
                </td>
              </tr>
            </tfoot>
          )}
        </TableCard>

        <div className="space-y-6">
          <TableCard title="By role" caption="Records by role">
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className={th}>Role</th>
                <th scope="col" className={`${th} text-right`}>Seasons</th>
                <th scope="col" className={`${th} text-right`}>Record</th>
                <th scope="col" className={`${th} text-right`}>Pct</th>
                <th scope="col" className={th}>Titles</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {byRole.map((r) => (
                <tr key={r.role}>
                  <th scope="row" className={`${td} text-left font-medium`}>{coachRoleLabel(r.role)}</th>
                  <td className={`${td} text-right tabular-nums`}>{r.seasons}</td>
                  <td className={`${td} text-right tabular-nums`}>{recordText(r.record)}</td>
                  <td className={`${td} text-right text-muted-foreground tabular-nums`}>{winPercentage(r.record)}</td>
                  <td className={td}>
                    <Titles conference={r.conferenceTitles} national={r.nationalTitles} />
                  </td>
                </tr>
              ))}
            </tbody>
          </TableCard>

          <TableCard title="By school" caption="Records by school">
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className={th}>School</th>
                <th scope="col" className={th}>Years</th>
                <th scope="col" className={`${th} text-right`}>Record</th>
                <th scope="col" className={`${th} text-right`}>Pct</th>
                <th scope="col" className={th}>Titles</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {bySchool.map((s) => (
                <tr key={s.team.id}>
                  <th scope="row" className={`${td} text-left font-medium`}>
                    {s.team.schoolName}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {s.roles.map(coachRoleAbbreviation).join(", ")}
                    </span>
                  </th>
                  <td className={`${td} whitespace-nowrap`}>{years(s.firstYear, s.lastYear)}</td>
                  <td className={`${td} text-right tabular-nums`}>{recordText(s.record)}</td>
                  <td className={`${td} text-right text-muted-foreground tabular-nums`}>{winPercentage(s.record)}</td>
                  <td className={td}>
                    <Titles conference={s.conferenceTitles} national={s.nationalTitles} />
                  </td>
                </tr>
              ))}
            </tbody>
          </TableCard>
        </div>
      </div>

      <TableCard title="Season by season" caption="Season by season">
        <thead className="border-b text-left text-xs text-muted-foreground">
          <tr>
            <th scope="col" className={th}>Season</th>
            <th scope="col" className={th}>Team</th>
            <th scope="col" className={th}>Role</th>
            <th scope="col" className={`${th} text-right`}>Record</th>
            <th scope="col" className={`${th} text-right`}>Conference</th>
            <th scope="col" className={th}>Final rank</th>
            <th scope="col" className={th}>Titles</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {seasons.map((s) => (
            <tr key={s.seasonId}>
              <th scope="row" className={`${td} text-left font-medium`}>{s.year}</th>
              <td className={td}>{s.team.schoolName}</td>
              <td className={td}>
                {coachRoleLabel(s.role)}
                {s.leftDuringSeason && (
                  <Badge variant="outline" className="ml-2">
                    Left during season
                  </Badge>
                )}
              </td>
              <td className={`${td} text-right tabular-nums`}>{recordText(s.record)}</td>
              <td className={`${td} text-right tabular-nums`}>{recordText(s.conferenceRecord)}</td>
              <td className={td}>{finalRank(s)}</td>
              <td className={td}>
                <Titles conference={s.conferenceTitle ? 1 : 0} national={s.nationalTitle ? 1 : 0} />
              </td>
            </tr>
          ))}
        </tbody>
      </TableCard>

      <TableCard title="Postseason" caption="Postseason games">
        {postseason.length === 0 ? (
          <tbody>
            <tr>
              <td className="px-4 py-3 text-muted-foreground">
                No conference championship, bowl, or playoff games yet.
              </td>
            </tr>
          </tbody>
        ) : (
          <>
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className={th}>Season</th>
                <th scope="col" className={th}>Game</th>
                <th scope="col" className={th}>Team</th>
                <th scope="col" className={th}>Opponent</th>
                <th scope="col" className={th}>Result</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {postseason.map((g) => (
                <tr key={g.gameId}>
                  <th scope="row" className={`${td} text-left font-medium`}>{g.year}</th>
                  <td className={td}>{g.name ?? PHASE_LABELS[g.phase]}</td>
                  <td className={td}>{ranked(g.team.schoolName, g.teamRank)}</td>
                  <td className={td}>{ranked(g.opponent.fcs ? "FCS opponent" : g.opponent.schoolName, g.opponentRank)}</td>
                  <td className={td}>
                    <PostseasonResult game={g} />
                  </td>
                </tr>
              ))}
            </tbody>
          </>
        )}
      </TableCard>
    </section>
  );
}

function TableCard({ title, caption, children }: { title: string; caption: string; children: ReactNode }) {
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <CardHeader className="border-b px-4 py-3">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          {children}
        </table>
      </div>
    </Card>
  );
}

/** "2026", "2026–2028", or "2027–present". */
function years(first: number, last: number | null): string {
  if (last === null) return `${first}–present`;
  return last === first ? String(first) : `${first}–${last}`;
}

function ranked(name: string, rank: number | null): string {
  return rank ? `#${rank} ${name}` : name;
}

function finalRank(season: CoachingSeason): ReactNode {
  const rank = season.finalRank;
  if (!rank) return <span className="text-muted-foreground">—</span>;
  const poll = pollLabel(rank.poll).replace(" poll", "").replace(" rankings", "");
  return (
    <span className="tabular-nums">
      {rank.rank === null ? "Unranked" : `#${rank.rank}`}
      <span className="ml-1 text-xs text-muted-foreground">{poll}</span>
    </span>
  );
}

function Titles({ conference, national }: { conference: number; national: number }) {
  if (conference === 0 && national === 0) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {national > 0 && (
        <Badge>
          <Trophy aria-hidden />
          {national > 1 ? `${national} national` : "National"}
        </Badge>
      )}
      {conference > 0 && (
        <Badge variant="outline">
          <Medal aria-hidden />
          {conference > 1 ? `${conference} conference` : "Conference"}
        </Badge>
      )}
    </span>
  );
}

function PostseasonResult({ game }: { game: PostseasonGame }) {
  if (!game.outcome || game.teamScore === null || game.opponentScore === null) {
    return <span className="text-muted-foreground">Not played yet</span>;
  }
  const won = game.outcome === "win";
  return (
    <Link to={`/games/${game.gameId}`} className="tabular-nums hover:underline">
      <span className={won ? "font-semibold text-success" : "font-semibold text-destructive"}>{won ? "W" : "L"}</span>{" "}
      {game.teamScore}–{game.opponentScore}
    </Link>
  );
}
