/**
 * Player dependency (the Analytics page's Players tab): how much of the team's offense each player produced. Yards
 * are yards from scrimmage (rushing plus receiving); touchdowns are the ones a player scored running or catching.
 * Passing isn't added on top: every completion's yards and touchdowns are already a receiver's, so counting both
 * would count them twice. Pure, so it is tested alone.
 */
import type { RosterEntry } from "@/types/roster";
import type { SeasonPlayerLine, SeasonTotals } from "@/types/seasonStats";

export type ShareMeasure = "yards" | "tds";

/** Where a category's lines came from: the saved season totals, the recorded games added up, or nowhere. */
export type ShareSource = "season" | "games" | null;

export interface PlayerShare {
  playerId: number;
  name: string;
  position: string | null;
  rushYards: number;
  recYards: number;
  rushTds: number;
  recTds: number;
  yards: number;
  tds: number;
  /** Shares of the team's yards and touchdowns, 0 to 1; null when the team has none. */
  yardShare: number | null;
  tdShare: number | null;
}

export interface Dependency {
  /** Most yards first, then most touchdowns, then by name. */
  players: PlayerShare[];
  teamYards: number;
  teamTds: number;
  sources: { rushing: ShareSource; receiving: ShareSource };
}

/** "Alex Lopez", or the last name alone. */
function nameOf(entry: Pick<RosterEntry, "firstName" | "lastName"> | undefined): string {
  if (!entry) return "Unknown player";
  return entry.firstName ? `${entry.firstName} ${entry.lastName}` : entry.lastName;
}

/** A category's lines: the saved season totals when there are any, the recorded game lines added up otherwise. */
function linesFor(totals: SeasonTotals, category: "rushing" | "receiving"): [SeasonPlayerLine[], ShareSource] {
  const saved = totals.players[category];
  if (saved.length > 0) return [saved, "season"];
  const games = totals.gameTotals[category];
  return games.length > 0 ? [games, "games"] : [[], null];
}

/**
 * Each player's yards and touchdowns, and their share of the team's. The team's total is what its players add up to,
 * so the shares add up to 100%; the team's own totals can differ a little (sacks count as team rushing yards).
 * Players with no yards and no touchdowns are left out.
 */
export function playerDependency(totals: SeasonTotals): Dependency {
  const roster = new Map(totals.roster.map((r) => [r.playerId, r]));
  const [rushing, rushSource] = linesFor(totals, "rushing");
  const [receiving, recSource] = linesFor(totals, "receiving");
  const found = new Map<number, PlayerShare>();
  const get = (playerId: number): PlayerShare => {
    let share = found.get(playerId);
    if (!share) {
      const entry = roster.get(playerId);
      share = {
        playerId,
        name: nameOf(entry),
        position: entry?.position ?? null,
        rushYards: 0,
        recYards: 0,
        rushTds: 0,
        recTds: 0,
        yards: 0,
        tds: 0,
        yardShare: null,
        tdShare: null,
      };
      found.set(playerId, share);
    }
    return share;
  };
  for (const line of rushing) {
    const share = get(line.playerId);
    share.rushYards += line.values.yards ?? 0;
    share.rushTds += line.values.tds ?? 0;
  }
  for (const line of receiving) {
    const share = get(line.playerId);
    share.recYards += line.values.yards ?? 0;
    share.recTds += line.values.tds ?? 0;
  }
  const players = [...found.values()]
    .map((p) => ({ ...p, yards: p.rushYards + p.recYards, tds: p.rushTds + p.recTds }))
    .filter((p) => p.yards !== 0 || p.tds !== 0);
  // A negative season (a quarterback's sacks) takes nothing away from the others' shares.
  const teamYards = players.reduce((sum, p) => sum + Math.max(p.yards, 0), 0);
  const teamTds = players.reduce((sum, p) => sum + p.tds, 0);
  for (const p of players) {
    p.yardShare = teamYards > 0 ? Math.max(p.yards, 0) / teamYards : null;
    p.tdShare = teamTds > 0 ? p.tds / teamTds : null;
  }
  players.sort((a, b) => b.yards - a.yards || b.tds - a.tds || a.name.localeCompare(b.name));
  return { players, teamYards, teamTds, sources: { rushing: rushSource, receiving: recSource } };
}

/** A player's share of a measure. */
export function shareOf(player: PlayerShare, measure: ShareMeasure): number | null {
  return measure === "yards" ? player.yardShare : player.tdShare;
}

