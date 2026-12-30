/**
 * The coaching progression chart on the Career page: each season's winning percentage and final rank,
 * the career winning percentage as it stood after that season, and where the coach changed jobs.
 * Worked out from the career dashboard's seasons; nothing here is stored.
 */
import type { CoachingSeason, Record } from "@/types/career";
import type { CoachRole, Team } from "@/types/dynasty";

export interface ProgressionPoint {
  /** Unique even when the coach had two jobs in one year. */
  key: string;
  year: number;
  /** "2027", or "2027 Oregon" when the coach had two jobs that year. */
  label: string;
  team: Team;
  role: CoachRole;
  record: Record;
  /** 0 to 100; null with no finished game. */
  winPct: number | null;
  /** The career record after this season. */
  career: Record;
  careerWinPct: number | null;
  /** The final rank; null when none was recorded or the team finished unranked (see `unranked`). */
  finalRank: number | null;
  unranked: boolean;
  conferenceTitle: boolean;
  nationalTitle: boolean;
  /** The first season of a new job (a new school or a new role), the first season included. */
  newJob: boolean;
}

function pct(record: Record): number | null {
  const games = record.wins + record.losses;
  return games === 0 ? null : (record.wins / games) * 100;
}

/** One point per coached season, oldest first. */
export function progression(seasons: CoachingSeason[]): ProgressionPoint[] {
  const years = new Map<number, number>();
  for (const s of seasons) years.set(s.year, (years.get(s.year) ?? 0) + 1);
  let wins = 0;
  let losses = 0;
  return seasons.map((s, i) => {
    wins += s.record.wins;
    losses += s.record.losses;
    const before = seasons[i - 1];
    const career = { wins, losses };
    return {
      key: `${s.seasonId}-${s.team.id}-${s.role}`,
      year: s.year,
      label: (years.get(s.year) ?? 0) > 1 ? `${s.year} ${s.team.schoolName}` : String(s.year),
      team: s.team,
      role: s.role,
      record: s.record,
      winPct: pct(s.record),
      career,
      careerWinPct: pct(career),
      finalRank: s.finalRank?.rank ?? null,
      unranked: s.finalRank !== null && s.finalRank.rank === null,
      conferenceTitle: s.conferenceTitle,
      nationalTitle: s.nationalTitle,
      newJob: !before || before.team.id !== s.team.id || before.role !== s.role,
    };
  });
}

/** "No. 4", "Unranked", or "—" when no final rank was recorded. */
export function finalRankText(point: Pick<ProgressionPoint, "finalRank" | "unranked">): string {
  if (point.finalRank !== null) return `No. ${point.finalRank}`;
  return point.unranked ? "Unranked" : "—";
}

/** "64%", or "—". */
export function pctText(value: number | null): string {
  return value === null ? "—" : `${Math.round(value)}%`;
}

/** What the coach's winning has done from the first season to the last: "Up 18 points since 2026". */
export function trendText(points: ProgressionPoint[]): string | null {
  const played = points.filter((p) => p.winPct !== null);
  if (played.length < 2) return null;
  const first = played[0];
  const last = played[played.length - 1];
  const change = Math.round(last.winPct! - first.winPct!);
  if (change === 0) return `Level with ${first.year}`;
  return `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} ${Math.abs(change) === 1 ? "point" : "points"} since ${first.year}`;
}
