import { Badge } from "@/components/ui/badge";
import type { Schedule, ScheduleGame } from "@/types/schedule";

/** Display pieces for a game, shared by the Schedule page and the dynasty overview. */

/** "BYU", "#8 Michigan", or "FCS opponent". */
export function opponentName(game: ScheduleGame): string {
  const name = game.opponent.fcs ? "FCS opponent" : game.opponent.schoolName;
  return game.opponentRank ? `#${game.opponentRank} ${name}` : name;
}

export function locationPrefix(game: ScheduleGame): string {
  if (game.location === "away") return "@";
  return "vs";
}

export function ResultCell({ game }: { game: ScheduleGame }) {
  if (!game.outcome) {
    return (
      <span className="flex items-center gap-2 text-muted-foreground">
        Not played yet
        {!game.coached && <Badge variant="outline">Not coaching</Badge>}
      </span>
    );
  }
  const win = game.outcome === "win";
  return (
    <span className="flex items-center gap-2">
      <span className={win ? "font-semibold text-success" : "font-semibold text-destructive"}>{win ? "W" : "L"}</span>
      <span className="tabular-nums">
        {game.teamScore}–{game.opponentScore}
      </span>
      {game.simulated && <Badge variant="secondary">Simulated</Badge>}
      {!game.coached && <Badge variant="outline">Not coaching</Badge>}
    </span>
  );
}

/** Conference wins and losses in the games the coach coached. */
export function conferenceRecord(schedule: Schedule): { wins: number; losses: number } {
  const games = schedule.weeks.flatMap((w) => (w.game?.coached && w.game.conferenceGame ? [w.game] : []));
  return {
    wins: games.filter((g) => g.outcome === "win").length,
    losses: games.filter((g) => g.outcome === "loss").length,
  };
}
