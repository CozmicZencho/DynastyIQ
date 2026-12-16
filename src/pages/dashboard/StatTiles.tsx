import { useCountUp } from "@/hooks/useCountUp";
import type { DynastyOverview } from "@/types/career";

import { statTiles, type StatTile } from "./statTileValues";

/**
 * The Dashboard's career stat tiles. Their numbers count up (a rank counts down) when the page opens, unless the
 * system asks for less motion. Screen readers hear only the final value.
 */
export function StatTiles({ overview }: { overview: DynastyOverview }) {
  const progress = useCountUp();
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {statTiles(overview).map((tile) => (
        <Tile key={tile.label} tile={tile} progress={progress} />
      ))}
    </div>
  );
}

function Tile({ tile, progress }: { tile: StatTile; progress: number }) {
  const shown = tile.target === null ? tile.text : tile.format(tile.from + (tile.target - tile.from) * progress);
  return (
    <div
      role="group"
      aria-label={tile.label}
      className="relative flex flex-col gap-1.5 overflow-hidden rounded-xl border bg-card px-5 pt-4 pb-5 text-card-foreground shadow-sm"
    >
      <span className="text-xs font-bold tracking-widest text-muted-foreground uppercase">{tile.label}</span>
      <span className="font-brand text-4xl leading-none font-bold tabular-nums">
        <span aria-hidden>{shown}</span>
        <span className="sr-only">{tile.text}</span>
      </span>
      <span className="text-sm text-muted-foreground">{tile.note}</span>
      <div
        aria-hidden
        className="absolute bottom-0 left-0 h-1 bg-primary"
        style={{ width: `${Math.max(0, Math.min(1, tile.bar)) * progress * 100}%` }}
      />
    </div>
  );
}
