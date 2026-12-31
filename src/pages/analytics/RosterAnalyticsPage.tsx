import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { BarChart3 } from "lucide-react";
import { Link } from "react-router";

import { scrollToTop } from "@/components/chartHint";
import { NoDynasty } from "@/components/NoDynasty";
import { ChartBesideTable } from "@/components/layout/ChartBesideTable";
import { PageHeader } from "@/components/PageHeader";
import { SeasonPicker } from "@/components/SeasonPicker";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, NativeSelect } from "@/components/ui/input";
import { useSeasons } from "@/hooks/useSeasons";
import { CLICK_HINT, playerPath } from "@/lib/chartLinks";
import {
  type BoxStats,
  careerTotals,
  devTraits,
  LEADER_STATS,
  leaders,
  overallBins,
  overallChanges,
  rosterWaterfall,
  scoreSpread,
} from "@/lib/rosterCharts";
import { getRoster } from "@/services/roster";
import { getSchedule } from "@/services/schedule";
import { getSeasonTotals } from "@/services/seasonStats";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { SeasonRoster } from "@/types/roster";
import type { Schedule } from "@/types/schedule";
import type { SeasonTotals } from "@/types/seasonStats";
import { AnalyticsNav } from "./AnalyticsNav";
import type { RosterChart } from "./RosterCharts";

/** Loads on first use, so Recharts stays out of the app's first download. */
const RosterChartView = lazy(() => import("./RosterCharts"));

const description = "Trends, records, and comparisons.";
const th = "px-3 py-2 font-medium";
const td = "px-3 py-1.5 tabular-nums";

interface SeasonData {
  seasonId: number;
  year: number;
  roster: SeasonRoster;
  totals: SeasonTotals;
  schedule: Schedule;
}

function Chart({ chart, label }: { chart: RosterChart; label: string }) {
  return (
    <Suspense fallback={<div className="aspect-[1.8] w-full" />}>
      <RosterChartView chart={chart} label={label} />
    </Suspense>
  );
}

