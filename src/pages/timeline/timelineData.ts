import { coachRoleLabel, pollLabel } from "@/lib/format";
import { recordValue } from "@/pages/records/recordFormat";
import type { Team } from "@/types/dynasty";
import type { CareerDashboard, CoachingSeason, DynastyOverview, OverviewJob, Record as WinLoss } from "@/types/career";
import type { RecordsBook } from "@/types/records";
import type { GamePhase, Schedule } from "@/types/schedule";

/** What kind of moment an event is; each kind can be hidden on the timeline. */
export type EventKind = "job" | "title" | "postseason" | "rank" | "record";

export const EVENT_KINDS: { kind: EventKind; label: string }[] = [
  { kind: "job", label: "Jobs" },
  { kind: "title", label: "Titles" },
  { kind: "postseason", label: "Postseason" },
  { kind: "rank", label: "Final ranks" },
  { kind: "record", label: "Records set" },
];

export interface TimelineEvent {
  kind: EventKind;
  title: string;
  detail: string | null;
  /** The game it happened in, to open it. */
  gameId: number | null;
  /** A big moment: a title, a playoff win, a top-10 finish, a new job. */
  major: boolean;
}

export interface TimelineSeason {
  seasonId: number;
  year: number;
  /** The coach's team that season; null without a job. */
  team: Team | null;
  /** Which stretch of the career (one per job, or without one) the season belongs to, for its colors. */
  stretch: number;
  /** Wins and losses in coached games; null without a job. */
  record: WinLoss | null;
  /** The final rank: a number, null for unranked, undefined when none was recorded. */
  finalRank: number | null | undefined;
  conferenceTitle: boolean;
  nationalTitle: boolean;
  schedule: Schedule;
  /** In the order they happened: job changes first, then the season, then records. */
  events: TimelineEvent[];
}

const PHASE_NAMES: { [phase in GamePhase]: string } = {
  regular_season: "Regular season",
  conference_championship: "Conference championship",
  bowl: "Bowl game",
  playoff: "Playoff game",
};

function jobStartEvent(group: OverviewJob): TimelineEvent | null {
  const job = group.job;
  if (!job) return null;
  return {
    kind: "job",
    title: `Took over as ${coachRoleLabel(job.stint.role)} at ${job.team.schoolName}`,
    detail: job.team.conference,
    gameId: null,
    major: true,
  };
}

function jobEndEvent(group: OverviewJob): TimelineEvent | null {
  const job = group.job;
  if (!job?.stint.endReason) return null;
  const school = job.team.schoolName;
  const week = (w: number | null) =>
    group.seasons.flatMap((s) => s.schedule.weeks).find((x) => x.week === w)?.label ?? `Week ${w}`;
  const titles: Record<NonNullable<typeof job.stint.endReason>, string> = {
    hired_away: `Left ${school} for a new job`,
    promoted: `Promoted at ${school}`,
    fired: `Fired by ${school} after ${week(job.stint.endWeek)}`,
    resigned: `Resigned from ${school} after ${week(job.stint.endWeek)}`,
    retired: `Retired from ${school}`,
  };
  return {
    kind: "job",
    title: titles[job.stint.endReason],
    detail: `${job.record.wins}–${job.record.losses} there`,
    gameId: null,
    major: false,
  };
}

function seasonEvents(coaching: CoachingSeason | undefined, dashboard: CareerDashboard, year: number): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  if (coaching?.nationalTitle) {
    events.push({ kind: "title", title: "Won the national championship", detail: null, gameId: null, major: true });
  }
  if (coaching?.conferenceTitle) {
    const conference = coaching.team.conference;
    events.push({
      kind: "title",
      title: conference ? `Won the ${conference} championship` : "Won the conference championship",
      detail: null,
      gameId: null,
      major: true,
    });
  }
  for (const g of dashboard.postseason.filter((p) => p.year === year)) {
    const name = g.name ?? PHASE_NAMES[g.phase];
    const opponent = (g.opponentRank ? `#${g.opponentRank} ` : "") + (g.opponent.fcs ? "FCS opponent" : g.opponent.schoolName);
    const result =
      g.outcome && g.teamScore !== null && g.opponentScore !== null
        ? `${g.outcome === "win" ? "Beat" : "Lost to"} ${opponent} ${g.teamScore}–${g.opponentScore}`
        : `vs ${opponent}, not played yet`;
    events.push({
      kind: "postseason",
      title: `${name}: ${result}`,
      detail: g.teamRank ? `Ranked No. ${g.teamRank} at kickoff` : null,
      gameId: g.gameId,
      major: g.outcome === "win" && g.phase === "playoff",
    });
  }
  const final = coaching?.finalRank;
  if (final && final.rank !== null) {
    events.push({
      kind: "rank",
      title: `Finished No. ${final.rank} in the final ${pollLabel(final.poll)}`,
      detail: null,
      gameId: null,
      major: final.rank <= 10,
    });
  }
  return events;
}

