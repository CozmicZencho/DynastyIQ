import { useId, useMemo, useState } from "react";
import { TriangleAlert } from "lucide-react";

import { summaryText } from "@/components/ScreenshotReader";
import { TeamSelect } from "@/components/TeamSelect";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label, NativeSelect } from "@/components/ui/input";
import { confidenceText, isFairlySure, LOW_CONFIDENCE } from "@/lib/confidence";
import { pollLabel } from "@/lib/format";
import { READ_CLASSES } from "@/lib/readMarks";
import { cn } from "@/lib/utils";
import { saveImportedBracket, saveImportedPoll } from "@/services/rankings";
import type { Team } from "@/types/dynasty";
import type { Bracket, BracketImport, PlayoffRound, Poll, PollEntry, SeasonRankings } from "@/types/rankings";
import type { RecognizedBracket, RecognizedPoll, RecognizedRankings } from "@/types/recognition";
import type { CalendarWeek } from "@/types/schedule";

const POLLS: Poll[] = ["ap", "coaches", "cfp"];
/** The week select's value for the final poll. */
const FINAL = "final";
const ROUND_LABELS: Record<PlayoffRound, string> = {
  first_round: "First round",
  quarterfinal: "Quarterfinal",
  semifinal: "Semifinal",
  championship: "National championship",
};

/** The marks on a value read from a screenshot: gold, dashed when fairly sure, solid amber when to check. */
function marks(confidence: number | null | undefined, flagged: boolean) {
  return {
    "data-read": "",
    "data-unsure": !flagged && isFairlySure(confidence) ? "" : undefined,
    "data-flagged": flagged || (confidence != null && confidence < LOW_CONFIDENCE) ? "" : undefined,
    title: confidenceText(confidence),
    className: cn(READ_CLASSES, "h-8"),
  };
}

function Notes({ notes }: { notes: string[] }) {
  if (notes.length === 0) return null;
  return (
    <ul className="grid gap-1 text-sm text-warning">
      {notes.map((note, i) => (
        <li key={i} className="flex gap-2">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {note}
        </li>
      ))}
    </ul>
  );
}

/** Each poll and the bracket read from screenshots, to check and save one at a time. */
export function RankingsImport({
  read,
  rankings,
  groups,
  calendar,
  onRankings,
  onBracket,
}: {
  read: RecognizedRankings;
  rankings: SeasonRankings;
  groups: [string, Team[]][];
  calendar: CalendarWeek[];
  onRankings: (rankings: SeasonRankings) => void;
  onBracket: (bracket: Bracket) => void;
}) {
  return (
    <>
      {read.polls.map((poll, i) => (
        <PollReview
          key={i}
          read={poll}
          rankings={rankings}
          groups={groups}
          calendar={calendar}
          onSaved={onRankings}
        />
      ))}
      {read.bracket && (
        <BracketReview read={read.bracket} seasonId={rankings.season.id} groups={groups} onSaved={onBracket} />
      )}
    </>
  );
}

