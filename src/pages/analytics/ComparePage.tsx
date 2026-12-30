import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { BarChart3, Columns2, Users } from "lucide-react";

import { NoDynasty } from "@/components/NoDynasty";
import { ChartBesideTable } from "@/components/layout/ChartBesideTable";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, NativeSelect } from "@/components/ui/input";
import { useSeasons } from "@/hooks/useSeasons";
import { betterSide, changeText, compareRows, GROUP_LABELS, valueText, type CompareRow } from "@/lib/teamComparison";
import { getCareerDashboard } from "@/services/career";
import { getPlayerProfiles } from "@/services/playerProfiles";
import { getOffensiveIdentity } from "@/services/situations";
import { getTeamEfficiency } from "@/services/teamEfficiency";
import { getTeamTrends } from "@/services/teamTrends";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { CareerDashboard } from "@/types/career";
import type { PlayerProfile, PlayerProfiles } from "@/types/playerProfiles";
import type { Season } from "@/types/schedule";
import type { OffensiveIdentity } from "@/types/situations";
import type { TeamEfficiency } from "@/types/teamEfficiency";
import type { TeamTrends } from "@/types/teamTrends";
import { playerName } from "../games/PlayerStats";
import { AnalyticsNav } from "./AnalyticsNav";
import { defaultPlayer, KINDS, type Kind, playerBasis, playerLabel } from "./PlayerAnalyticsPage";
import { ProfileTable } from "./ProfileTable";

/** Charts load on first use, so Recharts stays out of the app's first download. */
const ProfileRadarChart = lazy(() => import("./ProfileRadarChart"));

const description = "Trends, records, and comparisons.";
const th = "px-3 py-3 font-medium";
const td = "px-3 py-2.5";
const num = `${td} text-right tabular-nums`;

/** The Analytics page's Compare tab: two seasons of the team, and two player seasons, side by side. */
export function ComparePage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const { seasons, error: seasonsError } = useSeasons(dynastyId, active?.seasonCount ?? 0);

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

  return (
    <>
      <PageHeader title="Analytics" description={description} />
      <AnalyticsNav />
      {seasonsError && <p className="mb-4 text-sm text-destructive">{seasonsError}</p>}
      {seasons && seasons.length < 2 && (
        <p className="mb-6 text-sm text-muted-foreground">
          Seasons are compared once the dynasty has two. Players can be compared within this season below.
        </p>
      )}
      {seasons && seasons.length >= 2 && (
        // Keyed by dynasty and season count, so the picks start again on the newest seasons.
        <TeamComparison key={`team-${active.dynasty.id}-${seasons.length}`} dynastyId={active.dynasty.id} seasons={seasons} />
      )}
      {seasons && seasons.length > 0 && (
        <PlayerComparison key={`players-${active.dynasty.id}-${seasons.length}`} seasons={seasons} />
      )}
    </>
  );
}

