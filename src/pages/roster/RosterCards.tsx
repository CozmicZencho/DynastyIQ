import { useEffect, useMemo, useState } from "react";

import { useBannerColors } from "@/components/TeamBanner";
import { Label, NativeSelect } from "@/components/ui/input";
import { CARD_SORTS, cardOrder, type CardSort, heroStatLine, overallChange, playerAwards } from "@/lib/heroCards";
import { POSITIONS } from "@/lib/positions";
import { awardsByPlayer } from "@/lib/playerAwards";
import { getAllAmericans, getPlayerAwards } from "@/services/awards";
import { getRoster } from "@/services/roster";
import { getSeasonTotals } from "@/services/seasonStats";
import { useUiStore } from "@/stores/uiStore";
import type { SeasonAllAmericans, SeasonPlayerAwards } from "@/types/awards";
import type { SeasonRoster } from "@/types/roster";
import type { Season } from "@/types/schedule";
import type { SeasonTotals } from "@/types/seasonStats";

import { PlayerHeroCard } from "./PlayerHeroCard";

/** What the cards add to the roster: stat lines, individual awards, All-American lists, and last season's overalls. */
interface Extras {
  seasonId: number;
  totals: SeasonTotals | null;
  trophies: SeasonPlayerAwards | null;
  awards: SeasonAllAmericans | null;
  lastSeason: SeasonRoster | null;
}

/**
 * The roster as player hero cards in the school's colors, best overall first unless the user picks another order (kept
 * between launches). Stat lines, awards, and the change in
 * overall load alongside; a card shows what it has if one of them fails.
 */
export function RosterCards({
  roster,
  seasons,
  pickedPlayerId = null,
}: {
  roster: SeasonRoster;
  seasons: Season[] | null;
  /** The player a chart click linked to: their card is ringed and scrolled to. */
  pickedPlayerId?: number | null;
}) {
  const colors = useBannerColors(roster.team?.schoolName ?? null);
  const [extras, setExtras] = useState<Extras | null>(null);
  const [position, setPosition] = useState("");
  const sort = useUiStore((state) => state.rosterCardSort);
  const setSort = useUiStore((state) => state.setRosterCardSort);
  const seasonId = roster.season.id;
  const index = seasons?.findIndex((s) => s.id === seasonId) ?? -1;
  const previous = index > 0 && seasons ? seasons[index - 1] : null;

  useEffect(() => {
    let current = true;
    const soft = <T,>(promise: Promise<T>) => promise.catch(() => null);
    void Promise.all([
      soft(getSeasonTotals(seasonId)),
      soft(getPlayerAwards(seasonId)),
      soft(getAllAmericans(seasonId)),
      previous ? soft(getRoster(previous.id)) : Promise.resolve(null),
    ]).then(([totals, trophies, awards, lastSeason]) => {
      if (current) setExtras({ seasonId, totals, trophies, awards, lastSeason });
    });
    return () => {
      current = false;
    };
  }, [seasonId, previous]);

  const shown = extras?.seasonId === seasonId ? extras : null;
  const awards = useMemo(() => playerAwards(roster.players, shown?.awards ?? null), [roster.players, shown]);
  const trophies = useMemo(() => awardsByPlayer(shown?.trophies?.awards), [shown]);
  const lastOverall = useMemo(
    () => new Map((shown?.lastSeason?.players ?? []).map((p) => [p.playerId, p.overall])),
    [shown],
  );

  const present = POSITIONS.filter((p) => roster.players.some((entry) => entry.position === p));
  const players = roster.players.filter((p) => !position || p.position === position).sort(cardOrder(sort));

  if (roster.players.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No players yet. Add them as they show up in your games, or import screenshots of the game's roster screen.
      </p>
    );
  }

  return (
    <section aria-label="Player cards" className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {present.length > 1 && (
          <div className="flex items-center gap-3">
            <Label htmlFor="card-position">Position</Label>
            <NativeSelect
              id="card-position"
              className="w-40"
              value={position}
              onChange={(event) => setPosition(event.target.value)}
            >
              <option value="">All positions</option>
              {present.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
        <div className="flex items-center gap-3">
          <Label htmlFor="card-sort">Sort by</Label>
          <NativeSelect
            id="card-sort"
            className="w-40"
            value={sort}
            onChange={(event) => setSort(event.target.value as CardSort)}
          >
            {CARD_SORTS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </NativeSelect>
        </div>
      </div>
      {/* Cards wait for their stats, so the count-up starts once, with every number in place. */}
      {shown && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] gap-5">
          {players.map((entry) => (
            <PlayerHeroCard
              key={entry.id}
              entry={entry}
              picked={entry.playerId === pickedPlayerId}
              colors={colors}
              statLine={shown.totals ? heroStatLine(entry, shown.totals.players, shown.totals.gameTotals) : null}
              trophies={trophies.get(entry.playerId) ?? []}
              awards={awards.get(entry.playerId) ?? []}
              change={
                previous ? overallChange(entry.overall, lastOverall.get(entry.playerId), previous.year) : null
              }
            />
          ))}
        </div>
      )}
    </section>
  );
}
