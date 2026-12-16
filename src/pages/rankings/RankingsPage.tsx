import { useCallback, useEffect, useMemo, useState } from "react";
import { ListOrdered, Settings2 } from "lucide-react";

import { ImportButton } from "@/components/ImportButton";
import { NoDynasty } from "@/components/NoDynasty";
import { PageHeader } from "@/components/PageHeader";
import { ScreenshotReader } from "@/components/ScreenshotReader";
import { SeasonPicker } from "@/components/SeasonPicker";
import { useTeamsByConference } from "@/components/TeamSelect";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/input";
import { useSeasons } from "@/hooks/useSeasons";
import { pollLabel } from "@/lib/format";
import { clearTeamRank, getBracket, getRankings, saveTeamRank } from "@/services/rankings";
import { readRankingsScreenshots } from "@/services/recognition";
import { getSeasonCalendar, listTeams } from "@/services/schedule";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { Team } from "@/types/dynasty";
import type { Bracket, Poll, RankMoment, SeasonRankings } from "@/types/rankings";
import type { RecognizedRankings } from "@/types/recognition";
import type { CalendarWeek } from "@/types/schedule";

import { PlayoffSection } from "./PlayoffSection";
import { PollSettings } from "./PollSettings";
import { RankByWeek } from "./RankByWeek";
import { RankingsImport, RankingsReadSummary } from "./RankingsImport";
import { Top25Card } from "./Top25Card";