/** A player's count of a measure. */
export function countOf(player: PlayerShare, measure: ShareMeasure): number {
  return measure === "yards" ? player.yards : player.tds;
}

export interface Concentration {
  /** The player with the biggest share, and that share. */
  top: { name: string; share: number } | null;
  /** The three biggest shares together. */
  topThree: number | null;
  /** How many players it took to reach three quarters of the measure. */
  toThreeQuarters: number | null;
}

/** How much the offense leaned on its top players for a measure. */
export function concentration(players: PlayerShare[], measure: ShareMeasure): Concentration {
  const ranked = players
    .map((p) => ({ name: p.name, share: shareOf(p, measure) ?? 0 }))
    .filter((p) => p.share > 0)
    .sort((a, b) => b.share - a.share);
  if (ranked.length === 0) return { top: null, topThree: null, toThreeQuarters: null };
  let sum = 0;
  let toThreeQuarters: number | null = null;
  ranked.forEach((p, i) => {
    sum += p.share;
    // A hair under 0.75 counts, so 3/4 exactly isn't lost to rounding.
    if (toThreeQuarters === null && sum >= 0.75 - 1e-9) toThreeQuarters = i + 1;
  });
  const topThree = ranked.slice(0, 3).reduce((s, p) => s + p.share, 0);
  return { top: ranked[0], topThree, toThreeQuarters };
}

/** Treemap tiles smaller than this share are put together as "Everyone else". */
export const SMALL_SHARE = 0.03;

export interface ShareTile {
  /** Null for the tile of everyone else. */
  playerId: number | null;
  name: string;
  /** "HB", or "4 players" for the tile of everyone else. */
  detail: string;
  value: number;
  share: number;
}

/** The treemap's tiles for a measure: one per player with a share, the smallest put together. */
export function shareTiles(players: PlayerShare[], measure: ShareMeasure): ShareTile[] {
  const tiles: ShareTile[] = [];
  const rest = { value: 0, share: 0, count: 0 };
  for (const p of players) {
    const share = shareOf(p, measure) ?? 0;
    if (share <= 0) continue;
    const value = Math.max(countOf(p, measure), 0);
    if (share < SMALL_SHARE) {
      rest.value += value;
      rest.share += share;
      rest.count += 1;
    } else {
      tiles.push({ playerId: p.playerId, name: p.name, detail: p.position ?? "", value, share });
    }
  }
  tiles.sort((a, b) => b.share - a.share);
  if (rest.count === 1) {
    const only = players.find((p) => (shareOf(p, measure) ?? 0) > 0 && (shareOf(p, measure) ?? 0) < SMALL_SHARE);
    if (only) {
      tiles.push({
        playerId: only.playerId,
        name: only.name,
        detail: only.position ?? "",
        value: rest.value,
        share: rest.share,
      });
    }
  } else if (rest.count > 1) {
    tiles.push({ playerId: null, name: "Everyone else", detail: `${rest.count} players`, value: rest.value, share: rest.share });
  }
  return tiles;
}

/** "38%", "4.5%" under 10%, "<1%" for a share that rounds to nothing; "–" when unknown. */
export function shareText(share: number | null | undefined): string {
  if (share == null) return "–";
  const percent = share * 100;
  if (percent > 0 && percent < 0.5) return "<1%";
  return percent < 10 && percent > 0 ? `${percent.toFixed(1).replace(/\.0$/, "")}%` : `${Math.round(percent)}%`;
}

/** One player's shares season by season, for the table of shares over the dynasty. */
export interface ShareHistory {
  playerId: number;
  name: string;
  /** By season id; a season the player has no line in is missing. */
  shares: Map<number, number>;
  /** Their whole count over the seasons, to order the rows. */
  total: number;
}

/** The players with the most of a measure over every season, with their share in each (most first). */
export function shareHistory(
  seasons: { seasonId: number; dependency: Dependency }[],
  measure: ShareMeasure,
  limit = 8,
): ShareHistory[] {
  const found = new Map<number, ShareHistory>();
  for (const { seasonId, dependency } of seasons) {
    for (const p of dependency.players) {
      const share = shareOf(p, measure);
      if (share === null || share <= 0) continue;
      const row = found.get(p.playerId) ?? { playerId: p.playerId, name: p.name, shares: new Map(), total: 0 };
      row.shares.set(seasonId, share);
      row.total += Math.max(countOf(p, measure), 0);
      found.set(p.playerId, row);
    }
  }
  return [...found.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)).slice(0, limit);
}
