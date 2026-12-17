import { Link } from "react-router";

import { useBannerColors } from "@/components/TeamBanner";
import { cn } from "@/lib/utils";
import type { Schedule, ScheduleGame, ScheduleWeek } from "@/types/schedule";

/** "WK 3", "CCG", "BOWL", "CFP": a week's short name on a strip tile. */
export function shortWeek(week: ScheduleWeek, game: ScheduleGame): string {
  switch (game.phase) {
    case "conference_championship":
      return "CCG";
    case "bowl":
      return "Bowl";
    case "playoff":
      return "CFP";
    case "regular_season": {
      const number = /^Week (\d+)$/.exec(week.label)?.[1];
      return number ? `Wk ${number}` : week.label;
    }
  }
}

/** "BYU", or the school's abbreviation when it has one; "FCS" for the FCS opponent. */
function shortOpponent(game: ScheduleGame): string {
  if (game.opponent.fcs) return "FCS";
  return game.opponent.abbreviation ?? game.opponent.schoolName;
}

/** What a tile says to a screen reader and in its tooltip, e.g. "Week 3: W 28–14 vs #9 Iowa". */
export function storyLabel(week: ScheduleWeek, game: ScheduleGame): string {
  const opponent = (game.opponentRank ? `#${game.opponentRank} ` : "") + (game.opponent.fcs ? "FCS opponent" : game.opponent.schoolName);
  const where = game.location === "away" ? "at" : "vs";
  const name = game.name ? ` (${game.name})` : "";
  if (!game.outcome) return `${week.label}${name}: ${where} ${opponent}, not played yet`;
  const result = `${game.outcome === "win" ? "W" : "L"} ${game.teamScore}–${game.opponentScore}`;
  const coached = game.coached ? "" : ", not in the coach's record";
  return `${week.label}${name}: ${result} ${where} ${opponent}${coached}`;
}

/** "Won 3 straight" or "Lost 1 straight", from the last coached games played; null before the first. */
export function streakText(schedule: Schedule): string | null {
  const played = schedule.weeks.flatMap((w) => (w.game?.coached && w.game.outcome ? [w.game.outcome] : []));
  const last = played[played.length - 1];
  if (!last) return null;
  let count = 0;
  for (let i = played.length - 1; i >= 0 && played[i] === last; i--) count++;
  return `${last === "win" ? "Won" : "Lost"} ${count} straight`;
}

/**
 * A season told game by game: one tile per game in week order (byes left out), wins in the school's colors and
 * losses muted, games still to play outlined. Each tile opens its game.
 */
export function SeasonStoryStrip({ schedule, className }: { schedule: Schedule; className?: string }) {
  const colors = useBannerColors(schedule.team?.schoolName ?? null);
  const weeks = schedule.weeks.filter((w): w is ScheduleWeek & { game: ScheduleGame } => w.game !== null);
  if (weeks.length === 0) return null;
  const nextId = weeks.find((w) => !w.game.outcome && w.game.coached)?.game.id;
  return (
    <ol
      aria-label={`${schedule.season.year} season, game by game`}
      className={cn("flex flex-wrap gap-1.5", className)}
    >
      {weeks.map((week) => {
        const { game } = week;
        const win = game.outcome === "win";
        const label = storyLabel(week, game);
        return (
          <li key={week.week} className="shrink-0">
            <Link
              to={`/games/${game.id}`}
              aria-label={label}
              title={label}
              className={cn(
                "relative flex flex-col items-center overflow-hidden rounded-md text-center transition-transform outline-none hover:-translate-y-0.5 focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-reduce:hover:translate-y-0",
                "w-[4.5rem] px-1.5 pt-1.5 pb-2.5",
                !game.outcome && "border border-dashed border-muted-foreground/50 text-muted-foreground",
                game.outcome === "loss" && "bg-muted text-muted-foreground",
                !game.coached && "opacity-50",
              )}
              style={win ? { backgroundColor: colors.background, color: "#fff" } : undefined}
            >
              <span aria-hidden className="text-[10px] leading-tight font-bold tracking-wider uppercase opacity-80">
                {shortWeek(week, game)}
              </span>
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 font-brand text-2xl leading-none font-black italic",
                  game.outcome === "loss" && "text-foreground/80",
                )}
              >
                {game.outcome ? (win ? "W" : "L") : "–"}
              </span>
              <span aria-hidden className="mt-0.5 text-xs tabular-nums">
                {game.outcome ? `${game.teamScore}–${game.opponentScore}` : game.id === nextId ? "Next" : "\u00a0"}
              </span>
              <span aria-hidden className="mt-0.5 max-w-full truncate text-[10px] leading-tight font-semibold">
                {game.location === "away" ? "@" : ""}
                {game.opponentRank ? `#${game.opponentRank} ` : ""}
                {shortOpponent(game)}
              </span>
              {win && (
                <span aria-hidden className="absolute inset-x-0 bottom-0 h-1" style={{ backgroundColor: colors.stripe }} />
              )}
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