export function RankingsPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const { seasons, seasonId, setSeasonId, error: seasonsError } = useSeasons(dynastyId, active?.seasonCount ?? 0);

  const [rankings, setRankings] = useState<SeasonRankings | null>(null);
  const [bracket, setBracket] = useState<Bracket | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [calendar, setCalendar] = useState<CalendarWeek[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  /** Polls and the bracket read from screenshots, waiting for review; `key` starts the review afresh on each read. */
  const [read, setRead] = useState<{ key: number; rankings: RecognizedRankings } | null>(null);

  useEffect(() => {
    if (dynastyId === null) return;
    Promise.all([listTeams(dynastyId), getSeasonCalendar()])
      .then(([teams, calendar]) => {
        setTeams(teams.filter((t) => !t.fcs));
        setCalendar(calendar);
      })
      .catch((e: Error) => setError(e.message));
  }, [dynastyId]);

  const load = useCallback(async (id: number) => {
    try {
      const [rankings, bracket] = await Promise.all([getRankings(id), getBracket(id)]);
      setRankings(rankings);
      setBracket(bracket);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    setRead(null);
    if (seasonId !== null) void load(seasonId);
  }, [seasonId, load]);

  const groups = useTeamsByConference(teams);

  if (!active) {
    return (
      <>
        <PageHeader title="Rankings" description="Polls, Top 25s, and the playoff bracket." />
        {dynastyStatus !== "loading" && (
          <NoDynasty icon={ListOrdered} description="Start a dynasty to record polls and the playoff." />
        )}
      </>
    );
  }

  const noPolls = rankings !== null && rankings.polls.length === 0;

  return (
    <>
      <PageHeader
        title="Rankings"
        description={
          rankings ? `${rankings.season.year} · Polls, Top 25s, and the playoff bracket` : "Polls, Top 25s, and the playoff bracket."
        }
        actions={
          rankings && (
            <>
              {!showSettings && !noPolls && (
                <Button variant="outline" onClick={() => setShowSettings(true)}>
                  <Settings2 />
                  Poll settings
                </Button>
              )}
              <ImportButton open={importOpen} onClick={() => setImportOpen(!importOpen)} />
            </>
          )
        }
      />
      <SeasonPicker seasons={seasons} seasonId={seasonId} onChange={setSeasonId} />

      {(error ?? seasonsError) && (
        <p role="alert" className="mb-4 text-sm text-muted-foreground">
          {error ?? seasonsError}
        </p>
      )}

      {rankings && bracket && (
        <div className="space-y-6">
          <ScreenshotReader
            key={rankings.season.id}
            open={importOpen}
            onOpenChange={setImportOpen}
            description="Add screenshots of the game's Top 25 screens: the Media or Coaches poll table (scroll down and add the rest), the End of Season Recap's Final Top 25, or its CFP Bracket. Ranks, teams, points and first-place votes are read from the polls; seeds, CFP ranks and scores from the bracket. Check them below, then save; nothing is saved until you do. Screenshots are read on this computer and never kept."
            read={(files) => readRankingsScreenshots(rankings.season.id, files)}
            onRead={(result) => setRead({ key: Date.now(), rankings: result })}
            summary={(result) => <RankingsReadSummary read={result} />}
          />
          {read && (
            <RankingsImport
              key={read.key}
              read={read.rankings}
              rankings={rankings}
              groups={groups}
              calendar={calendar}
              onRankings={setRankings}
              onBracket={setBracket}
            />
          )}
          {(showSettings || noPolls) && (
            <PollSettings
              dynastyId={active.dynasty.id}
              polls={rankings.polls}
              onCancel={noPolls ? undefined : () => setShowSettings(false)}
              onSaved={() => {
                setShowSettings(false);
                void load(rankings.season.id);
              }}
            />
          )}

          {rankings.polls.length > 0 && (
            <>
              {rankings.team && <TeamRanksCard rankings={rankings} onChanged={setRankings} />}
              {rankings.team && <RankByWeek rankings={rankings} calendar={calendar} />}
              <Top25Card rankings={rankings} groups={groups} calendar={calendar} onChanged={setRankings} />
            </>
          )}

          <PlayoffSection
            seasonId={rankings.season.id}
            bracket={bracket}
            rankings={rankings}
            teams={teams}
            groups={groups}
            onChanged={setBracket}
          />
        </div>
      )}
    </>
  );
}

const NOT_RECORDED = "";
const UNRANKED = "unranked";

/** The coach's team's preseason and final rank in each poll the dynasty keeps. */
function TeamRanksCard({
  rankings,
  onChanged,
}: {
  rankings: SeasonRankings;
  onChanged: (rankings: SeasonRankings) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const teamName = rankings.team?.schoolName ?? "";
  const value = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rankings.teamRanks) map.set(`${r.poll}-${r.moment}`, r.rank === null ? UNRANKED : String(r.rank));
    return (poll: Poll, moment: RankMoment) => map.get(`${poll}-${moment}`) ?? NOT_RECORDED;
  }, [rankings.teamRanks]);

  async function change(poll: Poll, moment: RankMoment, next: string) {
    setError(null);
    try {
      const id = rankings.season.id;
      onChanged(
        next === NOT_RECORDED
          ? await clearTeamRank(id, poll, moment)
          : await saveTeamRank(id, poll, moment, next === UNRANKED ? null : Number(next)),
      );
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{teamName}'s rank</CardTitle>
        <CardDescription>Where {teamName} started and finished the season. Leave either one blank.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <table className="text-sm">
          <caption className="sr-only">{teamName}'s rank</caption>
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="pr-6 pb-2 font-medium">Poll</th>
              <th scope="col" className="pr-4 pb-2 font-medium">Preseason</th>
              <th scope="col" className="pb-2 font-medium">Final</th>
            </tr>
          </thead>
          <tbody>
            {rankings.polls.map(({ poll }) => (
              <tr key={poll}>
                <th scope="row" className="py-1 pr-6 text-left font-medium">
                  {pollLabel(poll)}
                </th>
                {(["preseason", "final"] as const).map((moment) => (
                  <td key={moment} className="py-1 pr-4">
                    <NativeSelect
                      className="w-36"
                      aria-label={`${pollLabel(poll)} ${moment} rank`}
                      value={value(poll, moment)}
                      onChange={(e) => void change(poll, moment, e.target.value)}
                    >
                      <option value={NOT_RECORDED}>Not recorded</option>
                      <option value={UNRANKED}>Unranked</option>
                      {Array.from({ length: 25 }, (_, i) => (
                        <option key={i + 1} value={i + 1}>
                          No. {i + 1}
                        </option>
                      ))}
                    </NativeSelect>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