/** Number-one entries of the career records book, by the season they were set (a career's last season). */
function recordEvents(records: RecordsBook | null): Map<number, TimelineEvent[]> {
  const byYear = new Map<number, TimelineEvent[]>();
  if (!records) return byYear;
  for (const section of records.sections) {
    for (const category of section.records) {
      for (const entry of category.entries.filter((e) => e.rank === 1)) {
        const tied = category.entries.filter((e) => e.rank === 1).length > 1;
        const year = entry.lastYear ?? entry.year;
        const player = entry.player
          ? `${entry.player.firstName ? `${entry.player.firstName.charAt(0)}. ` : ""}${entry.player.lastName}`
          : null;
        // "Team: single game" → "Most points scored, single game"; the Coach section's labels stand alone.
        const scope = section.title.split(": ")[1];
        const label = scope ? `${category.label}, ${scope}` : category.label;
        const where = entry.game
          ? `${entry.game.weekLabel} ${entry.game.location === "away" ? "at" : "vs"} ${entry.game.opponent.fcs ? "FCS opponent" : entry.game.opponent.schoolName}`
          : null;
        const list = byYear.get(year) ?? [];
        list.push({
          kind: "record",
          title: `${tied ? "Shares the" : "Set the"} career record: ${label}, ${recordValue(entry.value, category.format)}`,
          detail: [player, where].filter(Boolean).join(" · ") || null,
          gameId: entry.game?.id ?? null,
          major: false,
        });
        byYear.set(year, list);
      }
    }
  }
  return byYear;
}

/**
 * Every season of the dynasty, oldest first, with what happened in it: job changes, titles, postseason games, the
 * final rank, and the coach's career records set that season. Built from the dynasty overview, the career
 * dashboard, and the career records book (when it loaded), so it counts exactly as those pages do.
 */
export function buildTimeline(
  overview: DynastyOverview,
  dashboard: CareerDashboard,
  records: RecordsBook | null,
): TimelineSeason[] {
  const records_ = recordEvents(records);
  const seasons: TimelineSeason[] = [];
  overview.jobs.forEach((group, stretch) => {
    group.seasons.forEach((entry, i) => {
      const { schedule } = entry;
      const year = schedule.season.year;
      const coaching = dashboard.seasons.find((s) => s.seasonId === schedule.season.id);
      const events: TimelineEvent[] = [];
      const start = i === 0 ? jobStartEvent(group) : null;
      if (start) events.push(start);
      events.push(...seasonEvents(coaching, dashboard, year));
      if (i === group.seasons.length - 1) {
        const end = jobEndEvent(group);
        if (end) events.push(end);
      }
      if (group.job) events.push(...(records_.get(year) ?? []));
      const final = entry.ranks.find((r) => r.moment === "final");
      seasons.push({
        seasonId: schedule.season.id,
        year,
        team: group.job ? schedule.team : null,
        stretch,
        record: group.job ? (coaching?.record ?? { wins: schedule.wins, losses: schedule.losses }) : null,
        finalRank: coaching?.finalRank ? coaching.finalRank.rank : final ? final.rank : undefined,
        conferenceTitle: coaching?.conferenceTitle ?? false,
        nationalTitle: coaching?.nationalTitle ?? false,
        schedule,
        events,
      });
    });
  });
  return seasons;
}
