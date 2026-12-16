import type { GameEfficiency } from "@/types/teamEfficiency";

/** "W3", "CCG", "Bowl 1": a short heading for a game's week. */
export function shortWeek(weekLabel: string): string {
  const regular = /^Week (\d+)$/.exec(weekLabel);
  if (regular) return `W${regular[1]}`;
  const bowl = /^Bowl Week (\d+)$/.exec(weekLabel);
  if (bowl) return `Bowl ${bowl[1]}`;
  if (weekLabel === "Conference Championship") return "CCG";
  return weekLabel;
}

/** The opponent's abbreviation, or its school name. */
export function opponentShort(game: GameEfficiency): string {
  return game.opponent.abbreviation ?? game.opponent.schoolName;
}

export type Outcome = "win" | "loss" | null;

export function outcome(game: GameEfficiency): Outcome {
  if (game.teamScore === null || game.opponentScore === null || game.teamScore === game.opponentScore) return null;
  return game.teamScore > game.opponentScore ? "win" : "loss";
}

/** "W 28–14", "L 17–24", or "—" before the game is played. */
export function resultText(game: GameEfficiency): string {
  if (game.teamScore === null || game.opponentScore === null) return "—";
  const result = outcome(game);
  const letter = result === "win" ? "W" : result === "loss" ? "L" : "T";
  return `${letter} ${game.teamScore}–${game.opponentScore}`;
}

/** "6.4", or "—" when not recorded. */
export function yardsPerPlayText(value: number | null): string {
  return value === null ? "—" : value.toFixed(1);
}

export type Quadrant = "dominant" | "defensiveBattle" | "shootout" | "struggle";

/** The quadrant names, as the chart and the table show them. */
export const QUADRANT_LABELS: Record<Quadrant, string> = {
  dominant: "Dominant",
  defensiveBattle: "Defensive battle",
  shootout: "Shootout",
  struggle: "Struggle",
};

/**
 * Where a game sits against a typical FBS team: gaining at least the typical yards per play is a good
 * offensive day, and allowing no more than it is a good defensive day. Null without both values.
 */
export function quadrant(game: GameEfficiency, typical: number): Quadrant | null {
  if (game.yardsPerPlay === null || game.yardsPerPlayAllowed === null) return null;
  const offense = game.yardsPerPlay >= typical;
  const defense = game.yardsPerPlayAllowed <= typical;
  if (offense) return defense ? "dominant" : "shootout";
  return defense ? "defensiveBattle" : "struggle";
}
