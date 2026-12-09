import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { ArrowLeft, TriangleAlert } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
import { AlertDialog } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { useFormErrors } from "@/hooks/useFormErrors";
import {
  BOX_SCORE_ROWS,
  isCalculated,
  parseRows,
  rowForKey,
  rowText,
  STAT_ROWS,
  type StatValues,
} from "@/lib/statFormats";
import { getGame, saveBoxScores, saveGameScore } from "@/services/games";
import { CommandError } from "@/services/tauri";
import type { GamePage as Game, PeriodScore, StatCheck, TeamGameStats } from "@/types/games";
import { locationPrefix, opponentName, ResultCell } from "@/pages/schedule/gameParts";

import { PlayerStatsCard } from "./PlayerStats";

export function GamePage() {
  const gameId = Number(useParams().gameId);
  const [page, setPage] = useState<Game | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPage(null);
    setError(null);
    getGame(gameId)
      .then(setPage)
      .catch((e: Error) => setError(e.message));
  }, [gameId]);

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
  const teamName = game.teamRank ? `#${game.teamRank} ${page.team.schoolName}` : page.team.schoolName;
  const title = `${teamName} ${locationPrefix(game)} ${opponentName(game)}`;
  const description = [page.season.year, page.weekLabel, game.name, game.location === "neutral" ? "Neutral site" : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <PageHeader title={title} description={description} actions={back} />
      <div className="mb-6 flex items-center gap-3 text-sm">
        <ResultCell game={game} />
        {game.phase === "playoff" && <Badge>CFP</Badge>}
        {game.conferenceGame && <Badge variant="outline">Conf</Badge>}
      </div>
      {/* Keyed by game, so opening another game starts its forms afresh. */}
      <div key={game.id} className="grid gap-6">
        <ScoreCard page={page} onSaved={setPage} />
        {page.checks.length > 0 && <ChecksCard page={page} />}
        <BoxScoreCard page={page} onSaved={setPage} />
        <PlayerStatsCard page={page} onSaved={setPage} onRosterChanged={async () => setPage(await getGame(gameId))} />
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
      <CardHeader>
        <CardTitle>Other games against {opponentLabel(page)}</CardTitle>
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

const SCORE_FIELDS = ["teamScore", "opponentScore", "overtimePeriods", "teamPeriods", "opponentPeriods"];

function ScoreCard({ page, onSaved }: { page: Game; onSaved: (page: Game) => void }) {
  const [overtimes, setOvertimes] = useState(page.overtimePeriods);
  const [teamScore, setTeamScore] = useState(page.game.teamScore?.toString() ?? "");
  const [opponentScore, setOpponentScore] = useState(page.game.opponentScore?.toString() ?? "");
  const [teamPeriods, setTeamPeriods] = useState(() => periodTexts(page.teamPeriods, 4 + page.overtimePeriods));
  const [opponentPeriods, setOpponentPeriods] = useState(() =>
    periodTexts(page.opponentPeriods, 4 + page.overtimePeriods),
  );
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
      });
      onSaved(result);
      setSaved(true);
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
    },
    {
      name: opponentLabel(page),
      periods: resize(opponentPeriods),
      setPeriods: setOpponentPeriods,
      score: opponentScore,
      setScore: setOpponentScore,
      scoreField: "opponentScore",
      periodsField: "opponentPeriods",
    },
  ];
  const mismatched = new Set(mismatches.map((m) => m.field));
  const fieldErrors = SCORE_FIELDS.flatMap((f) => (errors[f] ? [errors[f]] : []));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Score</CardTitle>
        <CardDescription>
          The final score. Points by quarter are optional; fill in every quarter for a team, or none.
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
                    {side.periods.map((text, i) => (
                      <td key={i} className="px-1 py-1">
                        <Input
                          aria-label={`${side.name} ${periodLabel(i)}`}
                          inputMode="numeric"
                          className="w-14 text-center tabular-nums"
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
                        className="w-16 text-center font-semibold tabular-nums"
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

function BoxScoreCard({ page, onSaved }: { page: Game; onSaved: (page: Game) => void }) {
  const [texts, setTexts] = useState<Record<Side, Record<string, string>>>(() => ({
    team: textsFor(page.teamStats),
    opponent: textsFor(page.opponentStats),
  }));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const parsed = { team: parseRows(texts.team), opponent: parseRows(texts.opponent) };
  // Rows a consistency check is about, with its message.
  const flagged = new Map(
    page.checks
      .filter((c) => c.area === "box_score")
      .map((c) => [`${c.side}:${rowForKey(c.field)}`, c.message] as const),
  );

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
                    return (
                      <td key={side} className="px-2 py-1 align-top">
                        <Input
                          aria-label={`${names[side]} ${row.label}`}
                          placeholder={row.example || undefined}
                          className="tabular-nums placeholder:text-muted-foreground/40 data-flagged:border-warning"
                          value={texts[side][row.label]}
                          aria-invalid={Boolean(error)}
                          data-flagged={flag && !error ? "true" : undefined}
                          title={error ?? flag}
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
