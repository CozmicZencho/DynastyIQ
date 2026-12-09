import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ChevronRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { coachRoleLabel, pollLabel } from "@/lib/format";
import { conferenceRecord, locationPrefix, opponentName, ResultCell } from "@/pages/schedule/gameParts";
import type { CareerJob, DynastyOverview as Overview, OverviewJob, OverviewSeason } from "@/types/career";
import type { ScheduleGame, ScheduleWeek } from "@/types/schedule";

/** The coach's career, by job, then season, then week, then game. */
export function DynastyOverview({ overview }: { overview: Overview }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Dynasty overview</CardTitle>
        <CardDescription>
          Coach {overview.coach.firstName} {overview.coach.lastName} · {overview.record.wins}–{overview.record.losses}{" "}
          career. Open a job to see its seasons, a season to see its games, and a game for its details.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {overview.jobs.map((job, i) => (
          <JobSection key={job.job?.stint.id ?? `none-${i}`} group={job} startOpen={i === overview.jobs.length - 1} />
        ))}
      </CardContent>
    </Card>
  );
}

/** A button that shows or hides what is under it. */
function Toggle({
  open,
  onToggle,
  className,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className={cn(
        "flex w-full items-center gap-3 text-left transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        className,
      )}
    >
      <ChevronRight className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
      {children}
    </button>
  );
}

function years(seasons: OverviewSeason[]): string {
  const first = seasons[0]?.schedule.season.year;
  const last = seasons[seasons.length - 1]?.schedule.season.year;
  if (first === undefined) return "";
  return first === last ? String(first) : `${first}–${last}`;
}

/** How a job ended, e.g. "Fired after Week 8, 2027". */
function endedText(job: CareerJob, seasons: OverviewSeason[]): string | null {
  const { stint } = job;
  const weekLabel = (week: number | null) =>
    seasons.flatMap((s) => s.schedule.weeks).find((w) => w.week === week)?.label ?? `Week ${week}`;
  switch (stint.endReason) {
    case null:
      return null;
    case "hired_away":
      return `Hired away after ${stint.endYear}`;
    case "promoted":
      return `Promoted after ${stint.endYear}`;
    case "fired":
      return `Fired after ${weekLabel(stint.endWeek)}, ${stint.endYear}`;
    case "resigned":
      return `Resigned after ${weekLabel(stint.endWeek)}, ${stint.endYear}`;
    case "retired":
      return `Retired after ${stint.endYear}`;
  }
}