/** One poll read from screenshots: choose the poll and week, check the teams, and save it as a Top 25. */
function PollReview({
  read,
  rankings,
  groups,
  calendar,
  onSaved,
}: {
  read: RecognizedPoll;
  rankings: SeasonRankings;
  groups: [string, Team[]][];
  calendar: CalendarWeek[];
  onSaved: (rankings: SeasonRankings) => void;
}) {
  // The grid names no poll; its order is the Media poll's, which the app calls the AP poll.
  const [poll, setPoll] = useState<Poll>(read.poll ?? "ap");
  const [week, setWeek] = useState(read.isFinal ? FINAL : "");
  const [teams, setTeams] = useState(() => read.entries.map((e) => (e.teamId === null ? "" : String(e.teamId))));
  const [fillRanks, setFillRanks] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const id = useId();

  const title = read.layout === "grid" ? "Top 25 read" : `${read.poll ? pollLabel(read.poll) : "Poll"} read`;
  const tracked = rankings.polls.find((p) => p.poll === poll);
  const turnsOn = !tracked
    ? `Saving turns on the ${pollLabel(poll)} for this dynasty.`
    : week === FINAL && !tracked.finalTop25
      ? `Saving turns on recording the full final ${pollLabel(poll)} Top 25.`
      : null;
  const weekName = week === FINAL ? "final" : (calendar.find((w) => String(w.week) === week)?.label ?? `Week ${week}`);

  async function save() {
    setError(null);
    setNotice(null);
    const entries: PollEntry[] = [];
    for (const [i, entry] of read.entries.entries()) {
      if (!teams[i] || entry.rank === null) continue;
      entries.push({
        rank: entry.rank,
        teamId: Number(teams[i]),
        points: entry.points,
        firstPlaceVotes: entry.firstPlaceVotes,
      });
    }
    setSaving(true);
    try {
      const saved = await saveImportedPoll(
        rankings.season.id,
        poll,
        week === FINAL ? null : Number(week),
        entries,
        week !== FINAL && fillRanks,
      );
      onSaved(saved.rankings);
      const ranked = saved.rankedGameIds.length > 0 ? ` Set the ranks of your ${weekName} game.` : "";
      setNotice(`Saved ${entries.length} teams as the ${pollLabel(poll)} ${weekName} Top 25.${ranked}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const hasPoints = read.entries.some((e) => e.points !== null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>
          Choose the poll and the week it is, check each team, then save. The screen doesn't show the week
          {read.isFinal ? " (this one is the end-of-season recap, so it is the final poll)" : ""}. Records and last
          week's ranks are shown to help you check; they aren't saved.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <div className="grid gap-2">
            <Label htmlFor={`${id}-poll`}>Poll shown</Label>
            <NativeSelect
              id={`${id}-poll`}
              className="w-44"
              value={poll}
              onChange={(e) => setPoll(e.target.value as Poll)}
            >
              {POLLS.map((p) => (
                <option key={p} value={p}>
                  {pollLabel(p)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-week`}>Week shown</Label>
            <NativeSelect
              id={`${id}-week`}
              className="w-64"
              value={week}
              onChange={(e) => setWeek(e.target.value)}
            >
              <option value="">Choose the week</option>
              {calendar.map((w) => (
                <option key={w.week} value={w.week}>
                  {w.label}
                </option>
              ))}
              <option value={FINAL}>Final</option>
            </NativeSelect>
          </div>
          {week !== "" && week !== FINAL && (
            <label className="flex items-center gap-2 pb-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={fillRanks}
                onChange={(e) => setFillRanks(e.target.checked)}
              />
              Set the ranks of your game that week from this poll, if none are entered
            </label>
          )}
        </div>

        <Notes notes={read.issues} />

        <div className="overflow-x-auto">
          <table className="text-sm">
            <caption className="sr-only">{title}</caption>
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="pr-3 pb-2 font-medium">
                  Rank
                </th>
                <th scope="col" className="pr-3 pb-2 font-medium">
                  Team
                </th>
                {hasPoints && (
                  <>
                    <th scope="col" className="pr-3 pb-2 text-right font-medium">
                      Points
                    </th>
                    <th scope="col" className="pr-3 pb-2 text-right font-medium">
                      1st-place votes
                    </th>
                    <th scope="col" className="pr-3 pb-2 text-right font-medium">
                      Last week
                    </th>
                  </>
                )}
                <th scope="col" className="pr-3 pb-2 font-medium">
                  Record
                </th>
                <th scope="col" className="pb-2 font-medium">
                  <span className="sr-only">Notes</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {read.entries.map((entry, i) => {
                const label = entry.rank === null ? `Row ${i + 1}` : `Rank ${entry.rank}`;
                return (
                  <tr key={i} className="align-top">
                    <td
                      className={cn(
                        "py-1 pr-3 pt-2.5 tabular-nums",
                        isFairlySure(entry.confidence.rank) && "underline decoration-warning decoration-dashed",
                      )}
                      title={confidenceText(entry.confidence.rank)}
                    >
                      {entry.rank ?? "?"}
                    </td>
                    <td className="py-1 pr-3">
                      <TeamSelect
                        groups={groups}
                        aria-label={`${label} team`}
                        emptyLabel={entry.name ? `Choose (screen says ${entry.name})` : "Leave empty"}
                        value={teams[i]}
                        onChange={(e) => setTeams((all) => all.map((t, j) => (j === i ? e.target.value : t)))}
                        {...marks(entry.confidence.name, entry.teamId === null)}
                      />
                    </td>
                    {hasPoints && (
                      <>
                        <td
                          className={cn(
                            "py-1 pr-3 pt-2.5 text-right tabular-nums",
                            entry.confidence.points != null &&
                              entry.confidence.points < LOW_CONFIDENCE &&
                              "text-warning",
                          )}
                          title={confidenceText(entry.confidence.points)}
                        >
                          {entry.points?.toLocaleString() ?? "—"}
                        </td>
                        <td className="py-1 pr-3 pt-2.5 text-right tabular-nums">{entry.firstPlaceVotes ?? ""}</td>
                        <td className="py-1 pr-3 pt-2.5 text-right tabular-nums text-muted-foreground">
                          {entry.lastWeek ?? ""}
                        </td>
                      </>
                    )}
                    <td className="py-1 pr-3 pt-2.5 tabular-nums text-muted-foreground">{entry.record ?? ""}</td>
                    <td className="py-1 pt-2.5 text-warning">{entry.issues.join(" ")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {turnsOn && <p className="text-sm text-muted-foreground">{turnsOn}</p>}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {notice && !error && (
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
        )}
        <Button disabled={saving || week === ""} onClick={() => void save()}>
          Save {pollLabel(poll)} Top 25
        </Button>
      </CardContent>
    </Card>
  );
}

/** The bracket read from the CFP Bracket screen: check the seeded teams, then save it over the season's bracket. */
function BracketReview({
  read,
  seasonId,
  groups,
  onSaved,
}: {
  read: RecognizedBracket;
  seasonId: number;
  groups: [string, Team[]][];
  onSaved: (bracket: Bracket) => void;
}) {
  const [teams, setTeams] = useState(() => read.seeds.map((s) => (s.teamId === null ? "" : String(s.teamId))));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const bySeed = useMemo(() => new Map(read.seeds.map((s, i) => [s.seed, i])), [read.seeds]);
  const teamOf = (seed: number) => {
    const i = bySeed.get(seed);
    return i === undefined || !teams[i] ? null : Number(teams[i]);
  };
  const nameOf = (seed: number) => {
    const i = bySeed.get(seed);
    return i === undefined ? `Seed ${seed}` : read.seeds[i].name;
  };

  async function save() {
    setError(null);
    setNotice(null);
    const input: BracketImport = {
      seeds: read.seeds.flatMap((s) => {
        const teamId = teamOf(s.seed);
        return teamId === null ? [] : [{ seed: s.seed, teamId }];
      }),
      results: read.games.flatMap((g) => {
        const winner = g.winnerSeed === null ? null : teamOf(g.winnerSeed);
        if (winner === null || g.teams.some((t) => teamOf(t.seed) === null)) return [];
        const won = g.teams.find((t) => t.seed === g.winnerSeed);
        const lost = g.teams.find((t) => t.seed !== g.winnerSeed);
        const scored = won?.score != null && lost?.score != null && won.score > lost.score;
        return [
          {
            round: g.round,
            slot: g.slot,
            winnerTeamId: winner,
            winnerScore: scored ? won.score : null,
            loserScore: scored ? lost.score : null,
          },
        ];
      }),
      ranks: read.seeds.flatMap((s) => {
        const teamId = teamOf(s.seed);
        return teamId === null || s.rank === null ? [] : [{ teamId, rank: s.rank }];
      }),
    };
    setSaving(true);
    try {
      onSaved(await saveImportedBracket(seasonId, input));
      setNotice(`Saved the bracket: ${input.seeds.length} seeds and ${input.results.length} results.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Playoff bracket read</CardTitle>
        <CardDescription>
          Check the seeded teams, then save. Saving replaces this season's bracket; your own playoff games are linked
          to it and get each team's CFP rank if none is entered.
          {read.champion ? ` The banner names ${read.champion} the national champion.` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Notes notes={read.issues} />
        <div className="grid gap-6 lg:grid-cols-2">
          <table className="text-sm">
            <caption className="mb-2 text-left text-xs font-medium text-muted-foreground">Seeds</caption>
            <thead className="sr-only">
              <tr>
                <th scope="col">Seed</th>
                <th scope="col">Team</th>
                <th scope="col">CFP rank</th>
              </tr>
            </thead>
            <tbody>
              {read.seeds.map((s, i) => (
                <tr key={s.seed}>
                  <td
                    className={cn(
                      "w-8 py-1 pr-2 text-right tabular-nums",
                      isFairlySure(s.confidence.seed) && "underline decoration-warning decoration-dashed",
                    )}
                    title={confidenceText(s.confidence.seed)}
                  >
                    {s.seed}
                  </td>
                  <td className="py-1 pr-3">
                    <TeamSelect
                      groups={groups}
                      aria-label={`Seed ${s.seed} team`}
                      emptyLabel={`Choose (screen says ${s.name})`}
                      value={teams[i]}
                      onChange={(e) => setTeams((all) => all.map((t, j) => (j === i ? e.target.value : t)))}
                      {...marks(s.confidence.name, s.teamId === null)}
                    />
                  </td>
                  <td className="py-1 text-muted-foreground">
                    {s.rank !== null && `No. ${s.rank}`}
                    {s.automatic && " · auto bid"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul aria-label="Games read" className="grid content-start gap-1 text-sm">
            {read.games.map((g) => (
              <li key={`${g.round}-${g.slot}`}>
                <span className="text-muted-foreground">
                  {ROUND_LABELS[g.round]}
                  {g.round !== "championship" && ` ${g.slot}`}:
                </span>{" "}
                {g.teams.map((t, i) => (
                  <span key={t.seed} className={cn(t.seed === g.winnerSeed && "font-medium")}>
                    {i > 0 && " – "}
                    {t.seed} {nameOf(t.seed)} {t.score ?? "?"}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {notice && !error && (
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
        )}
        <Button disabled={saving} onClick={() => void save()}>
          Save bracket
        </Button>
      </CardContent>
    </Card>
  );
}

/** What the reader found, under the drop area. */
export function RankingsReadSummary({ read }: { read: RecognizedRankings }) {
  const parts = [
    ...read.polls.map(
      (p) => `${p.layout === "grid" ? "the Top 25" : p.poll ? `the ${pollLabel(p.poll)}` : "a poll"} (${p.entries.length} teams)`,
    ),
    ...(read.bracket ? ["the playoff bracket"] : []),
  ];
  return (
    <div className="grid gap-3 text-sm">
      <ul aria-label="Screenshots read" className="grid gap-1">
        {read.screens.map((screen, i) => (
          <li key={`${i}-${screen.name}`} className="flex flex-wrap gap-x-2">
            <span className="font-medium">{screen.name}:</span>
            <span className={cn(screen.problem && "text-warning")}>{screen.problem ?? "Read"}</span>
            {!screen.problem && screen.summary && (
              <span className="text-muted-foreground">· {summaryText(screen.summary)}</span>
            )}
          </li>
        ))}
      </ul>
      <p>
        {parts.length === 0 ? "No Top 25 or bracket was read." : `Read ${parts.join(", ")}. Check below, then save.`}
      </p>
    </div>
  );
}
