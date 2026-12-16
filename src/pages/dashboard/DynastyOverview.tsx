import { useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router";
import { ChevronRight } from "lucide-react";

import { BANNER_TEXTURE, useBannerColors } from "@/components/TeamBanner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { coachRoleLabel, pollLabel } from "@/lib/format";
import { conferenceRecord, locationPrefix, opponentName, ResultCell } from "@/pages/schedule/gameParts";
import type { CareerJob, DynastyOverview as Overview, OverviewJob, OverviewSeason } from "@/types/career";
import type { ScheduleGame, ScheduleWeek } from "@/types/schedule";

/** The coach's career, by job (newest first, each a banner in its school's colors), then season, then game. */
export function DynastyOverview({ overview }: { overview: Overview }) {
  const jobs = [...overview.jobs].reverse();
  const schools = new Set(overview.jobs.flatMap((j) => (j.job ? [j.job.team.id] : []))).size;
  return (
    <section aria-labelledby="dynasty-overview" className="space-y-4">
      <div className="space-y-1.5">
        <h2 id="dynasty-overview" className="font-brand text-3xl leading-none font-black tracking-tight uppercase italic">
          Dynasty overview
        </h2>
        <p className="text-sm text-muted-foreground">
          Coach {overview.coach.firstName} {overview.coach.lastName} · {recordText(overview.record)} career
          {schools > 0 && ` · ${schools} ${schools === 1 ? "school" : "schools"}`}. Open a job to see its seasons, a
          season to see its games, and a game for its details.
        </p>
      </div>
      {jobs.map((job, i) => (
        <JobSection key={job.job?.stint.id ?? `none-${i}`} group={job} startOpen={i === 0} />
      ))}
    </section>
  );
}

function recordText(record: { wins: number; losses: number }): string {
  return `${record.wins}–${record.losses}`;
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

/** The job's years from its stint, e.g. "2026 – 2031" or "2032 – now". */
function stintYears(job: CareerJob): string {
  const { startYear, endYear, endReason } = job.stint;
  if (!endReason) return `${startYear} – now`;
  return endYear === null || endYear === startYear ? String(startYear) : `${startYear} – ${endYear}`;
}

/** The job's best final rank, e.g. "No. 9 (2025)": the first poll with a final rank in each season. */
export function bestFinish(seasons: OverviewSeason[]): string {
  let best: { rank: number; year: number } | null = null;
  let unranked = false;
  for (const season of seasons) {
    const final = season.ranks.find((r) => r.moment === "final");
    if (!final) continue;
    if (final.rank === null) unranked = true;
    else if (!best || final.rank < best.rank) best = { rank: final.rank, year: season.schedule.season.year };
  }
  if (best) return `No. ${best.rank} (${best.year})`;
  return unranked ? "Unranked" : "—";
}

/** A stat on a job's banner. */
function BannerStat({ label, value, style }: { label: string; value: string; style?: CSSProperties }) {
  return (
    <span className="flex flex-col gap-1 border-white/15 px-4 py-2.5 not-first:border-l sm:px-5" style={style}>
      <span className="text-[11px] font-bold tracking-widest uppercase opacity-80">{label}</span>
      <span className="font-brand text-2xl leading-none font-bold whitespace-nowrap tabular-nums">{value}</span>
    </span>
  );
}

function JobSection({ group, startOpen }: { group: OverviewJob; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const { job, seasons } = group;
  const school = job?.team.schoolName ?? "No team";
  const title = job ? `${school} · ${coachRoleLabel(job.stint.role)}` : "No team";
  const ended = job ? endedText(job, seasons) : null;
  const banner = useBannerColors(job?.team.schoolName ?? null);
  const current = job !== null && !job.stint.endReason;

  return (
    <section className="overflow-hidden rounded-xl border bg-card" aria-label={`${title}, ${years(seasons)}`}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="relative flex w-full flex-wrap items-center justify-between gap-5 overflow-hidden px-6 pt-5 pb-7 text-left text-white transition-[filter] hover:brightness-110 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
        style={{ backgroundColor: banner.background }}
      >
        <span aria-hidden className="pointer-events-none absolute inset-0" style={BANNER_TEXTURE} />
        <span
          aria-hidden
          className="pointer-events-none absolute -top-6 -right-2 font-brand text-[8rem] leading-none font-black whitespace-nowrap text-white/[0.07] uppercase italic"
        >
          {school}
        </span>
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-1.5" style={{ backgroundColor: banner.stripe }} />

        <span className="relative flex min-w-0 flex-col gap-2">
          <span
            className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-bold tracking-[0.18em] uppercase"
            style={{ color: banner.eyebrow }}
          >
            {job ? `${coachRoleLabel(job.stint.role)} · ${stintYears(job)}` : years(seasons)}
            {current && (
              <span
                className="rounded-full px-2 py-0.5 tracking-wider"
                style={{ backgroundColor: banner.stripe, color: banner.stripeText }}
              >
                Current
              </span>
            )}
          </span>
          <span className="flex items-center gap-3">
            <ChevronRight
              aria-hidden
              className={cn("size-5 shrink-0 stroke-[2.5] transition-transform", open && "rotate-90")}
            />
            <span className="min-w-0 font-brand text-3xl leading-none font-black tracking-tight break-words uppercase italic [text-shadow:0_3px_0_rgb(0_0_0/0.25)] sm:text-4xl">
              {school}
            </span>
          </span>
          {ended && <span className="text-sm text-white/85">{ended}</span>}
        </span>

        {job && (
          <span className="relative flex overflow-hidden rounded-lg bg-black/50 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.14)]">
            <BannerStat label="Record" value={recordText(job.record)} />
            <BannerStat label="Seasons" value={String(seasons.length)} />
            <BannerStat
              label="Best finish"
              value={bestFinish(seasons)}
              style={{ backgroundColor: banner.stripe, color: banner.stripeText }}
            />
          </span>
        )}
      </button>
      {open && (
        <div className="divide-y">
          {[...seasons].reverse().map((season) => (
            <SeasonSection key={season.schedule.season.id} season={season} winColor={banner.stripe} />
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

/** One small square per coached game played, won in the school's stripe color and lost in grey. */
function GameMarks({ schedule, winColor }: { schedule: OverviewSeason["schedule"]; winColor: string }) {
  const games = schedule.weeks.flatMap((w) => (w.game?.outcome && w.game.coached ? [w.game.outcome] : []));
  if (games.length === 0) return null;
  return (
    <span aria-hidden className="flex flex-wrap gap-1">
      {games.map((outcome, i) => (
        <span
          key={i}
          className={cn("size-3 rounded-[3px]", outcome === "loss" && "bg-muted-foreground/40")}
          style={outcome === "win" ? { backgroundColor: winColor } : undefined}
        />
      ))}
    </span>
  );
}

function SeasonSection({ season, winColor }: { season: OverviewSeason; winColor: string }) {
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
      <Toggle open={open} onToggle={() => setOpen(!open)} className="py-3 pr-4 pl-6 text-sm">
        <span className="w-12 font-brand text-base font-bold">{year}</span>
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
          <GameMarks schedule={schedule} winColor={winColor} />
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
