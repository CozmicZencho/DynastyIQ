/**
 * The coach's own seasons ranked best to worst (the Career page's "Your seasons ranked"), and the trophy case. Ranking
 * the whole country needs other teams' results, which wait for v2.0. Pure, so it is tested alone.
 */
import type { CoachingSeason, PostseasonGame } from "@/types/career";
import type { SeasonTrend } from "@/types/teamTrends";

/** Most points each part of the score can give; they add up to 100. */
export const SCORE_PARTS = {
  winning: 40,
  finalRank: 20,
  margin: 20,
  conferenceTitle: 8,
  nationalTitle: 12,
} as const;

/** Scoring margin per game that scores nothing, and the one that scores in full. */
const MARGIN_FLOOR = -14;
const MARGIN_TOP = 28;

export interface RankedSeason {
  /** 1 is the best; seasons with the same score share a rank. */
  rank: number;
  season: CoachingSeason;
  /** 0 to 100. */
  score: number;
  parts: { winning: number; finalRank: number; margin: number; titles: number };
  /** Points scored minus allowed per game; null when not recorded. */
  marginPerGame: number | null;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Scores each season the coach finished a game in, 0 to 100: winning percentage (40), the final rank (20 for No. 1,
 * down to 0.8 for No. 25, nothing unranked or not recorded), scoring margin per game (0 at −14 or worse, 20 at +28
 * or better), and titles (8 for the conference, 12 for the national). Best first; ties share a rank and go by year.
 */
export function rankSeasons(seasons: CoachingSeason[], trends: SeasonTrend[]): RankedSeason[] {
  const byId = new Map(trends.map((t) => [t.seasonId, t]));
  const scored = seasons
    .filter((s) => s.record.wins + s.record.losses > 0)
    .map((season) => {
      const games = season.record.wins + season.record.losses;
      const winning = (SCORE_PARTS.winning * season.record.wins) / games;
      const rank = season.finalRank?.rank ?? null;
      const finalRank = rank === null ? 0 : (SCORE_PARTS.finalRank * (26 - Math.min(rank, 25))) / 25;
      const trend = byId.get(season.seasonId);
      const pointsFor = trend?.points.value ?? null;
      const pointsAgainst = trend?.pointsAllowed.value ?? null;
      const marginPerGame = pointsFor === null || pointsAgainst === null ? null : pointsFor - pointsAgainst;
      const share = marginPerGame === null ? 0 : (marginPerGame - MARGIN_FLOOR) / (MARGIN_TOP - MARGIN_FLOOR);
      const margin = SCORE_PARTS.margin * Math.min(1, Math.max(0, share));
      const titles =
        (season.conferenceTitle ? SCORE_PARTS.conferenceTitle : 0) +
        (season.nationalTitle ? SCORE_PARTS.nationalTitle : 0);
      const parts = { winning: round1(winning), finalRank: round1(finalRank), margin: round1(margin), titles };
      return { season, parts, marginPerGame, score: round1(winning + finalRank + margin + titles) };
    })
    .sort((a, b) => b.score - a.score || a.season.year - b.season.year);
  return scored.map((s, i) => ({
    ...s,
    rank: i > 0 && scored[i - 1].score === s.score ? scored.findIndex((x) => x.score === s.score) + 1 : i + 1,
  }));
}

export type TrophyKind = "national" | "conference" | "bowl";

export interface Trophy {
  kind: TrophyKind;
  year: number;
  schoolName: string;
  /** "National championship", "Big Ten championship", or the bowl's name. */
  title: string;
  /** "Beat Ohio State 31–24", when the game is known. */
  detail: string | null;
  gameId: number | null;
}

const ORDER: Record<TrophyKind, number> = { national: 0, conference: 1, bowl: 2 };

function beat(game: PostseasonGame): string | null {
  if (game.teamScore === null || game.opponentScore === null) return null;
  const opponent = game.opponent.fcs ? "the FCS opponent" : game.opponent.schoolName;
  return `Beat ${opponent} ${game.teamScore}–${game.opponentScore}`;
}

/**
 * The trophy case: every national and conference title, and every bowl won, newest first. A conference title names
 * the team's conference and links its championship game when one was won that season; a national title links the
 * last playoff game won that season.
 */
export function trophies(seasons: CoachingSeason[], postseason: PostseasonGame[]): Trophy[] {
  const won = postseason.filter((g) => g.outcome === "win");
  const found: Trophy[] = [];
  for (const s of seasons) {
    const games = won.filter((g) => g.year === s.year && g.team.id === s.team.id);
    if (s.nationalTitle) {
      const final = games.filter((g) => g.phase === "playoff").slice(-1)[0] ?? null;
      found.push({
        kind: "national",
        year: s.year,
        schoolName: s.team.schoolName,
        title: "National championship",
        detail: final && beat(final),
        gameId: final?.gameId ?? null,
      });
    }
    if (s.conferenceTitle) {
      const game = games.find((g) => g.phase === "conference_championship") ?? null;
      const conference = s.team.conference;
      found.push({
        kind: "conference",
        year: s.year,
        schoolName: s.team.schoolName,
        title: conference ? `${conference} championship` : "Conference championship",
        detail: game && beat(game),
        gameId: game?.gameId ?? null,
      });
    }
  }
  for (const g of won.filter((g) => g.phase === "bowl")) {
    found.push({
      kind: "bowl",
      year: g.year,
      schoolName: g.team.schoolName,
      title: g.name ?? "Bowl game",
      detail: beat(g),
      gameId: g.gameId,
    });
  }
  return found.sort((a, b) => b.year - a.year || ORDER[a.kind] - ORDER[b.kind]);
}
