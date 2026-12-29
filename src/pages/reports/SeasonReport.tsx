import { listLabel } from "@/lib/allAmericans";
import { awardName, winnerName } from "@/lib/playerAwards";
import { coachRoleLabel } from "@/lib/format";
import { SEASON_CATEGORY_LABELS } from "@/lib/seasonPlayerColumns";
import { recordText, winPercentage } from "@/pages/career/CareerDashboard";
import { conferenceRecord, locationPrefix, opponentName } from "@/pages/schedule/gameParts";
import type { SeasonAllAmericans, SeasonPlayerAwards } from "@/types/awards";
import type { CoachingSeason } from "@/types/career";
import type { Bracket, SeasonRankings } from "@/types/rankings";
import type { GamePhase, Schedule, ScheduleGame } from "@/types/schedule";
import type { SeasonTotals } from "@/types/seasonStats";

import {
  finalRankText,
  hasTeamTotals,
  peakRank,
  POLL_SHORT,
  pollRanks,
  rankText,
  scoring,
  seasonLeaders,
  turnoverMargin,
} from "./reportData";
import { Empty, Facts, ReportHeader, ReportTable, Section } from "./ReportParts";

export interface SeasonReportData {
  schedule: Schedule;
  rankings: SeasonRankings;
  bracket: Bracket;
  allAmericans: SeasonAllAmericans;
  playerAwards: SeasonPlayerAwards;
  totals: SeasonTotals;
  /** The season's line in the career dashboard: titles and final rank. Null when the coach had no job. */
  coaching: CoachingSeason | null;
}

const PHASES: Partial<Record<GamePhase, string>> = {
  conference_championship: "Conference championship",
  bowl: "Bowl",
  playoff: "Playoff",
};

const CLASS_LABELS = { FR: "Freshman", SO: "Sophomore", JR: "Junior", SR: "Senior" } as const;

/** One season on paper: record, results, ranks, team numbers, leaders, individual awards, and All-Americans. */
export function SeasonReport({
  data,
  coachName,
  dynastyName,
  generated,
}: {
  data: SeasonReportData;
  coachName: string | null;
  dynastyName: string;
  generated: string;
}) {
  const { schedule, rankings, bracket, allAmericans, playerAwards, totals, coaching } = data;
  const { season, team } = schedule;
  const record = { wins: schedule.wins, losses: schedule.losses };
  const peak = peakRank(schedule);
  const polls = pollRanks(rankings);
  const firstPreseason = polls.find((p) => p.preseason !== undefined);
  const seed = team ? bracket.seeds.find((s) => s.teamId === team.id)?.seed : undefined;
  const titles = [coaching?.nationalTitle && "National champions", coaching?.conferenceTitle && "Conference champions"]
    .filter(Boolean)
    .join(", ");

  return (
    <article aria-label={`${season.year} season report`} className="space-y-8">
      <ReportHeader
        kicker="Season report"
        title={team ? `${season.year} ${team.schoolName}` : `${season.year} season`}
        lines={[
          [coachName && `Coach ${coachName}`, schedule.role && coachRoleLabel(schedule.role), team?.conference]
            .filter(Boolean)
            .join(" · "),
          `${dynastyName} · Year ${season.dynastyYear} of the dynasty · Made ${generated}`,
        ]}
      />

      {!team ? (
        <Empty>The coach had no job this season, so there is nothing to report.</Empty>
      ) : (
        <>
          <Facts
            label="Season at a glance"
            facts={[
              { label: "Record", value: recordText(record), note: winPercentage(record) },
              { label: "Conference", value: recordText(conferenceRecord(schedule)) },
              {
                label: "Preseason rank",
                value: firstPreseason ? rankText(firstPreseason.preseason) : "—",
                note: firstPreseason ? POLL_SHORT[firstPreseason.poll] : undefined,
              },
              { label: "Final rank", value: finalRankText(coaching) ?? "—" },
              { label: "Highest rank", value: peak ? `#${peak.rank}` : "—", note: peak?.label },
              { label: "Titles", value: titles || "—" },
            ]}
          />

          <Section title="Results">
            {schedule.weeks.some((w) => w.game) ? (
              <ReportTable
                caption="Results"
                head={["Week", "Opponent", "Result", "Game"]}
                rows={schedule.weeks.flatMap((w) =>
                  w.game
                    ? [
                        {
                          key: w.week,
                          cells: [
                            w.label,
                            `${locationPrefix(w.game)} ${opponentName(w.game)}`,
                            resultText(w.game),
                            [w.game.name ?? PHASES[w.game.phase], w.game.teamRank && `Ranked #${w.game.teamRank}`]
                              .filter(Boolean)
                              .join(" · "),
                          ],
                        },
                      ]
                    : [],
                )}
              />
            ) : (
              <Empty>No games on the schedule.</Empty>
            )}
          </Section>

          <div className="grid gap-8 lg:grid-cols-2 print:grid-cols-2">
            <Section title="Rankings">
              {polls.length > 0 ? (
                <ReportTable
                  caption="Rankings"
                  head={["Poll", "Preseason", "Final"]}
                  numeric={[1, 2]}
                  rows={polls.map((p) => ({
                    key: p.poll,
                    cells: [POLL_SHORT[p.poll], rankText(p.preseason), rankText(p.final)],
                  }))}
                />
              ) : (
                <Empty>No preseason or final ranks recorded.</Empty>
              )}
              {seed !== undefined && <p className="mt-2 text-sm">College Football Playoff: No. {seed} seed.</p>}
            </Section>

            <Section title="Scoring">
              <ScoringTable schedule={schedule} />
            </Section>
          </div>

          {hasTeamTotals(totals.stats) && (
            <Section title="Team totals">
              <TeamTotals totals={totals} />
            </Section>
          )}

          <Section title="Statistical leaders">
            <Leaders totals={totals} />
          </Section>

          <Section title="Individual awards">
            {playerAwards.awards.length > 0 ? (
              <ReportTable
                caption="Individual awards"
                head={["Award", "Position", "Player"]}
                rows={playerAwards.awards.map((a) => ({
                  key: a.award,
                  cells: [awardName(a.award), a.position ?? "—", winnerName(a)],
                }))}
              />
            ) : (
              <Empty>No individual awards recorded.</Empty>
            )}
          </Section>

          <Section title="All-Americans">
            {allAmericans.lists.length > 0 ? (
              <ReportTable
                caption="All-Americans"
                head={["Team", "Position", "Player", "Class"]}
                rows={allAmericans.lists.flatMap((list) =>
                  list.rows.map((row) => ({
                    key: row.id,
                    cells: [
                      listLabel(list.scope, list.team),
                      row.position,
                      row.name,
                      row.classYear ? `${CLASS_LABELS[row.classYear]}${row.redshirted ? " (RS)" : ""}` : "—",
                    ],
                  })),
                )}
              />
            ) : (
              <Empty>No All-American lists recorded.</Empty>
            )}
          </Section>
        </>
      )}
    </article>
  );
}

