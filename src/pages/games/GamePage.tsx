import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, TriangleAlert } from "lucide-react";

import { ImportButton } from "@/components/ImportButton";
import { PageHeader } from "@/components/PageHeader";
import { AlertDialog } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { useFormErrors } from "@/hooks/useFormErrors";
import { momentMessage, newMoments } from "@/lib/moments";
import { confidenceText, isFairlySure, lowest } from "@/lib/confidence";
import {
  BOX_SCORE_ROWS,
  isCalculated,
  parseRows,
  rowForKey,
  rowText,
  STAT_ROWS,
  type StatValues,
} from "@/lib/statFormats";
import { getGame, getGameMoments, saveBoxScores, saveGameScore } from "@/services/games";
import { logger } from "@/services/logger";
import { recordScreenshotImports } from "@/services/recognition";
import { CommandError } from "@/services/tauri";
import { useCornerStore } from "@/stores/cornerStore";
import type { GamePage as Game, PeriodScore, StatCheck, TeamGameStats } from "@/types/games";
import type { GameMoment } from "@/types/moments";
import type { RecognitionIssue, RecognizedGame } from "@/types/recognition";
import { locationPrefix, opponentName, ResultCell } from "@/pages/schedule/gameParts";

import { PlayerStatsCard } from "./PlayerStats";
import { ReadScreenshotsCard } from "./ReadScreenshots";
import { READ_CLASSES } from "@/lib/readMarks";

/** Values read from screenshots; `round` counts reads, so each read starts the forms afresh. */
type Read = { result: RecognizedGame; round: number };

export function GamePage() {
  const gameId = Number(useParams().gameId);
  const [page, setPage] = useState<Game | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [read, setRead] = useState<Read | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  // The records and career highs the game held before the latest save; null until known.
  const moments = useRef<GameMoment[] | null>(null);

  useEffect(() => {
    setPage(null);
    setError(null);
    setRead(null);
    setImportOpen(false);
    moments.current = null;
    let current = true;
    getGame(gameId)
      .then(setPage)
      .catch((e: Error) => setError(e.message));
    getGameMoments(gameId)
      .then((m) => {
        if (current) moments.current = m;
      })
      .catch((e: Error) => logger.warn(`Could not look up the game's records: ${e.message}`));
    return () => {
      current = false;
    };
  }, [gameId]);

  /** After a save: shows a corner message for each record or career high the game didn't hold before. */
  const onSaved = useCallback(
    (saved: Game) => {
      setPage(saved);
      getGameMoments(gameId)
        .then((after) => {
          const before = moments.current;
          moments.current = after;
          if (!before) return;
          useCornerStore.getState().show(newMoments(before, after).map(momentMessage));
        })
        .catch((e: Error) => logger.warn(`Could not look up the game's records: ${e.message}`));
    },
    [gameId],
  );

  const back = (
    <Button asChild variant="outline">
      <Link to="/schedule">
        <ArrowLeft />
        Schedule
      </Link>
    </Button>
  );

  if (!page) {
    return (
      <>
        <PageHeader title="Game" actions={back} />
        {error ? (
          <p role="alert" className="text-sm text-muted-foreground">
            {error}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )}
      </>
    );
  }

  const { game } = page;

  /** Keeps the fingerprints of the screenshots of one kind (box score or player screens) once their values are saved. */
  async function keepFingerprints(kind: "box_score" | "players") {
    const imports = (read?.result.screens ?? []).flatMap((s) =>
      s.screenType && !s.problem && s.imageHash && (s.screenType === "box_score") === (kind === "box_score")
        ? [{ imageHash: s.imageHash, screenType: s.screenType, teamShown: null }]
        : [],
    );
    if (imports.length === 0) return;
    try {
      await recordScreenshotImports(game.id, imports);
    } catch (e) {
      logger.warn(`Could not keep screenshot fingerprints: ${(e as Error).message}`);
    }
  }

  const teamName = game.teamRank ? `#${game.teamRank} ${page.team.schoolName}` : page.team.schoolName;
  const title = `${teamName} ${locationPrefix(game)} ${opponentName(game)}`;
  const description = [page.season.year, page.weekLabel, game.name, game.location === "neutral" ? "Neutral site" : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={
          <>
            <ImportButton open={importOpen} onClick={() => setImportOpen(!importOpen)} />
            {back}
          </>
        }
      />
      <div className="mb-6 flex items-center gap-3 text-sm">
        <ResultCell game={game} />
        {game.phase === "playoff" && <Badge>CFP</Badge>}
        {game.conferenceGame && <Badge variant="outline">Conf</Badge>}
      </div>
      {/* Keyed by game, so opening another game starts its forms afresh. */}
      <div key={game.id} className="grid gap-6">
        <ReadScreenshotsCard
          gameId={game.id}
          open={importOpen}
          onOpenChange={setImportOpen}
          onRead={(result) => setRead((r) => ({ result, round: (r?.round ?? 0) + 1 }))}
        />
        <ScoreCard
          key={`score-${read?.round ?? 0}`}
          page={page}
          read={read?.result ?? null}
          onSaved={onSaved}
          onSavedRead={() => void keepFingerprints("box_score")}
        />
        {page.checks.length > 0 && <ChecksCard page={page} />}
        <BoxScoreCard
          key={`box-${read?.round ?? 0}`}
          page={page}
          read={read?.result ?? null}
          onSaved={onSaved}
          onSavedRead={() => void keepFingerprints("box_score")}
        />
        <PlayerStatsCard
          key={`players-${read?.round ?? 0}`}
          page={page}
          read={read?.result ?? null}
          onSaved={onSaved}
          onSavedRead={() => void keepFingerprints("players")}
          onRosterChanged={async () => setPage(await getGame(gameId))}
        />
        {page.meetings.length > 0 && <MeetingsCard page={page} />}
      </div>
    </>
  );
}

