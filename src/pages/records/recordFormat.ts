import type { RecordEntry, RecordFormat } from "@/types/records";

/** A record's value as the book shows it: "412", "38.5", "No. 3", "+14". */
export function recordValue(value: number, format: RecordFormat): string {
  switch (format) {
    case "count":
      return value.toLocaleString("en-US");
    case "decimal":
      return Number.isInteger(value) ? String(value) : value.toFixed(1);
    case "rank":
      return `No. ${value}`;
    case "signed":
      return value > 0 ? `+${value}` : String(value);
  }
}

/** Who holds it: "A. Lopez, QB" for a player, else the school. */
export function holderText(entry: RecordEntry): string {
  const player = entry.player;
  if (!player) return entry.school.schoolName;
  const name = player.firstName ? `${player.firstName.charAt(0)}. ${player.lastName}` : player.lastName;
  return player.position ? `${name}, ${player.position}` : name;
}

/** When: "2026, Week 3 vs #9 Iowa (W 28–14)", "2026", or "2026–2029". */
export function whenText(entry: RecordEntry): string {
  const years = entry.lastYear ? `${entry.year}–${entry.lastYear}` : String(entry.year);
  const game = entry.game;
  if (!game) return years;
  const opponent = game.opponent.fcs ? "FCS opponent" : game.opponent.schoolName;
  const ranked = game.opponentRank ? `#${game.opponentRank} ${opponent}` : opponent;
  const where = game.location === "away" ? "at" : "vs";
  const result =
    game.outcome && game.teamScore !== null && game.opponentScore !== null
      ? ` (${game.outcome === "win" ? "W" : "L"} ${game.teamScore}–${game.opponentScore})`
      : "";
  return `${years}, ${game.weekLabel} ${where} ${ranked}${result}`;
}

/** "1", or "T-1" for a shared rank. */
export function rankText(entry: RecordEntry, entries: RecordEntry[]): string {
  const tied = entries.filter((e) => e.rank === entry.rank).length > 1;
  return tied ? `T-${entry.rank}` : String(entry.rank);
}
