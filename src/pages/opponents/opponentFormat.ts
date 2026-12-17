import type { OpponentMeeting, Series, Streak } from "@/types/opponents";
import type { Team } from "@/types/dynasty";

/** "Won 3" or "Lost 1"; "—" before any game is played. */
export function streakText(streak: Streak | null): string {
  if (!streak) return "—";
  return `${streak.outcome === "win" ? "Won" : "Lost"} ${streak.games}`;
}

/** "FCS opponent" for the generic FCS team, otherwise the school name. */
export function teamName(team: Team): string {
  return team.fcs ? "FCS opponent" : team.schoolName;
}

/** "W 31–28", "L 10–24", or "Not played yet". */
export function resultText(meeting: OpponentMeeting): string {
  if (!meeting.outcome) return "Not played yet";
  return `${meeting.outcome === "win" ? "W" : "L"} ${meeting.teamScore}–${meeting.opponentScore}`;
}

/** "2027 · Week 13" or "2027 · Rose Bowl". */
export function whenText(meeting: OpponentMeeting): string {
  return `${meeting.year} · ${meeting.name ?? meeting.weekLabel}`;
}

/** Points per counted game, like "27.5–20.0"; "—" without games. Worked out for display, never stored. */
export function averageScore(series: Series): string {
  const games = series.record.wins + series.record.losses;
  if (games === 0) return "—";
  return `${(series.pointsFor / games).toFixed(1)}–${(series.pointsAgainst / games).toFixed(1)}`;
}

/** "+1.5", "−0.5", "0.0", or "—". */
export function signed(value: number | null, digits = 1): string {
  if (value == null) return "—";
  const text = Math.abs(value).toFixed(digits);
  if (value > 0) return `+${text}`;
  if (value < 0) return `−${text}`;
  return text;
}
