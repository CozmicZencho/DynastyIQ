/**
 * Where a click on a chart goes. Seasons are named by year in links (`?season=2027`), so a link reads well and
 * survives a season being deleted and played again; `useSeasons` and the Timeline page pick the season from it.
 */

/** A game's page. */
export function gamePath(gameId: number): string {
  return `/games/${gameId}`;
}

/** A player's card on the Roster page for a season, picked out and scrolled to. */
export function playerPath(year: number, playerId: number): string {
  return `/roster?season=${year}&player=${playerId}`;
}

/** The Timeline page with a season picked. */
export function timelinePath(year: number): string {
  return `/timeline?season=${year}`;
}

/** The year in a `?season=` link, or null when there is none or it isn't a year. */
export function seasonFromSearch(params: URLSearchParams): number | null {
  const value = params.get("season");
  return value !== null && /^\d{4}$/.test(value) ? Number(value) : null;
}

/** The player id in a `?player=` link, or null. */
export function playerFromSearch(params: URLSearchParams): number | null {
  const value = params.get("player");
  return value !== null && /^\d+$/.test(value) ? Number(value) : null;
}

/** Hover text under a chart's tooltip that says what a click does. */
export const CLICK_HINT = {
  game: "Click to open the game",
  player: "Click to open the player's card",
  season: "Click to show this season",
  timeline: "Click to open the season on the Timeline",
} as const;
