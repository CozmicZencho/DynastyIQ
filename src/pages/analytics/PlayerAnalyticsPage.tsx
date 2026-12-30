import { lazy, Suspense, useEffect, useState } from "react";
import { BarChart3, ChartRadar } from "lucide-react";

import { NoDynasty } from "@/components/NoDynasty";
import { ChartBesideTable } from "@/components/layout/ChartBesideTable";
import { PageHeader } from "@/components/PageHeader";
import { SeasonPicker } from "@/components/SeasonPicker";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, NativeSelect } from "@/components/ui/input";
import { useSeasons } from "@/hooks/useSeasons";
import { getPlayerProfiles } from "@/services/playerProfiles";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { PlayerMeasure, PlayerProfile, PlayerProfiles } from "@/types/playerProfiles";
import { playerName } from "../games/PlayerStats";
import { AnalyticsNav } from "./AnalyticsNav";
import { PlayerDependency } from "./PlayerDependency";
import { ProfileTable } from "./ProfileTable";

/** Charts load on first use, so Recharts stays out of the app's first download. */
const ProfileRadarChart = lazy(() => import("./ProfileRadarChart"));

const description = "Trends, records, and comparisons.";

/** One radar card: which players it lists, and the words around it. */
export interface Kind {
  key: "quarterbacks" | "runningBacks" | "receivers";
  title: string;
  /** The player select's label, and the start of the chart's name. */
  role: string;
  /** Roster positions picked first when the card opens. */
  positions: string[];
  /** "attempts", "carries", "catches". */
  volume: [string, string];
  /** What is missing when nobody is listed: "passing", "rushing", "receiving". */
  stats: string;
  explain: string;
}

export const KINDS: Kind[] = [
  {
    key: "quarterbacks",
    title: "Quarterback profile",
    role: "Quarterback",
    positions: ["QB"],
    volume: ["attempt", "attempts"],
    stats: "passing",
    explain: "Completion percentage, yards per attempt, touchdown and interception rates, and passer rating.",
  },
  {
    key: "runningBacks",
    title: "Running back profile",
    role: "Running back",
    positions: ["HB", "FB"],
    volume: ["carry", "carries"],
    stats: "rushing",
    explain:
      "Yards per carry, yards after contact, broken tackles, explosive runs (20 yards or more), and ball security.",
  },
  {
    key: "receivers",
    title: "Receiver profile",
    role: "Receiver",
    positions: ["WR", "TE"],
    volume: ["catch", "catches"],
    stats: "receiving",
    explain: "Yards per catch, yards after the catch, touchdown rate, drop rate, and receiving yards per game.",
  },
];

/** The player a card opens on: the busiest player at the card's positions, or the busiest of all. */
export function defaultPlayer(players: PlayerProfile[], positions: string[]): PlayerProfile | null {
  return players.find((p) => p.position !== null && positions.includes(p.position)) ?? players[0] ?? null;
}

/** "Season totals." or "3 games.": what a player's measure rests on. */
export function playerBasis(measure: PlayerMeasure): string {
  if (measure.fromSeasonTotals) return "Season totals.";
  return measure.games === 1 ? "1 game." : `${measure.games} games.`;
}

export function playerLabel(player: PlayerProfile, kind: Kind): string {
  const count = `${player.volume} ${player.volume === 1 ? kind.volume[0] : kind.volume[1]}`;
  return `${playerName(player)}${player.position ? `, ${player.position}` : ""} (${count})`;
}