function resultText(game: ScheduleGame): string {
  if (!game.coached) return "Not coaching";
  if (!game.outcome) return "Not played";
  return `${game.outcome === "win" ? "W" : "L"} ${game.teamScore}–${game.opponentScore}${game.simulated ? " (sim)" : ""}`;
}

function shortGame(game: ScheduleGame | null): string {
  if (!game) return "—";
  return `${game.teamScore}–${game.opponentScore} ${locationPrefix(game)} ${opponentName(game)}`;
}

function ScoringTable({ schedule }: { schedule: Schedule }) {
  const s = scoring(schedule);
  if (!s) return <Empty>No games played yet.</Empty>;
  return (
    <ReportTable
      caption="Scoring"
      head={["", "Season"]}
      numeric={[1]}
      rows={[
        { key: "for", cells: ["Points scored", `${s.pointsFor} (${s.perGameFor} a game)`] },
        { key: "against", cells: ["Points allowed", `${s.pointsAgainst} (${s.perGameAgainst} a game)`] },
        { key: "margin", cells: ["Average margin", s.margin] },
        { key: "win", cells: ["Biggest win", shortGame(s.biggestWin)] },
        { key: "loss", cells: ["Closest loss", shortGame(s.closestLoss)] },
      ]}
    />
  );
}

function TeamTotals({ totals }: { totals: SeasonTotals }) {
  const s = totals.stats;
  const show = (v: number | null) => (v === null ? "—" : v.toLocaleString("en-US"));
  const margin = turnoverMargin(s);
  return (
    <ReportTable
      caption="Team totals"
      head={["", "Offense", "Defense"]}
      numeric={[1, 2]}
      rows={[
        { key: "points", cells: ["Points", show(s.points), show(s.pointsAllowed)] },
        { key: "total", cells: ["Total yards", show(s.totalYards), show(s.yardsAllowed)] },
        { key: "pass", cells: ["Passing yards", show(s.passYards), show(s.passYardsAllowed)] },
        { key: "rush", cells: ["Rushing yards", show(s.rushYards), show(s.rushYardsAllowed)] },
        { key: "td", cells: ["Passing / rushing TDs", `${show(s.passTds)} / ${show(s.rushTds)}`, "—"] },
        { key: "sacks", cells: ["Sacks", "—", show(s.sacks)] },
        {
          key: "turnovers",
          cells: [
            "Turnovers (lost / gained)",
            show(s.interceptionsThrown === null || s.fumblesLost === null ? null : s.interceptionsThrown + s.fumblesLost),
            show(s.interceptions === null || s.fumblesRecovered === null ? null : s.interceptions + s.fumblesRecovered),
          ],
        },
        {
          key: "margin",
          cells: ["Turnover margin", margin === null ? "—" : `${margin > 0 ? "+" : ""}${margin}`, ""],
        },
      ]}
    />
  );
}

function Leaders({ totals }: { totals: SeasonTotals }) {
  const groups = seasonLeaders(totals);
  if (groups.length === 0) return <Empty>No player stats recorded.</Empty>;
  return (
    <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
      {groups.map((group) => {
        const label = SEASON_CATEGORY_LABELS[group.category];
        return (
          <div key={group.category} className="break-inside-avoid">
            <p className="mb-1.5 text-sm font-medium">
              {label}
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                {group.source === "season" ? "Season totals" : "Recorded games"}
              </span>
            </p>
            <ReportTable
              caption={`${label} leaders`}
              head={["Player", ...group.leaders[0].stats.map((s) => s.label)]}
              numeric={group.leaders[0].stats.map((_, i) => i + 1)}
              rows={group.leaders.map((leader) => ({
                key: leader.playerId,
                cells: [
                  `${leader.name}${leader.position ? `, ${leader.position}` : ""}`,
                  ...leader.stats.map((s) => s.value),
                ],
              }))}
            />
          </div>
        );
      })}
    </div>
  );
}
