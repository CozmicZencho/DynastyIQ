import { useNavigate } from "react-router";
import { Tooltip, Treemap } from "recharts";

import { CLICK_HINT, playerPath } from "@/lib/chartLinks";
import { type ShareTile, shareText } from "@/lib/dependency";

interface TileProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  name?: string;
  detail?: string;
  share?: number;
  depth?: number;
  playerId?: number | null;
  /** Opens a player's card; the tile of everyone else has no player. */
  onOpen?: (playerId: number) => void;
}

/**
 * One tile in the school's accent, with the name and share inside when they fit. Every tile is the same color, so the
 * text always reads; the tile's size carries the value, and the table beside it has every number.
 */
function Tile({ x = 0, y = 0, width = 0, height = 0, name, detail, share = 0, depth, playerId, onOpen }: TileProps) {
  // The root node covers the whole chart; only the players' tiles are drawn.
  if (depth === 0) return null;
  const ink = "var(--primary-foreground)";
  const roomy = width > 56 && height > 44;
  const opens = playerId != null && onOpen !== undefined;
  return (
    <g className={opens ? "cursor-pointer" : undefined} onClick={opens ? () => onOpen(playerId) : undefined}>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={4}
        fill="var(--primary)"
        stroke="var(--card)"
        strokeWidth={2}
      />
      {roomy && (
        <>
          <text x={x + 10} y={y + 22} fill={ink} fontSize={13} fontWeight={600}>
            {fit(name ?? "", width)}
          </text>
          <text x={x + 10} y={y + 40} fill={ink} fontSize={12} opacity={0.85}>
            {shareText(share)}
            {detail ? ` · ${detail}` : ""}
          </text>
        </>
      )}
    </g>
  );
}

/** The tile's player, their count and share, and that a click opens their card. */
function TileTooltip({ active, payload, unit }: { active?: boolean; payload?: { payload: ShareTile }[]; unit: string }) {
  const tile = payload?.[0]?.payload;
  if (!active || !tile) return null;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
      <div className="font-medium">{tile.name}</div>
      <div className="tabular-nums">
        {tile.value.toLocaleString()} {unit} ({shareText(tile.share)})
      </div>
      {tile.playerId != null && <div className="mt-1 text-xs text-muted-foreground">{CLICK_HINT.player}</div>}
    </div>
  );
}

/** Cuts a name to the tile's width, about 7.5 pixels a letter. */
function fit(text: string, width: number): string {
  const letters = Math.floor((width - 20) / 7.5);
  return text.length <= letters ? text : `${text.slice(0, Math.max(1, letters - 1))}…`;
}

/** The treemap of each player's share of the team's yards or touchdowns. A player's tile opens their card. */
export default function ShareTreemap({
  tiles,
  unit,
  label,
  year,
}: {
  tiles: ShareTile[];
  unit: string;
  label: string;
  /** The season shown, for the link to a player's card. */
  year: number;
}) {
  const navigate = useNavigate();
  const open = (playerId: number) => void navigate(playerPath(year, playerId));
  return (
    <figure aria-label={label} className="min-w-0">
      <Treemap
        data={tiles.map((tile) => ({ ...tile }))}
        dataKey="value"
        nameKey="name"
        width="100%"
        height={360}
        aspectRatio={1.4}
        content={<Tile onOpen={open} />}
        isAnimationActive={false}
      >
        <Tooltip content={<TileTooltip unit={unit} />} />
      </Treemap>
    </figure>
  );
}