function SeasonSelect({
  id,
  label,
  seasons,
  value,
  onChange,
}: {
  id: string;
  label: string;
  seasons: Season[];
  value: number;
  onChange: (id: number) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect id={id} className="w-32" value={value} onChange={(event) => onChange(Number(event.target.value))}>
        {seasons.map((season) => (
          <option key={season.id} value={season.id}>
            {season.year}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

/** Two seasons of the coach's team: results, per-game numbers, offensive style, and the efficiency profile. */
function TeamComparison({ dynastyId, seasons }: { dynastyId: number; seasons: Season[] }) {
  const [firstId, setFirstId] = useState(seasons[seasons.length - 1].id);
  const [secondId, setSecondId] = useState(seasons[seasons.length - 2].id);
  const [dashboard, setDashboard] = useState<CareerDashboard | null>(null);
  const [trends, setTrends] = useState<TeamTrends | null>(null);
  const [identity, setIdentity] = useState<OffensiveIdentity | null>(null);
  const [efficiency, setEfficiency] = useState<Map<number, TeamEfficiency>>(new Map());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    Promise.all([getCareerDashboard(dynastyId), getTeamTrends(dynastyId), getOffensiveIdentity(dynastyId)])
      .then(([d, t, i]) => {
        if (!current) return;
        setDashboard(d);
        setTrends(t);
        setIdentity(i);
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [dynastyId]);

  useEffect(() => {
    let current = true;
    Promise.all([getTeamEfficiency(firstId), getTeamEfficiency(secondId)])
      .then((found) => {
        if (!current) return;
        setEfficiency(new Map(found.map((e) => [e.seasonId, e])));
        setError(null);
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [firstId, secondId]);

  const first = seasons.find((s) => s.id === firstId)!;
  const second = seasons.find((s) => s.id === secondId)!;
  const loaded = dashboard !== null && trends !== null && identity !== null;
  const rows = useMemo(() => {
    if (!loaded) return [];
    const side = (season: Season) => ({
      year: season.year,
      season: dashboard?.seasons.find((s) => s.seasonId === season.id) ?? null,
      trend: trends.seasons.find((s) => s.seasonId === season.id) ?? null,
      identity: identity.seasons.find((s) => s.seasonId === season.id) ?? null,
      efficiency: efficiency.get(season.id) ?? null,
    });
    return compareRows(side(first), side(second));
  }, [loaded, dashboard, trends, identity, efficiency, first, second]);

  function pickFirst(id: number) {
    if (id === secondId) setSecondId(firstId);
    setFirstId(id);
  }
  function pickSecond(id: number) {
    if (id === firstId) setFirstId(secondId);
    setSecondId(id);
  }

  const a = efficiency.get(firstId);
  const b = efficiency.get(secondId);
  const radar = a && a.games > 0 ? { name: String(first.year), measures: a.measures } : null;
  const radarCompare = b && b.games > 0 ? { name: String(second.year), measures: b.measures } : null;
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Columns2 className="size-5 text-primary" />
          Compare seasons
        </CardTitle>
        <CardDescription>
          Two of your seasons side by side: results, per-game numbers, how the offense played, and the efficiency
          profile. The change is the first season minus the second, and the better value of each row is in bold.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <SeasonSelect id="compare-first" label="Season" seasons={seasons} value={firstId} onChange={pickFirst} />
          <SeasonSelect id="compare-second" label="Against" seasons={seasons} value={secondId} onChange={pickSecond} />
        </div>
        {loaded && (
          <ChartBesideTable className="xl:items-start">
            <CompareTable rows={rows} firstYear={first.year} secondYear={second.year} />
            <div className="space-y-2">
              {radar ? (
                <>
                  <Suspense fallback={<div className="aspect-[1.25] w-full max-w-[640px]" />}>
                    <ProfileRadarChart
                      series={radar}
                      compare={radarCompare}
                      label={`Team efficiency profile, ${first.year} against ${second.year}`}
                    />
                  </Suspense>
                  {!radarCompare && (
                    <p className="text-sm text-muted-foreground">No box scores recorded in {second.year} yet.</p>
                  )}
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No box scores recorded in {first.year} yet, so there is no efficiency profile to chart.
                </p>
              )}
            </div>
          </ChartBesideTable>
        )}
      </CardContent>
    </Card>
  );
}

export function CompareTable({ rows, firstYear, secondYear }: { rows: CompareRow[]; firstYear: number; secondYear: number }) {
  const groups = [...new Set(rows.map((r) => r.group))];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" aria-label={`${firstYear} compared with ${secondYear}`}>
        <thead className="border-b text-left text-muted-foreground">
          <tr>
            <th className={th}>Measure</th>
            <th className={`${th} text-right`}>{firstYear}</th>
            <th className={`${th} text-right`}>{secondYear}</th>
            <th className={`${th} text-right`}>Change</th>
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group}>
            <tr className="border-b bg-muted/40">
              <th colSpan={4} scope="colgroup" className={`${td} text-left text-xs font-semibold text-muted-foreground`}>
                {GROUP_LABELS[group]}
              </th>
            </tr>
            {rows
              .filter((r) => r.group === group)
              .map((r) => {
                const better = betterSide(r);
                const cell = (side: "first" | "second") => (
                  <td className={`${num} ${better === side ? "font-semibold" : "text-muted-foreground"}`}>
                    {valueText(r, side)}
                    {better === side && <span className="sr-only"> (better)</span>}
                  </td>
                );
                const hasChange = r.first !== null || r.second !== null;
                return (
                  <tr key={r.key} className="border-b last:border-0">
                    <th scope="row" className={`${td} text-left font-normal`}>
                      {r.label}
                    </th>
                    {cell("first")}
                    {cell("second")}
                    <td className={`${num} whitespace-nowrap`}>{hasChange ? changeText(r) : ""}</td>
                  </tr>
                );
              })}
          </tbody>
        ))}
      </table>
    </div>
  );
}

/** One side of the player comparison: a season and a player in it. */
interface Pick {
  seasonId: number;
  playerId: number | null;
}

/** Two player seasons in one category, from any seasons: the same player a year apart, or two players. */
function PlayerComparison({ seasons }: { seasons: Season[] }) {
  const latest = seasons[seasons.length - 1].id;
  const [kindKey, setKindKey] = useState<Kind["key"]>("quarterbacks");
  const [first, setFirst] = useState<Pick>({ seasonId: latest, playerId: null });
  const [second, setSecond] = useState<Pick>({ seasonId: seasons[seasons.length - 2]?.id ?? latest, playerId: null });
  const [profiles, setProfiles] = useState<Map<number, PlayerProfiles>>(new Map());
  const [defaulted, setDefaulted] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const kind = KINDS.find((k) => k.key === kindKey)!;

  useEffect(() => {
    const missing = [first.seasonId, second.seasonId].filter((id) => !profiles.has(id));
    if (missing.length === 0) return;
    let current = true;
    Promise.all([...new Set(missing)].map(getPlayerProfiles))
      .then((found) => {
        if (!current) return;
        setProfiles((old) => new Map([...old, ...found.map((p) => [p.seasonId, p] as const)]));
        setError(null);
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [first.seasonId, second.seasonId, profiles]);

  const firstList = profiles.get(first.seasonId)?.[kind.key] ?? null;
  const secondList = profiles.get(second.seasonId)?.[kind.key] ?? null;

  // Once both seasons load, open on the busiest player now against the same player the season before,
  // or the next busiest player this season when there is none. Again for each category.
  useEffect(() => {
    if (firstList === null || secondList === null || defaulted === kind.key) return;
    const opening = defaultPlayer(firstList, kind.positions);
    const sameBefore =
      second.seasonId !== first.seasonId && opening
        ? secondList.find((p) => p.playerId === opening.playerId)
        : undefined;
    const next = firstList.find((p) => p.playerId !== opening?.playerId);
    setFirst((f) => ({ ...f, playerId: opening?.playerId ?? null }));
    if (sameBefore) setSecond((s) => ({ ...s, playerId: sameBefore.playerId }));
    else setSecond({ seasonId: first.seasonId, playerId: next?.playerId ?? null });
    setDefaulted(kind.key);
  }, [firstList, secondList, defaulted, kind, first.seasonId, second.seasonId]);

  const yearOf = (id: number) => seasons.find((s) => s.id === id)?.year ?? 0;
  const firstPlayer = firstList?.find((p) => p.playerId === first.playerId) ?? null;
  const secondPlayer =
    first.seasonId === second.seasonId && second.playerId === first.playerId
      ? null
      : (secondList?.find((p) => p.playerId === second.playerId) ?? null);

  const series = (player: PlayerProfile, seasonId: number) => ({
    name: `${playerName(player)}, ${yearOf(seasonId)}`,
    measures: player.measures,
  });
  const a = firstPlayer && series(firstPlayer, first.seasonId);
  const b = secondPlayer && series(secondPlayer, second.seasonId);

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="size-5 text-primary" />
          Compare players
        </CardTitle>
        <CardDescription>
          Two player seasons on the same profile: the same player a year apart, or two players from any of your seasons.
          Each measure is scored from 0 to 100 against fixed benchmarks; higher is always better. Season totals are used
          where you've saved them, game lines otherwise.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex items-center gap-3">
          <Label htmlFor="compare-kind">Profile</Label>
          <NativeSelect
            id="compare-kind"
            className="w-48"
            value={kind.key}
            onChange={(event) => setKindKey(event.target.value as Kind["key"])}
          >
            {KINDS.map((k) => (
              <option key={k.key} value={k.key}>
                {k.role}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid max-w-5xl gap-4 lg:grid-cols-2">
          <PlayerSide
            idPrefix="compare-player-1"
            title="Player"
            seasons={seasons}
            pick={first}
            players={firstList}
            kind={kind}
            optional={false}
            onChange={setFirst}
          />
          <PlayerSide
            idPrefix="compare-player-2"
            title="Against"
            seasons={seasons}
            pick={second}
            players={secondList?.filter((p) => first.seasonId !== second.seasonId || p.playerId !== first.playerId) ?? null}
            kind={kind}
            optional
            onChange={setSecond}
          />
        </div>
        {a && firstPlayer ? (
          // Stacked, not side by side: two players' values and scores need the table's full width.
          <div className="space-y-6">
            <Suspense fallback={<div className="aspect-[1.25] w-full max-w-[640px]" />}>
              <ProfileRadarChart
                series={a}
                compare={b}
                label={`${kind.role} profile, ${a.name}${b ? ` against ${b.name}` : ""}`}
              />
            </Suspense>
            <ProfileTable
              series={a}
              compare={b}
              label={`${kind.role} measures, ${a.name}${b ? ` against ${b.name}` : ""}`}
              basis={playerBasis}
            />
          </div>
        ) : (
          firstList !== null && (
            <p className="text-sm text-muted-foreground">
              No {kind.stats} recorded in {yearOf(first.seasonId)} yet. Pick another season, or record your players'
              game lines or season totals.
            </p>
          )
        )}
      </CardContent>
    </Card>
  );
}

function PlayerSide({
  idPrefix,
  title,
  seasons,
  pick,
  players,
  kind,
  optional,
  onChange,
}: {
  idPrefix: string;
  title: string;
  seasons: Season[];
  pick: Pick;
  players: PlayerProfile[] | null;
  kind: Kind;
  optional: boolean;
  onChange: (pick: Pick) => void;
}) {
  const seasonId = `${idPrefix}-season`;
  const playerId = `${idPrefix}-name`;
  return (
    <fieldset className="space-y-3 rounded-md border p-4">
      <legend className="px-1 text-sm font-medium">{title}</legend>
      <div className="flex flex-wrap items-center gap-3">
        {/* The select's own name says which side it is on, so it differs from the other side's. */}
        <span aria-hidden className="w-14 text-sm font-medium">
          Season
        </span>
        <NativeSelect
          id={seasonId}
          aria-label={`${title} season`}
          className="w-32"
          value={pick.seasonId}
          onChange={(event) => onChange({ seasonId: Number(event.target.value), playerId: pick.playerId })}
        >
          {seasons.map((season) => (
            <option key={season.id} value={season.id}>
              {season.year}
            </option>
          ))}
        </NativeSelect>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <span aria-hidden className="w-14 text-sm font-medium">
          Player
        </span>
        <NativeSelect
          id={playerId}
          aria-label={`${title}, ${kind.role.toLowerCase()}`}
          className="w-72 max-w-full"
          value={pick.playerId ?? ""}
          disabled={players === null || players.length === 0}
          onChange={(event) =>
            onChange({ seasonId: pick.seasonId, playerId: event.target.value === "" ? null : Number(event.target.value) })
          }
        >
          {(optional || pick.playerId === null || !players?.some((p) => p.playerId === pick.playerId)) && (
            <option value="">{players?.length === 0 ? `No ${kind.stats} recorded` : "No player"}</option>
          )}
          {players?.map((p) => (
            <option key={p.playerId} value={p.playerId}>
              {playerLabel(p, kind)}
            </option>
          ))}
        </NativeSelect>
      </div>
    </fieldset>
  );
}
