import type { PlayerAward } from "@/types/awards";

export interface AwardInfo {
  key: string;
  name: string;
  /** Who it goes to ("Best quarterback"). */
  honors: string;
}

/**
 * The individual awards, Heisman first, then player of the year awards, then by position. Mirrors `AWARDS` in
 * `src-tauri/src/models/player_awards.rs` (keep in step; keys are stored).
 */
export const AWARDS: readonly AwardInfo[] = [
  { key: "heisman", name: "Heisman Trophy", honors: "Most outstanding player" },
  { key: "maxwell", name: "Maxwell Award", honors: "Player of the year" },
  { key: "walter_camp", name: "Walter Camp Award", honors: "Player of the year" },
  { key: "hornung", name: "Paul Hornung Award", honors: "Most versatile player" },
  { key: "davey_obrien", name: "Davey O'Brien Award", honors: "Best quarterback" },
  { key: "unitas", name: "Johnny Unitas Golden Arm Award", honors: "Best senior quarterback" },
  { key: "doak_walker", name: "Doak Walker Award", honors: "Best running back" },
  { key: "biletnikoff", name: "Biletnikoff Award", honors: "Best receiver" },
  { key: "mackey", name: "John Mackey Award", honors: "Best tight end" },
  { key: "outland", name: "Outland Trophy", honors: "Best interior lineman" },
  { key: "rimington", name: "Rimington Trophy", honors: "Best center" },
  { key: "bednarik", name: "Chuck Bednarik Award", honors: "Defensive player of the year" },
  { key: "nagurski", name: "Bronko Nagurski Trophy", honors: "Best defensive player" },
  { key: "lombardi", name: "Lombardi Award", honors: "Best lineman or linebacker" },
  { key: "hendricks", name: "Ted Hendricks Award", honors: "Best defensive end" },
  { key: "butkus", name: "Dick Butkus Award", honors: "Best linebacker" },
  { key: "thorpe", name: "Jim Thorpe Award", honors: "Best defensive back" },
  { key: "groza", name: "Lou Groza Award", honors: "Best kicker" },
  { key: "ray_guy", name: "Ray Guy Award", honors: "Best punter" },
  { key: "return", name: "Jet Award", honors: "Best return specialist" },
];

/** "Heisman Trophy"; an award the app no longer lists shows its stored key. */
export function awardName(key: string): string {
  return AWARDS.find((a) => a.key === key)?.name ?? key;
}

/** "Alex Lopez", or the last name alone. */
export function winnerName(award: Pick<PlayerAward, "firstName" | "lastName">): string {
  return award.firstName ? `${award.firstName} ${award.lastName}` : award.lastName;
}

/** The awards each player won, by player id, Heisman first: "Heisman Trophy". */
export function awardsByPlayer(awards: readonly PlayerAward[] | null | undefined): Map<number, string[]> {
  const found = new Map<number, string[]>();
  for (const award of awards ?? []) {
    found.set(award.playerId, [...(found.get(award.playerId) ?? []), awardName(award.award)]);
  }
  return found;
}
