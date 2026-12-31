import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { BookOpen, Briefcase, Crown, History, ListOrdered, Medal, Trophy, type LucideIcon } from "lucide-react";

import { NoDynasty } from "@/components/NoDynasty";
import { PageHeader } from "@/components/PageHeader";
import { SeasonStoryStrip, streakText } from "@/components/SeasonStoryStrip";
import { useBannerColors } from "@/components/TeamBanner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { seasonFromSearch } from "@/lib/chartLinks";
import { cn } from "@/lib/utils";
import { getCareerDashboard, getDynastyOverview } from "@/services/career";
import { logger } from "@/services/logger";
import { getRecordsBook } from "@/services/records";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";

import { buildTimeline, EVENT_KINDS, type EventKind, type TimelineEvent, type TimelineSeason } from "./timelineData";

const KIND_ICONS: Record<EventKind, LucideIcon> = {
  job: Briefcase,
  title: Trophy,
  postseason: Medal,
  rank: ListOrdered,
  record: BookOpen,
};

/** Records are many in a young dynasty (every record is set in its first season), so they start hidden. */
const SHOWN_AT_FIRST: EventKind[] = ["job", "title", "postseason", "rank"];

export function TimelinePage() {
  const active = useActiveDynasty();
  const status = useDynastyStore((s) => s.status);
  const dynastyId = active?.dynasty.id ?? null;
  const [seasons, setSeasons] = useState<TimelineSeason[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [shown, setShown] = useState<EventKind[]>(SHOWN_AT_FIRST);
  // A chart click links here with the season's year (`?season=2027`), which is picked when the timeline loads.
  const [params] = useSearchParams();
  const linkedYear = seasonFromSearch(params);

  // The dynasty summary changes after any change to seasons, jobs, or games, so the timeline follows it.
  useEffect(() => {
    if (dynastyId === null) return;
    let current = true;
    setError(null);
    Promise.all([
      getDynastyOverview(dynastyId),
      getCareerDashboard(dynastyId),
      // The records are extra: the timeline still shows without them.
      getRecordsBook(dynastyId, null).catch((e: Error) => {
        logger.warn(`Could not load the records book for the timeline: ${e.message}`);
        return null;
      }),
    ])
      .then(([overview, dashboard, records]) => {
        if (!current) return;
        const built = overview && dashboard ? buildTimeline(overview, dashboard, records) : [];
        setSeasons(built);
        const linked = linkedYear === null ? undefined : built.find((x) => x.year === linkedYear);
        setSelected((s) =>
          linked
            ? linked.seasonId
            : s !== null && built.some((x) => x.seasonId === s)
              ? s
              : (built[built.length - 1]?.seasonId ?? null),
        );
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [dynastyId, active, linkedYear]);

  const header = (
    <PageHeader
      title="Dynasty timeline"
      description="Every season of your dynasty in a row: jobs, titles, postseason games, final ranks, and records. Pick a season to see its story."
    />
  );

  if (!active) {
    return (
      <>
        {header}
        {status !== "loading" && (
          <NoDynasty icon={History} description="Start a dynasty to see its seasons on a timeline." />
        )}
      </>
    );
  }

  const season = seasons?.find((s) => s.seasonId === selected) ?? null;

  return (
    <>
      {header}
      {error && (
        <p role="alert" className="text-sm text-muted-foreground">
          {error}
        </p>
      )}
      {!seasons && !error && <p className="text-sm text-muted-foreground">Loading…</p>}
      {seasons && seasons.length === 0 && (
        <p className="text-sm text-muted-foreground">The dynasty has no coach yet, so there is nothing to show.</p>
      )}
      {seasons && seasons.length > 0 && (
        <div className="space-y-6">
          <fieldset className="flex flex-wrap items-center gap-2">
            <legend className="sr-only">Show on the timeline</legend>
            <span aria-hidden className="mr-1 text-sm text-muted-foreground">
              Show:
            </span>
            {EVENT_KINDS.map(({ kind, label }) => {
              const on = shown.includes(kind);
              const Icon = KIND_ICONS[kind];
              return (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setShown(on ? shown.filter((k) => k !== kind) : [...shown, kind])}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    on ? "border-primary bg-primary/15 text-foreground" : "text-muted-foreground hover:bg-accent/40",
                  )}
                >
                  <Icon className="size-3.5" />
                  {label}
                </button>
              );
            })}
          </fieldset>
          <Track seasons={seasons} shown={shown} selected={selected} onSelect={setSelected} />
          {season && <SeasonDetails season={season} shown={shown} />}
        </div>
      )}
    </>
  );
}

/** The seasons in a row, oldest first, each a button; Left and Right move between them. */
function Track({
  seasons,
  shown,
  selected,
  onSelect,
}: {
  seasons: TimelineSeason[];
  shown: EventKind[];
  selected: number | null;
  onSelect: (seasonId: number) => void;
}) {
  const buttons = useRef(new Map<number, HTMLButtonElement>());

  // Keep the picked season in view, such as the latest one in a long dynasty.
  useEffect(() => {
    if (selected !== null) buttons.current.get(selected)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [selected]);

  function onKeyDown(e: KeyboardEvent) {
    const i = seasons.findIndex((s) => s.seasonId === selected);
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -i, End: seasons.length - 1 - i }[e.key];
    if (step === undefined || i < 0) return;
    e.preventDefault();
    const next = seasons[Math.min(seasons.length - 1, Math.max(0, i + step))];
    onSelect(next.seasonId);
    buttons.current.get(next.seasonId)?.focus();
  }

  return (
    <div className="relative overflow-x-auto rounded-xl border bg-card px-4 pt-4 pb-3">
      <ol aria-label="Seasons" className="relative flex min-w-max gap-2" onKeyDown={onKeyDown}>
        {/* The timeline's axis, through every season's dot. */}
        <span aria-hidden className="absolute inset-x-0 top-[4.25rem] h-0.5 bg-border" />
        {seasons.map((season, i) => (
          <SeasonColumn
            key={season.seasonId}
            season={season}
            shown={shown}
            selected={season.seasonId === selected}
            newStretch={i > 0 && seasons[i - 1].stretch !== season.stretch}
            onSelect={() => onSelect(season.seasonId)}
            buttonRef={(el) => {
              if (el) buttons.current.set(season.seasonId, el);
              else buttons.current.delete(season.seasonId);
            }}
          />
        ))}
      </ol>
    </div>
  );
}

function SeasonColumn({
  season,
  shown,
  selected,
  newStretch,
  onSelect,
  buttonRef,
}: {
  season: TimelineSeason;
  shown: EventKind[];
  selected: boolean;
  newStretch: boolean;
  onSelect: () => void;
  buttonRef: (el: HTMLButtonElement | null) => void;
}) {
  const colors = useBannerColors(season.team?.schoolName ?? null);
  const events = season.events.filter((e) => shown.includes(e.kind));
  const major = events.some((e) => e.major);
  const school = season.team ? (season.team.abbreviation ?? season.team.schoolName) : "No team";
  const summary = [
    season.team?.schoolName ?? "No team",
    season.record && `${season.record.wins}–${season.record.losses}`,
    season.finalRank != null && `final rank No. ${season.finalRank}`,
    season.nationalTitle && "national champions",
    season.conferenceTitle && "conference champions",
    events.length > 0 && `${events.length} ${events.length === 1 ? "moment" : "moments"}`,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <li className={cn("relative", newStretch && "ml-3 border-l-2 border-dashed border-border pl-5")}>
      <button
        ref={buttonRef}
        type="button"
        aria-pressed={selected}
        aria-label={`${season.year}: ${summary}`}
        tabIndex={selected ? 0 : -1}
        onClick={onSelect}
        className={cn(
          "group flex w-28 flex-col items-center gap-1.5 rounded-lg px-2 pt-1 pb-2 text-center transition-colors outline-none hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50",
          selected && "bg-accent/50 ring-1 ring-primary",
        )}
      >
        <span aria-hidden className="font-brand text-xl leading-none font-black italic">
          {season.year}
        </span>
        <span
          aria-hidden
          className="max-w-full truncate rounded px-1.5 py-0.5 text-[11px] font-bold tracking-wider text-white uppercase"
          style={{ backgroundColor: season.team ? colors.background : "transparent" }}
        >
          {season.team ? school : <span className="text-muted-foreground">{school}</span>}
        </span>
        {/* The dot on the axis: larger, in the school's stripe color, for a season with a big moment. */}
        <span
          aria-hidden
          className={cn(
            "relative z-10 mt-1 rounded-full border-2 border-card",
            major ? "size-5" : "size-3.5",
            !season.team && "bg-muted-foreground/40",
          )}
          style={season.team ? { backgroundColor: major ? colors.stripe : colors.background } : undefined}
        />
        <span aria-hidden className="text-sm font-semibold tabular-nums">
          {season.record ? `${season.record.wins}–${season.record.losses}` : "—"}
        </span>
        <span aria-hidden className="flex h-5 items-center gap-1 text-xs text-muted-foreground">
          {season.finalRank != null && <span className="font-semibold text-foreground">No. {season.finalRank}</span>}
          {season.nationalTitle && shown.includes("title") && <Crown className="size-4 text-brand" />}
          {season.conferenceTitle && shown.includes("title") && <Trophy className="size-4 text-brand" />}
        </span>
        <span aria-hidden className="flex min-h-2 flex-wrap justify-center gap-0.5">
          {/* Major moments first; at most eight dots, then a count. */}
          {[...events.filter((e) => e.major), ...events.filter((e) => !e.major)].slice(0, 8).map((e, i) => (
            <span
              key={i}
              className={cn("size-1.5 rounded-full", e.major ? "bg-primary" : "bg-muted-foreground/50")}
            />
          ))}
          {events.length > 8 && (
            <span className="text-[10px] leading-[0.375rem] text-muted-foreground">+{events.length - 8}</span>
          )}
        </span>
      </button>
    </li>
  );
}

function SeasonDetails({ season, shown }: { season: TimelineSeason; shown: EventKind[] }) {
  const events = season.events.filter((e) => shown.includes(e.kind));
  const hidden = season.events.length - events.length;
  const streak = streakText(season.schedule);
  const facts = [
    season.record && `${season.record.wins}–${season.record.losses}`,
    season.finalRank === null ? "Unranked at the end" : season.finalRank !== undefined && `Final rank No. ${season.finalRank}`,
    streak,
  ].filter(Boolean);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-brand text-2xl font-black uppercase italic">
          <h2>
            {season.year} · {season.team?.schoolName ?? "No team"}
          </h2>
        </CardTitle>
        {facts.length > 0 && <CardDescription>{facts.join(" · ")}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-5">
        {season.team && season.schedule.weeks.some((w) => w.game) ? (
          <SeasonStoryStrip schedule={season.schedule} />
        ) : (
          <p className="text-sm text-muted-foreground">
            {season.team ? "No games recorded this season." : `The coach had no job in ${season.year}.`}
          </p>
        )}
        {events.length > 0 ? (
          <ul aria-label={`${season.year} moments`} className="space-y-2">
            {events.map((e, i) => (
              <EventItem key={i} event={e} />
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing to show for this season with these choices.</p>
        )}
        {hidden > 0 && (
          <p className="text-xs text-muted-foreground">
            {hidden} more {hidden === 1 ? "moment is" : "moments are"} hidden by the choices above.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function EventItem({ event }: { event: TimelineEvent }) {
  const Icon = KIND_ICONS[event.kind];
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span
        aria-hidden
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full",
          event.major ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
        )}
      >
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn(event.major && "font-semibold")}>{event.title}</span>
        {event.detail && <span className="block text-xs text-muted-foreground">{event.detail}</span>}
      </span>
      {event.gameId !== null && (
        <Button asChild size="sm" variant="outline">
          <Link to={`/games/${event.gameId}`}>Open game</Link>
        </Button>
      )}
    </li>
  );
}