function ChartCard({ title, explain, children }: { title: string; explain: string; children: ReactNode }) {
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{explain}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

/** The Analytics page's Roster tab: ratings, traits, roster changes, leaders, career totals, and consistency. */
export function RosterAnalyticsPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const { seasons, seasonId, setSeasonId, error: seasonsError } = useSeasons(dynastyId, active?.seasonCount ?? 0);
  const [all, setAll] = useState<SeasonData[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!seasons) return;
    let current = true;
    Promise.all(
      seasons.map(async (s) => {
        const [roster, totals, schedule] = await Promise.all([getRoster(s.id), getSeasonTotals(s.id), getSchedule(s.id)]);
        return { seasonId: s.id, year: s.year, roster, totals, schedule };
      }),
    )
      .then((found) => {
        if (!current) return;
        setAll(found);
        setError(null);
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [seasons]);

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

  const index = all?.findIndex((s) => s.seasonId === seasonId) ?? -1;
  const shown = all && index >= 0 ? all[index] : null;
  const previous = all && index > 0 ? all[index - 1] : null;
  return (
    <>
      <PageHeader title="Analytics" description={description} />
      <AnalyticsNav />
      {(error ?? seasonsError) && <p className="mb-4 text-sm text-destructive">{error ?? seasonsError}</p>}
      <SeasonPicker seasons={seasons} seasonId={seasonId} onChange={setSeasonId} />
      {shown && !shown.roster.team && <Empty>The coach had no team in {shown.year}.</Empty>}
      {shown?.roster.team && all && (
        <>
          <RatingsCards shown={shown} />
          <ChangesCards shown={shown} previous={previous} />
          <LeadersCard shown={shown} />
          <CareerCard all={all} />
          <ConsistencyCard
            all={all}
            year={shown.year}
            onPickYear={(picked) => {
              const season = seasons?.find((s) => s.year === picked);
              if (season) {
                setSeasonId(season.id);
                scrollToTop();
              }
            }}
          />
        </>
      )}
    </>
  );
}

function RatingsCards({ shown }: { shown: SeasonData }) {
  const players = shown.roster.players;
  const bins = overallBins(players);
  const slices = devTraits(players);
  const rated = players.filter((p) => p.overall !== null);
  const average = rated.length ? rated.reduce((s, p) => s + (p.overall ?? 0), 0) / rated.length : null;
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <ChartCard
        title="Overall ratings"
        explain={`How many players sit in each band of five overall points on the ${shown.year} roster.`}
      >
        {bins.length === 0 ? (
          <Empty>No overalls on the {shown.year} roster yet.</Empty>
        ) : (
          <>
            <Chart chart={{ kind: "histogram", bins }} label={`Overall ratings, ${shown.year}`} />
            <p className="text-sm text-muted-foreground">
              {rated.length} rated players, average overall {average?.toFixed(1)}.
            </p>
          </>
        )}
      </ChartCard>
      <ChartCard title="Development traits" explain={`The ${shown.year} roster by dev trait, best first.`}>
        {slices.length === 0 ? (
          <Empty>No dev traits on the {shown.year} roster yet.</Empty>
        ) : (
          <div className="grid items-center gap-4 sm:grid-cols-2">
            <Chart chart={{ kind: "donut", slices }} label={`Development traits, ${shown.year}`} />
            <table className="text-sm" aria-label={`Development traits, ${shown.year}, table`}>
              <tbody>
                {slices.map((s) => (
                  <tr key={s.trait} className="border-b last:border-0">
                    <th scope="row" className={`${th} text-left font-normal`}>
                      {s.label}
                    </th>
                    <td className={`${td} text-right font-medium`}>{s.count}</td>
                    <td className={`${td} text-right text-muted-foreground`}>{Math.round(s.share * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ChartCard>
    </div>
  );
}

function ChangesCards({ shown, previous }: { shown: SeasonData; previous: SeasonData | null }) {
  if (!previous || previous.roster.players.length === 0) {
    return (
      <ChartCard title="Roster changes" explain="How the roster changed from last season.">
        <Empty>There's no roster from the season before {shown.year} to compare with.</Empty>
      </ChartCard>
    );
  }
  const steps = rosterWaterfall(previous.roster.players, shown.roster.players);
  const changes = overallChanges(previous.roster.players, shown.roster.players);
  const span = changes.length ? [Math.min(...changes.map((c) => Math.min(c.before, c.after))), 99] : [0, 99];
  const x = (v: number) => ((v - span[0] + 2) / (span[1] - span[0] + 4)) * 100;
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <ChartCard
        title="Roster changes"
        explain={`From the ${previous.year} roster to ${shown.year}: seniors and other players gone, freshmen and other players added.`}
      >
        <Chart chart={{ kind: "waterfall", steps }} label={`Roster changes from ${previous.year} to ${shown.year}`} />
        <p className="sr-only">
          {steps.map((s) => `${s.label}: ${s.change}`).join(", ")}.
        </p>
      </ChartCard>
      <ChartCard
        title="Overall, season to season"
        explain={`Players on both rosters: their ${previous.year} overall (hollow) and ${shown.year} overall (filled), biggest gain first.`}
      >
        {changes.length === 0 ? (
          <Empty>No player has an overall in both seasons yet.</Empty>
        ) : (
          <table className="w-full text-sm" aria-label={`Overall changes from ${previous.year} to ${shown.year}`}>
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className={th}>Player</th>
                <th className={`${th} w-1/2`}>
                  <span className="sr-only">Change</span>
                </th>
                <th className={`${th} text-right`}>{previous.year}</th>
                <th className={`${th} text-right`}>{shown.year}</th>
                <th className={`${th} text-right`}>Change</th>
              </tr>
            </thead>
            <tbody>
              {changes.slice(0, 15).map((c) => {
                const change = c.after - c.before;
                return (
                  <tr key={c.playerId}>
                    <th scope="row" className={`${th} text-left font-normal whitespace-nowrap`}>
                      <Link to={playerPath(shown.year, c.playerId)} className="font-medium hover:underline">
                        {c.name}
                      </Link>
                      {c.position && <span className="ml-1.5 text-xs text-muted-foreground">{c.position}</span>}
                    </th>
                    <td className="px-3" aria-hidden>
                      <svg viewBox="0 0 100 12" preserveAspectRatio="none" className="h-3 w-full overflow-visible">
                        <line
                          x1={x(c.before)}
                          x2={x(c.after)}
                          y1={6}
                          y2={6}
                          stroke="var(--muted-foreground)"
                          strokeWidth={2}
                          vectorEffect="non-scaling-stroke"
                        />
                      </svg>
                      <div className="relative -mt-3 h-3">
                        <span
                          className="absolute top-0 size-3 -translate-x-1/2 rounded-full border-2 border-muted-foreground bg-card"
                          style={{ left: `${x(c.before)}%` }}
                        />
                        <span
                          className="absolute top-0 size-3 -translate-x-1/2 rounded-full bg-primary"
                          style={{ left: `${x(c.after)}%` }}
                        />
                      </div>
                    </td>
                    <td className={`${td} text-right text-muted-foreground`}>{c.before}</td>
                    <td className={`${td} text-right font-medium`}>{c.after}</td>
                    <td className={`${td} text-right`}>{change > 0 ? `+${change}` : change < 0 ? `−${-change}` : "0"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </ChartCard>
    </div>
  );
}

function StatSelect({ id, value, onChange }: { id: string; value: string; onChange: (key: string) => void }) {
  return (
    <div className="flex items-center gap-3">
      <Label htmlFor={id}>Statistic</Label>
      <NativeSelect id={id} className="w-56" value={value} onChange={(e) => onChange(e.target.value)}>
        {LEADER_STATS.map((s) => (
          <option key={s.key} value={s.key}>
            {s.label}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}

function LeadersCard({ shown }: { shown: SeasonData }) {
  const [key, setKey] = useState("passYards");
  const stat = LEADER_STATS.find((s) => s.key === key) ?? LEADER_STATS[0];
  const list = leaders(shown.totals, stat);
  return (
    <ChartCard
      title="Stat leaders"
      explain="Your top players in a statistic, from the saved season totals, or the recorded games where none are saved."
    >
      <StatSelect id="leaders-stat" value={key} onChange={setKey} />
      {list.length === 0 ? (
        <Empty>
          No {stat.label.toLowerCase()} recorded in {shown.year} yet.
        </Empty>
      ) : (
        <Chart
          chart={{ kind: "leaders", leaders: list, unit: stat.label.toLowerCase(), year: shown.year }}
          label={`${stat.label} leaders, ${shown.year}`}
        />
      )}
    </ChartCard>
  );
}

function CareerCard({ all }: { all: SeasonData[] }) {
  const [key, setKey] = useState("passYards");
  const [picked, setPicked] = useState<number | null>(null);
  const stat = LEADER_STATS.find((s) => s.key === key) ?? LEADER_STATS[0];
  const series = useMemo(() => careerTotals(all.map((s) => ({ year: s.year, totals: s.totals })), stat), [all, stat]);
  const player = series.find((s) => s.playerId === picked) ?? series[0] ?? null;
  const years = all.map((s) => s.year);
  const first = player ? Math.min(...player.totals.keys()) : 0;
  const points = player
    ? years
        .filter((y) => y >= first)
        .map((year) => {
          const before = [...player.totals.entries()].filter(([y]) => y <= year);
          return { year, total: before.length ? before[before.length - 1][1] : null };
        })
    : [];
  return (
    <ChartCard
      title="Career totals"
      explain="A player's running career total, season by season, for the players with the most over the dynasty."
    >
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <StatSelect
          id="career-stat"
          value={key}
          onChange={(next) => {
            setKey(next);
            setPicked(null);
          }}
        />
        {series.length > 0 && player && (
          <div className="flex items-center gap-3">
            <Label htmlFor="career-player">Player</Label>
            <NativeSelect
              id="career-player"
              className="w-64"
              value={player.playerId}
              onChange={(e) => setPicked(Number(e.target.value))}
            >
              {series.map((s) => (
                <option key={s.playerId} value={s.playerId}>
                  {s.name} ({s.career.toLocaleString()})
                </option>
              ))}
            </NativeSelect>
          </div>
        )}
      </div>
      {!player ? (
        <Empty>No {stat.label.toLowerCase()} recorded yet.</Empty>
      ) : (
        <ChartBesideTable>
          <Chart
            chart={{ kind: "career", points, unit: stat.label.toLowerCase(), playerId: player.playerId }}
            label={`${player.name}, career ${stat.label.toLowerCase()} by season`}
          />
          <table className="text-sm" aria-label={`${player.name}, career ${stat.label.toLowerCase()}`}>
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th className={th}>Season</th>
                <th className={`${th} text-right`}>Career total</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.year} className="border-b last:border-0">
                  <th scope="row" className={`${th} text-left font-normal`}>
                    <Link to={playerPath(p.year, player.playerId)} className="hover:underline">
                      {p.year}
                    </Link>
                  </th>
                  <td className={`${td} text-right`}>{p.total?.toLocaleString() ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ChartBesideTable>
      )}
    </ChartCard>
  );
}

function ConsistencyCard({
  all,
  year,
  onPickYear,
}: {
  all: SeasonData[];
  year: number;
  onPickYear: (year: number) => void;
}) {
  const [side, setSide] = useState<"scored" | "allowed">("scored");
  const spread = scoreSpread(
    all.map((s) => s.schedule),
    side,
  );
  return (
    <ChartCard
      title="Consistency"
      explain="Each season's game scores as a box plot: the box holds the middle half of the games, the line in it is the median, and the whiskers reach the lowest and highest. A short box is a steady season."
    >
      <div className="flex items-center gap-3">
        <Label htmlFor="consistency-side">Points</Label>
        <NativeSelect
          id="consistency-side"
          className="w-40"
          value={side}
          onChange={(e) => setSide(e.target.value as "scored" | "allowed")}
        >
          <option value="scored">Scored</option>
          <option value="allowed">Allowed</option>
        </NativeSelect>
      </div>
      {spread.length === 0 ? (
        <Empty>No finished games yet.</Empty>
      ) : (
        <ChartBesideTable>
          <BoxPlot spread={spread} year={year} label={`Points ${side} per game by season`} onPickYear={onPickYear} />
          <table className="text-sm" aria-label={`Points ${side} per game by season, table`}>
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th className={th}>Season</th>
                <th className={`${th} text-right`}>Games</th>
                <th className={`${th} text-right`}>Low</th>
                <th className={`${th} text-right`}>Median</th>
                <th className={`${th} text-right`}>High</th>
                <th className={`${th} text-right`} title="Middle half of the games">
                  Middle half
                </th>
              </tr>
            </thead>
            <tbody>
              {spread.map((b) => (
                <tr key={b.year} className="border-b last:border-0">
                  <th scope="row" className={`${th} text-left font-normal`}>
                    {b.year}
                  </th>
                  <td className={`${td} text-right`}>{b.games}</td>
                  <td className={`${td} text-right`}>{b.min}</td>
                  <td className={`${td} text-right font-medium`}>{round(b.median)}</td>
                  <td className={`${td} text-right`}>{b.max}</td>
                  <td className={`${td} text-right`}>
                    {round(b.q1)}–{round(b.q3)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ChartBesideTable>
      )}
    </ChartCard>
  );
}

function round(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/**
 * A box per season in plain SVG (Recharts has no box plot); the season picked is in the school's color.
 * Clicking a season's column picks it on the page.
 */
function BoxPlot({
  spread,
  year,
  label,
  onPickYear,
}: {
  spread: BoxStats[];
  year: number;
  label: string;
  onPickYear: (year: number) => void;
}) {
  const width = 560;
  const height = 280;
  const pad = { left: 40, right: 12, top: 12, bottom: 28 };
  const top = Math.max(10, Math.ceil(Math.max(...spread.map((b) => b.max)) / 10) * 10);
  const y = (v: number) => pad.top + (1 - v / top) * (height - pad.top - pad.bottom);
  const band = (width - pad.left - pad.right) / spread.length;
  const boxWidth = Math.min(48, band * 0.5);
  const ticks = Array.from({ length: top / 10 + 1 }, (_, i) => i * 10).filter((t) => top <= 60 || t % 20 === 0);
  return (
    <figure aria-label={label} className="min-w-0">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeOpacity={0.6} />
            <text x={pad.left - 8} y={y(t) + 4} textAnchor="end" fontSize={12} fill="var(--muted-foreground)">
              {t}
            </text>
          </g>
        ))}
        {spread.map((b, i) => {
          const cx = pad.left + band * (i + 0.5);
          const picked = b.year === year;
          const stroke = picked ? "var(--primary)" : "var(--muted-foreground)";
          return (
            <g key={b.year} className="group cursor-pointer" onClick={() => onPickYear(b.year)}>
              <title>{`${b.year}: low ${b.min}, middle half ${round(b.q1)}–${round(b.q3)}, median ${round(b.median)}, high ${b.max}. ${CLICK_HINT.season}`}</title>
              {/* The whole column takes the click and shades under the pointer. */}
              <rect
                x={cx - band / 2}
                y={pad.top}
                width={band}
                height={height - pad.top}
                fill="var(--muted)"
                className="opacity-0 group-hover:opacity-40"
              />
              <line x1={cx} x2={cx} y1={y(b.max)} y2={y(b.min)} stroke={stroke} strokeWidth={2} />
              <line x1={cx - boxWidth / 4} x2={cx + boxWidth / 4} y1={y(b.max)} y2={y(b.max)} stroke={stroke} strokeWidth={2} />
              <line x1={cx - boxWidth / 4} x2={cx + boxWidth / 4} y1={y(b.min)} y2={y(b.min)} stroke={stroke} strokeWidth={2} />
              <rect
                x={cx - boxWidth / 2}
                y={y(b.q3)}
                width={boxWidth}
                height={Math.max(2, y(b.q1) - y(b.q3))}
                rx={4}
                fill={picked ? "color-mix(in oklab, var(--primary) 35%, var(--card))" : "var(--card)"}
                stroke={stroke}
                strokeWidth={2}
              />
              <line
                x1={cx - boxWidth / 2}
                x2={cx + boxWidth / 2}
                y1={y(b.median)}
                y2={y(b.median)}
                stroke={picked ? "var(--foreground)" : stroke}
                strokeWidth={2.5}
              />
              <text x={cx} y={height - 8} textAnchor="middle" fontSize={12} fill="var(--muted-foreground)">
                {b.year}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