function JobSection({ group, startOpen }: { group: OverviewJob; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const { job, seasons } = group;
  const title = job ? `${job.team.schoolName} · ${coachRoleLabel(job.stint.role)}` : "No team";
  const ended = job ? endedText(job, seasons) : null;

  return (
    <section className="overflow-hidden rounded-lg border" aria-label={`${title}, ${years(seasons)}`}>
      <Toggle open={open} onToggle={() => setOpen(!open)} className="px-4 py-3">
        <span className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold">{title}</span>
          <span className="text-sm text-muted-foreground">{years(seasons)}</span>
          {job && !job.stint.endReason && <Badge>Current</Badge>}
          {ended && <span className="text-xs text-muted-foreground">{ended}</span>}
        </span>
        {job && (
          <span className="text-sm font-medium tabular-nums">
            {job.record.wins}–{job.record.losses}
          </span>
        )}
      </Toggle>
      {open && (
        <div className="divide-y border-t">
          {seasons.map((season) => (
            <SeasonSection key={season.schedule.season.id} season={season} />
          ))}
        </div>
      )}
    </section>
  );
}

/** "No. 11 in the final AP poll", from the first poll with a final rank. */
function finalRank(season: OverviewSeason): string | null {
  const rank = season.ranks.find((r) => r.moment === "final");
  if (!rank) return null;
  const poll = pollLabel(rank.poll);
  return rank.rank === null ? `Unranked in the final ${poll}` : `No. ${rank.rank} in the final ${poll}`;
}

const POSTSEASON_NAMES: Record<string, string> = {
  conference_championship: "Conference Championship",
  bowl: "Bowl game",
  playoff: "College Football Playoff",
};

/** Postseason games with their result, e.g. "Rose Bowl: W 31–24". */
function postseason(season: OverviewSeason): string[] {
  return season.schedule.weeks.flatMap((w) => {
    const g = w.game;
    if (!g || g.phase === "regular_season" || !g.coached) return [];
    const name = g.name ?? POSTSEASON_NAMES[g.phase];
    if (!g.outcome) return [`${name}: not played yet`];
    return [`${name}: ${g.outcome === "win" ? "W" : "L"} ${g.teamScore}–${g.opponentScore}`];
  });
}

function SeasonSection({ season }: { season: OverviewSeason }) {
  const [open, setOpen] = useState(false);
  const { schedule } = season;
  const year = schedule.season.year;
  const conf = conferenceRecord(schedule);
  const played = schedule.weeks.some((w) => w.game?.outcome && w.game.coached);
  // Byes are left out here; the Schedule page shows every week.
  const rows = schedule.weeks.filter((w) => w.game);
  const hasGames = schedule.weeks.some((w) => w.game);
  const details = [finalRank(season), ...postseason(season)].filter((d): d is string => d !== null);

  return (
    <div>
      <Toggle open={open} onToggle={() => setOpen(!open)} className="py-2.5 pr-4 pl-8 text-sm">
        <span className="w-12 font-medium">{year}</span>
        <span className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-1">
          {!schedule.team ? (
            <span className="text-muted-foreground">No team</span>
          ) : played ? (
            <span className="tabular-nums">
              {schedule.wins}–{schedule.losses}
              {conf.wins + conf.losses > 0 && (
                <span className="text-muted-foreground">
                  {" "}
                  ({conf.wins}–{conf.losses} conference)
                </span>
              )}
            </span>
          ) : (
            <span className="text-muted-foreground">{hasGames ? "No games played yet" : "No games yet"}</span>
          )}
          {details.map((d) => (
            <span key={d} className="text-xs text-muted-foreground">
              {d}
            </span>
          ))}
        </span>
      </Toggle>
      {open &&
        (schedule.team ? (
          hasGames ? (
            <ul className="border-t bg-muted/20" aria-label={`${year} games`}>
              {rows.map((week) => (
                <WeekItem key={week.week} week={week} teamName={schedule.team?.schoolName ?? ""} />
              ))}
            </ul>
          ) : (
            <p className="border-t bg-muted/20 py-3 pr-4 pl-16 text-sm text-muted-foreground">
              No games recorded. <Link to="/schedule" className="text-primary underline-offset-4 hover:underline">Add them on the Schedule page.</Link>
            </p>
          )
        ) : (
          <p className="border-t bg-muted/20 py-3 pr-4 pl-16 text-sm text-muted-foreground">
            The coach had no job in {year}.
          </p>
        ))}
    </div>
  );
}

function WeekItem({ week, teamName }: { week: ScheduleWeek; teamName: string }) {
  const [open, setOpen] = useState(false);
  const game = week.game;
  if (!game) return null;
  return (
    <li className={cn(!game.coached && "opacity-60")}>
      <Toggle open={open} onToggle={() => setOpen(!open)} className="py-2 pr-4 pl-12 text-sm">
        <span className="w-52 shrink-0 font-medium">{week.label}</span>
        <span className="flex flex-1 flex-wrap items-center gap-2">
          <span className="w-5 text-muted-foreground">{locationPrefix(game)}</span>
          <span>{opponentName(game)}</span>
        </span>
        <ResultCell game={game} />
      </Toggle>
      {open && <GameDetails game={game} label={week.label} teamName={teamName} />}
    </li>
  );
}

const SITE: Record<ScheduleGame["location"], string> = { home: "Home", away: "Away", neutral: "Neutral site" };
const GAME_TYPE: Record<ScheduleGame["phase"], string> = {
  regular_season: "Regular season",
  conference_championship: "Conference championship",
  bowl: "Bowl game",
  playoff: "College Football Playoff",
};

function GameDetails({ game, label, teamName }: { game: ScheduleGame; label: string; teamName: string }) {
  const opponent = game.opponent.fcs ? "FCS opponent" : game.opponent.schoolName;
  const type = [GAME_TYPE[game.phase], game.name, game.conferenceGame ? "conference game" : null]
    .filter(Boolean)
    .join(" · ");
  const items: [string, string][] = [
    ["Week", label],
    ["Site", SITE[game.location]],
    ["Game", type],
    [
      "Final score",
      game.teamScore === null ? "Not played yet" : `${teamName} ${game.teamScore}, ${opponent} ${game.opponentScore}`,
    ],
    ["Ranks at kickoff", ranks(game, teamName, opponent)],
    ["Played", game.teamScore === null ? "—" : game.simulated ? "Simulated by the CPU" : "Played by you"],
    ["Box score", game.hasStats ? "Recorded" : "Not recorded yet"],
  ];
  return (
    <div className="border-t bg-background/40 py-3 pr-4 pl-19">
      <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-[12rem_1fr]">
        {items.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-muted-foreground">{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {!game.coached && (
        <p className="mt-2 text-xs text-muted-foreground">
          The coach was no longer with {teamName}, so this game is not in the coach's record.
        </p>
      )}
      <Button asChild size="sm" variant="outline" className="mt-3">
        <Link to={`/games/${game.id}`}>Open game</Link>
      </Button>
    </div>
  );
}

function ranks(game: ScheduleGame, teamName: string, opponent: string): string {
  const ranked = [
    game.teamRank ? `${teamName} No. ${game.teamRank}` : null,
    game.opponentRank ? `${opponent} No. ${game.opponentRank}` : null,
  ].filter(Boolean);
  return ranked.length > 0 ? ranked.join(", ") : "Not recorded";
}