export function PlayerAnalyticsPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const { seasons, seasonId, setSeasonId, error: seasonsError } = useSeasons(dynastyId, active?.seasonCount ?? 0);
  const [profiles, setProfiles] = useState<PlayerProfiles | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (seasonId === null) return;
    let current = true;
    getPlayerProfiles(seasonId)
      .then((found) => {
        if (!current) return;
        setProfiles(found);
        setError(null);
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [seasonId]);

  if (!active) {
    return (
      <>
        <PageHeader title="Analytics" description={description} />
        {dynastyStatus !== "loading" && (
          <NoDynasty icon={BarChart3} description="Start a dynasty to see its analytics." />
        )}
      </>
    );
  }

  const shown = profiles && profiles.seasonId === seasonId ? profiles : null;
  return (
    <>
      <PageHeader title="Analytics" description={description} />
      <AnalyticsNav />
      {(error ?? seasonsError) && <p className="mb-4 text-sm text-destructive">{error ?? seasonsError}</p>}
      <SeasonPicker seasons={seasons} seasonId={seasonId} onChange={setSeasonId} />
      {shown && !shown.team && (
        <p className="text-sm text-muted-foreground">The coach had no team in {shown.year}.</p>
      )}
      {shown?.team && seasons && seasonId !== null && <PlayerDependency seasons={seasons} seasonId={seasonId} />}
      {shown?.team &&
        KINDS.map((kind) => (
          // Keyed by season, so each card picks its default player again for a new season.
          <PlayerCard key={`${kind.key}-${shown.seasonId}`} kind={kind} profiles={shown} />
        ))}
    </>
  );
}

function PlayerCard({ kind, profiles }: { kind: Kind; profiles: PlayerProfiles }) {
  const players = profiles[kind.key];
  const [playerId, setPlayerId] = useState<number | null>(() => defaultPlayer(players, kind.positions)?.playerId ?? null);
  const [compareId, setCompareId] = useState<number | null>(null);
  const player = players.find((p) => p.playerId === playerId) ?? null;
  const compare = compareId === null ? null : (players.find((p) => p.playerId === compareId) ?? null);
  const selectId = `${kind.key}-player`;
  const compareSelectId = `${kind.key}-compare`;

  function pick(id: number) {
    setPlayerId(id);
    if (id === compareId) setCompareId(null);
  }

  const series = player && { name: playerName(player), measures: player.measures };
  const other = compare && { name: playerName(compare), measures: compare.measures };
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ChartRadar className="size-5 text-primary" />
          {kind.title}
        </CardTitle>
        <CardDescription>
          {kind.explain} Each is scored from 0 to 100 against fixed benchmarks; higher is always better, and 50 is about
          a typical FBS starter. Season totals are used where you've saved them, game lines otherwise.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {players.length === 0 || !player || !series ? (
          <p className="text-sm text-muted-foreground">
            No {kind.stats} recorded for {profiles.team?.schoolName} in {profiles.year} yet. Record your players' game
            lines or season totals to see the profile.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <div className="flex items-center gap-3">
                <Label htmlFor={selectId}>{kind.role}</Label>
                <NativeSelect
                  id={selectId}
                  className="w-64"
                  value={player.playerId}
                  onChange={(event) => pick(Number(event.target.value))}
                >
                  {players.map((p) => (
                    <option key={p.playerId} value={p.playerId}>
                      {playerLabel(p, kind)}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              {players.length > 1 && (
                <div className="flex items-center gap-3">
                  <Label htmlFor={compareSelectId}>Compare with</Label>
                  <NativeSelect
                    id={compareSelectId}
                    className="w-64"
                    value={compareId ?? ""}
                    onChange={(event) => setCompareId(event.target.value === "" ? null : Number(event.target.value))}
                  >
                    <option value="">No player</option>
                    {players
                      .filter((p) => p.playerId !== player.playerId)
                      .map((p) => (
                        <option key={p.playerId} value={p.playerId}>
                          {playerLabel(p, kind)}
                        </option>
                      ))}
                  </NativeSelect>
                </div>
              )}
            </div>
            <ChartBesideTable>
              <Suspense fallback={<div className="aspect-[1.25] w-full max-w-[640px]" />}>
                <ProfileRadarChart
                  series={series}
                  compare={other}
                  label={`${kind.role} profile, ${series.name}, ${profiles.year}`}
                />
              </Suspense>
              <ProfileTable
                series={series}
                compare={other}
                label={`${kind.role} measures, ${series.name}, ${profiles.year}`}
                basis={playerBasis}
              />
            </ChartBesideTable>
          </>
        )}
      </CardContent>
    </Card>
  );
}