const AREA_LABELS: Record<StatCheck["area"], string> = {
  box_score: "box score",
  passing: "passing",
  rushing: "rushing",
  receiving: "receiving",
};

/** Statistics that don't agree. They are saved as entered; this only asks for a second look. */
function ChecksCard({ page }: { page: Game }) {
  const count = page.checks.length;
  return (
    <Card className="border-warning/50">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TriangleAlert className="size-5 text-warning" />
          {count === 1 ? "1 thing to review" : `${count} things to review`}
        </CardTitle>
        <CardDescription>
          These statistics don't agree. Everything is saved as you entered it; check for a typing mistake. The game's
          own screens sometimes disagree, so a flag can stay.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul aria-label="To review" className="grid gap-1.5 text-sm">
          {page.checks.map((check) => (
            <li key={`${check.area}.${check.side}.${check.field}`}>
              <span className="font-medium">
                {check.side === "team" ? teamLabel(page) : opponentLabel(page)} {AREA_LABELS[check.area]}:
              </span>{" "}
              {check.message}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

/** Your other games against this opponent, each linking to its page. */
function MeetingsCard({ page }: { page: Game }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <CardTitle>Other games against {opponentLabel(page)}</CardTitle>
        <Link to={`/opponents/${page.game.opponent.id}`} className="text-sm text-muted-foreground hover:underline">
          Series and scouting report
        </Link>
      </CardHeader>
      <CardContent>
        <ul aria-label="Other meetings" className="divide-y text-sm">
          {page.meetings.map((m) => (
            <li key={m.game.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <Link to={`/games/${m.game.id}`} className="w-56 font-medium hover:underline">
                {m.year} · {m.weekLabel}
              </Link>
              <span className="w-56 text-muted-foreground">
                {m.team.id === page.team.id ? "" : `${m.team.schoolName} `}
                {locationPrefix(m.game)} {opponentName(m.game)}
                {m.game.name ? ` · ${m.game.name}` : ""}
              </span>
              <ResultCell game={m.game} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function teamLabel(page: Game) {
  return page.team.schoolName;
}

function opponentLabel(page: Game) {
  return page.game.opponent.fcs ? "FCS opponent" : page.game.opponent.schoolName;
}

function numberOrNull(text: string): number | null {
  return text.trim() === "" ? null : Number(text);
}

function periodTexts(periods: PeriodScore[], count: number): string[] {
  return Array.from({ length: count }, (_, i) => {
    const p = periods.find((s) => s.period === i + 1);
    return p ? String(p.points) : "";
  });
}

function periodLabel(index: number): string {
  if (index < 4) return `Q${index + 1}`;
  return index === 4 ? "OT" : `OT${index - 3}`;
}

const SCORE_FIELDS = [
  "teamScore",
  "opponentScore",
  "overtimePeriods",
  "teamPeriods",
  "opponentPeriods",
  "teamRank",
  "opponentRank",
];

interface CardProps {
  page: Game;
  /** Values read from screenshots, to fill the form with for review. */
  read: RecognizedGame | null;
  onSaved: (page: Game) => void;
  /** Called after a save that included values read from screenshots. */
  onSavedRead: () => void;
}

/** The form's starting values: what is saved, with anything read from screenshots on top. */
function initialScores(page: Game, read: RecognizedGame | null) {
  const box = read?.boxScore;
  const readPeriods = box && (box.teamPeriods.length > 0 || box.opponentPeriods.length > 0);
  const overtimes = readPeriods
    ? Math.min(8, Math.max(0, box.teamPeriods.length - 4, box.opponentPeriods.length - 4))
    : page.overtimePeriods;
  const texts = (points: (number | null)[]) => points.map((p) => (p == null ? "" : String(p)));
  const filled = new Set<string>();
  // How sure the reader was of each value it filled in, by field.
  const confidence = new Map<string, number>();
  const sure = (field: string, c: number | null | undefined) => c != null && confidence.set(field, c);
  const pick = (field: string, value: number | null | undefined, saved: number | null, c?: number | null) => {
    if (value == null) return saved?.toString() ?? "";
    filled.add(field);
    sure(field, c);
    return String(value);
  };
  const periods = (
    field: string,
    readPoints: (number | null)[] | undefined,
    saved: PeriodScore[],
    c: (number | null)[] = [],
  ) => {
    if (!readPoints || readPoints.length === 0) return periodTexts(saved, 4 + overtimes);
    readPoints.forEach((p, i) => {
      if (p == null) return;
      filled.add(`${field}.${i}`);
      sure(`${field}.${i}`, c[i]);
    });
    return texts(readPoints);
  };
  return {
    overtimes,
    teamScore: pick("teamScore", box?.teamScore, page.game.teamScore, box?.teamConfidence.score),
    opponentScore: pick("opponentScore", box?.opponentScore, page.game.opponentScore, box?.opponentConfidence.score),
    // A rank the screen didn't show keeps the saved one: the circle may just be cropped out.
    teamRank: pick("teamRank", box?.teamRank, page.game.teamRank),
    opponentRank: pick("opponentRank", box?.opponentRank, page.game.opponentRank),
    teamPeriods: readPeriods
      ? periods("teamPeriods", box.teamPeriods, page.teamPeriods, box.teamConfidence.periods)
      : periodTexts(page.teamPeriods, 4 + overtimes),
    opponentPeriods: readPeriods
      ? periods("opponentPeriods", box.opponentPeriods, page.opponentPeriods, box.opponentConfidence.periods)
      : periodTexts(page.opponentPeriods, 4 + overtimes),
    filled,
    confidence,
  };
}

function ScoreCard({ page, read, onSaved, onSavedRead }: CardProps) {
  const [initial] = useState(() => initialScores(page, read));
  const [overtimes, setOvertimes] = useState(initial.overtimes);
  const [teamScore, setTeamScore] = useState(initial.teamScore);
  const [opponentScore, setOpponentScore] = useState(initial.opponentScore);
  const [teamRank, setTeamRank] = useState(initial.teamRank);
  const [opponentRank, setOpponentRank] = useState(initial.opponentRank);
  const [teamPeriods, setTeamPeriods] = useState(initial.teamPeriods);
  const [opponentPeriods, setOpponentPeriods] = useState(initial.opponentPeriods);
  // Marks for values read from screenshots, until they are saved.
  const [reviewing, setReviewing] = useState(initial.filled.size > 0);
  const issues = reviewing ? (read?.issues ?? []).filter((i) => i.area === "score") : [];
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const { errors, formError, clear, show } = useFormErrors();
  const [mismatches, setMismatches] = useState<Mismatch[]>([]);
  const closeMismatches = useCallback(() => setMismatches([]), []);
  const count = 4 + overtimes;

  function resize(list: string[]) {
    return Array.from({ length: count }, (_, i) => list[i] ?? "");
  }

  function changeOvertimes(n: number) {
    setOvertimes(n);
    const size = (list: string[]) => Array.from({ length: 4 + n }, (_, i) => list[i] ?? "");
    setTeamPeriods(size);
    setOpponentPeriods(size);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    clear();
    setSaved(false);
    const all = [teamScore, opponentScore, ...resize(teamPeriods), ...resize(opponentPeriods)];
    if (all.some((t) => t.trim() !== "" && !/^\d+$/.test(t.trim()))) {
      show(new Error("Enter scores as whole numbers."), []);
      return;
    }
    if ([teamRank, opponentRank].some((t) => t.trim() !== "" && !/^\d+$/.test(t.trim()))) {
      show(new Error("Enter ranks as whole numbers from 1 to 25, or leave them empty for unranked."), []);
      return;
    }
    const found = quarterMismatches(sides);
    setMismatches(found);
    if (found.length > 0) return;
    setSaving(true);
    try {
      const result = await saveGameScore(page.game.id, {
        teamScore: numberOrNull(teamScore),
        opponentScore: numberOrNull(opponentScore),
        overtimePeriods: overtimes,
        teamPeriods: resize(teamPeriods).map(numberOrNull),
        opponentPeriods: resize(opponentPeriods).map(numberOrNull),
        teamRank: numberOrNull(teamRank),
        opponentRank: numberOrNull(opponentRank),
      });
      onSaved(result);
      setSaved(true);
      if (reviewing) {
        setReviewing(false);
        onSavedRead();
      }
    } catch (e) {
      show(e, SCORE_FIELDS);
    } finally {
      setSaving(false);
    }
  }

  const sides = [
    {
      name: teamLabel(page),
      periods: resize(teamPeriods),
      setPeriods: setTeamPeriods,
      score: teamScore,
      setScore: setTeamScore,
      scoreField: "teamScore",
      periodsField: "teamPeriods",
      rank: teamRank,
      setRank: setTeamRank,
      rankField: "teamRank",
      side: "team" as const,
    },
    {
      name: opponentLabel(page),
      periods: resize(opponentPeriods),
      setPeriods: setOpponentPeriods,
      score: opponentScore,
      setScore: setOpponentScore,
      scoreField: "opponentScore",
      periodsField: "opponentPeriods",
      rank: opponentRank,
      setRank: setOpponentRank,
      rankField: "opponentRank",
      side: "opponent" as const,
    },
  ];
  const mismatched = new Set(mismatches.map((m) => m.field));
  const isRead = (field: string) => (reviewing && initial.filled.has(field) ? "true" : undefined);
  const flaggedSide = (side: Side) => issues.some((i) => i.field !== "rank" && (i.side === side || i.side === null));
  const isFlagged = (side: Side) => (flaggedSide(side) ? "true" : undefined);
  const isRankFlagged = (side: Side) =>
    issues.some((i) => i.field === "rank" && i.side === side) ? "true" : undefined;
  /** A value the reader was only fairly sure of, unless its team is already flagged. */
  const isUnsure = (field: string, side: Side) =>
    reviewing && !flaggedSide(side) && isFairlySure(initial.confidence.get(field)) ? "true" : undefined;
  const sureText = (field: string) => (reviewing ? confidenceText(initial.confidence.get(field)) : undefined);
  const fieldErrors = SCORE_FIELDS.flatMap((f) => (errors[f] ? [errors[f]] : []));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Score</CardTitle>
        <CardDescription>
          The final score. Points by quarter are optional; fill in every quarter for a team, or none. Rank is each
          team's Top 25 rank going into the game; leave it empty for an unranked team.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate aria-label="Score" className="grid gap-4">
          <div className="overflow-x-auto">
            <table className="text-sm">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="pr-4 pb-2 text-left font-medium">
                    Team
                  </th>
                  <th scope="col" className="pr-3 pb-2 font-medium">
                    Rank
                  </th>
                  {Array.from({ length: count }, (_, i) => (
                    <th key={i} scope="col" className="px-1 pb-2 font-medium">
                      {periodLabel(i)}
                    </th>
                  ))}
                  <th scope="col" className="pb-2 pl-4 font-medium">
                    Final
                  </th>
                </tr>
              </thead>
              <tbody>
                {sides.map((side) => (
                  <tr key={side.scoreField}>
                    <th scope="row" className="py-1 pr-4 text-left font-medium whitespace-nowrap">
                      {side.name}
                    </th>
                    <td className="py-1 pr-3">
                      <Input
                        aria-label={`${side.name} rank`}
                        inputMode="numeric"
                        maxLength={2}
                        placeholder="#"
                        className={`w-12 text-center tabular-nums ${READ_CLASSES}`}
                        data-read={isRead(side.rankField)}
                        data-flagged={isRankFlagged(side.side)}
                        value={side.rank}
                        aria-invalid={Boolean(errors[side.rankField])}
                        onChange={(e) => side.setRank(e.target.value)}
                      />
                    </td>
                    {side.periods.map((text, i) => (
                      <td key={i} className="px-1 py-1">
                        <Input
                          aria-label={`${side.name} ${periodLabel(i)}`}
                          inputMode="numeric"
                          className={`w-14 text-center tabular-nums ${READ_CLASSES}`}
                          data-read={isRead(`${side.periodsField}.${i}`)}
                          data-flagged={isFlagged(side.side)}
                          data-unsure={isUnsure(`${side.periodsField}.${i}`, side.side)}
                          title={sureText(`${side.periodsField}.${i}`)}
                          value={text}
                          aria-invalid={Boolean(errors[side.periodsField]) || mismatched.has(side.periodsField)}
                          onChange={(e) => {
                            const value = e.target.value;
                            side.setPeriods((list) => {
                              const next = resize(list);
                              next[i] = value;
                              return next;
                            });
                          }}
                        />
                      </td>
                    ))}
                    <td className="py-1 pl-4">
                      <Input
                        aria-label={`${side.name} final score`}
                        inputMode="numeric"
                        className={`w-16 text-center font-semibold tabular-nums ${READ_CLASSES}`}
                        data-read={isRead(side.scoreField)}
                        data-flagged={isFlagged(side.side)}
                        data-unsure={isUnsure(side.scoreField, side.side)}
                        title={sureText(side.scoreField)}
                        value={side.score}
                        aria-invalid={Boolean(errors[side.scoreField]) || mismatched.has(side.periodsField)}
                        onChange={(e) => side.setScore(e.target.value)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center gap-3">
            <Label htmlFor="overtimes">Overtimes</Label>
            <NativeSelect
              id="overtimes"
              className="w-24"
              value={overtimes}
              onChange={(e) => changeOvertimes(Number(e.target.value))}
            >
              {Array.from({ length: 9 }, (_, n) => (
                <option key={n} value={n}>
                  {n === 0 ? "None" : n}
                </option>
              ))}
            </NativeSelect>
          </div>
          {issues.length > 0 && (
            <IssueList
              label="Score to check"
              issues={issues}
              names={{ team: teamLabel(page), opponent: opponentLabel(page) }}
            />
          )}
          {[...fieldErrors, ...(formError ? [formError] : [])].map((message) => (
            <p key={message} role="alert" className="text-sm text-destructive">
              {message}
            </p>
          ))}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={saving}>
              Save score
            </Button>
            {saved && <span className="text-sm text-muted-foreground">Saved.</span>}
          </div>
        </form>
        <AlertDialog
          open={mismatches.length > 0}
          title="The quarters don't add up to the final score"
          actionLabel="Fix scores"
          onClose={closeMismatches}
        >
          {mismatches.map((m) => (
            <p key={m.field}>
              <span className="font-medium">{m.name}:</span>{" "}
              <span className="tabular-nums">
                {m.points.join(" + ")} = {m.total}
              </span>
              , but the final score is <span className="tabular-nums">{m.final}</span>.
            </p>
          ))}
          <p className="text-muted-foreground">
            Nothing was saved. Correct the {overtimes > 0 ? "quarter, overtime," : "quarter"} or final scores, then save
            again.
          </p>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}

type Mismatch = { field: string; name: string; points: string[]; total: number; final: number };

/** Teams whose points by period are all filled in but don't add up to their final score. */
function quarterMismatches(
  sides: { name: string; periods: string[]; score: string; periodsField: string }[],
): Mismatch[] {
  return sides.flatMap((side) => {
    const points = side.periods.map((t) => t.trim());
    if (side.score.trim() === "" || points.some((t) => t === "")) return [];
    const total = points.reduce((sum, t) => sum + Number(t), 0);
    const final = Number(side.score.trim());
    return total === final ? [] : [{ field: side.periodsField, name: side.name, points, total, final }];
  });
}

type Side = "team" | "opponent";

function textsFor(stats: TeamGameStats | null): Record<string, string> {
  return Object.fromEntries(STAT_ROWS.map((row) => [row.label, rowText(row, stats)]));
}

/** The form's starting texts: what is saved, with rows read from screenshots on top. */
function initialTexts(page: Game, read: RecognizedGame | null) {
  const texts = { team: textsFor(page.teamStats), opponent: textsFor(page.opponentStats) };
  const filled = new Set<string>();
  const confidence = new Map<string, number>();
  const box = read?.boxScore;
  if (box) {
    for (const side of ["team", "opponent"] as const) {
      for (const row of STAT_ROWS) {
        const text = rowText(row, side === "team" ? box.team : box.opponent);
        if (text === "") continue;
        texts[side][row.label] = text;
        filled.add(`${side}:${row.label}`);
        const stats = (side === "team" ? box.teamConfidence : box.opponentConfidence).stats;
        const c = lowest(row.keys.map((k) => stats[k]));
        if (c != null) confidence.set(`${side}:${row.label}`, c);
      }
    }
  }
  return { texts, filled, confidence };
}

function BoxScoreCard({ page, read, onSaved, onSavedRead }: CardProps) {
  const [initial] = useState(() => initialTexts(page, read));
  const [texts, setTexts] = useState<Record<Side, Record<string, string>>>(initial.texts);
  const [reviewing, setReviewing] = useState(initial.filled.size > 0);
  const issues = reviewing ? (read?.issues ?? []).filter((i) => i.area === "box_score") : [];
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const parsed = { team: parseRows(texts.team), opponent: parseRows(texts.opponent) };
  // Rows a consistency check is about, with its message.
  const flagged = new Map<string, string>(
    page.checks
      .filter((c) => c.area === "box_score")
      .map((c) => [`${c.side}:${rowForKey(c.field)}`, c.message] as const),
  );
  // Values the screenshots didn't show clearly, or that disagree between them.
  for (const issue of issues) {
    const label = issue.field ? rowForKey(issue.field) : undefined;
    if (!label) continue;
    for (const side of issue.side ? [issue.side] : (["team", "opponent"] as const)) {
      const key = `${side}:${label}`;
      flagged.set(key, flagged.has(key) ? `${flagged.get(key)} ${issue.message}` : issue.message);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    setFormError(null);
    const rowErrors: Record<string, string> = {};
    for (const side of ["team", "opponent"] as const) {
      for (const [label, message] of Object.entries(parsed[side].errors)) rowErrors[`${side}:${label}`] = message;
    }
    setErrors(rowErrors);
    if (Object.keys(rowErrors).length > 0) return;
    setSaving(true);
    try {
      const result = await saveBoxScores(page.game.id, parsed.team.values, parsed.opponent.values);
      onSaved(result);
      setSaved(true);
      if (reviewing) {
        setReviewing(false);
        onSavedRead();
      }
    } catch (e) {
      const [side, key] = e instanceof CommandError && e.field ? e.field.split(".") : [];
      const label = key ? rowForKey(key) : undefined;
      if (label) setErrors({ [`${side}:${label}`]: (e as Error).message });
      else setFormError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const names: Record<Side, string> = {
    team: teamLabel(page),
    opponent: opponentLabel(page),
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Box score</CardTitle>
        <CardDescription>
          Type each value the way the box score screen shows it, like 27-101-1. Fill in what you care about and leave
          the rest empty; you can come back for more later.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} noValidate aria-label="Box score" className="grid gap-4">
          <table className="w-full max-w-2xl text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="pb-2 text-left font-medium">
                  Statistic
                </th>
                <th scope="col" className="px-2 pb-2 text-left font-medium">
                  {names.team}
                </th>
                <th scope="col" className="px-2 pb-2 text-left font-medium">
                  {names.opponent}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {BOX_SCORE_ROWS.map((row) => (
                <tr key={row.label}>
                  <th scope="row" className="py-1 pr-4 text-left font-medium whitespace-nowrap">
                    {row.label}
                  </th>
                  {(["team", "opponent"] as const).map((side) => {
                    if (isCalculated(row)) {
                      const values: StatValues = parsed[side].values;
                      return (
                        <td key={side} className="px-5 py-2 text-muted-foreground tabular-nums">
                          {row.calculated(values) ?? "—"}
                        </td>
                      );
                    }
                    const error = errors[`${side}:${row.label}`];
                    const flag = flagged.get(`${side}:${row.label}`);
                    const sure = initial.confidence.get(`${side}:${row.label}`);
                    return (
                      <td key={side} className="px-2 py-1 align-top">
                        <Input
                          aria-label={`${names[side]} ${row.label}`}
                          placeholder={row.example || undefined}
                          className={`tabular-nums placeholder:text-muted-foreground/40 ${READ_CLASSES}`}
                          value={texts[side][row.label]}
                          aria-invalid={Boolean(error)}
                          data-read={reviewing && initial.filled.has(`${side}:${row.label}`) ? "true" : undefined}
                          data-flagged={flag && !error ? "true" : undefined}
                          data-unsure={reviewing && !flag && !error && isFairlySure(sure) ? "true" : undefined}
                          title={
                            error ?? [flag, reviewing ? confidenceText(sure) : undefined].filter(Boolean).join(" ")
                          }
                          onChange={(e) => {
                            const value = e.target.value;
                            setTexts((all) => ({
                              ...all,
                              [side]: { ...all[side], [row.label]: value },
                            }));
                          }}
                        />
                        {error && (
                          <p role="alert" className="mt-1 text-xs text-destructive">
                            {error}
                          </p>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {issues.length > 0 && <IssueList label="Box score to check" issues={issues} names={names} />}
          {formError && (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          )}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={saving}>
              Save box score
            </Button>
            {saved && <span className="text-sm text-muted-foreground">Saved.</span>}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/** What the screenshot reader asks you to check, by team. */
function IssueList({
  label,
  issues,
  names,
}: {
  label: string;
  issues: RecognitionIssue[];
  names: Record<Side, string>;
}) {
  return (
    <ul aria-label={label} className="grid gap-1 text-sm text-warning">
      {issues.map((issue, i) => (
        <li key={i} className="flex gap-2">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {issue.side && <span className="font-medium">{names[issue.side]}: </span>}
            {issue.message}
          </span>
        </li>
      ))}
    </ul>
  );
}
