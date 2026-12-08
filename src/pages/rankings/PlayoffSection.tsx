import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Pencil } from "lucide-react";

import { Field } from "@/components/Field";
import { TeamSelect } from "@/components/TeamSelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useFormErrors } from "@/hooks/useFormErrors";
import { cn } from "@/lib/utils";
import { pollLabel } from "@/lib/format";
import { clearPlayoff, clearPlayoffResult, savePlayoffResult, savePlayoffSeeds } from "@/services/rankings";
import { CommandError } from "@/services/tauri";
import type { Team } from "@/types/dynasty";
import type { Bracket, BracketGame, Poll, PlayoffRound, PollRelease, SeasonRankings } from "@/types/rankings";
import type { CalendarWeek } from "@/types/schedule";

const SEEDS = 12;
const ROUNDS: { round: PlayoffRound; label: string }[] = [
  { round: "first_round", label: "First round" },
  { round: "quarterfinal", label: "Quarterfinals" },
  { round: "semifinal", label: "Semifinals" },
  { round: "championship", label: "National championship" },
];
const POLL_PREFERENCE: Poll[] = ["cfp", "ap", "coaches"];

/**
 * The Top 25 the seeds are filled from: the latest weekly CFP ranking, or
 * failing that the latest weekly AP or Coaches poll.
 */
export function seedSource(releases: PollRelease[]): PollRelease | null {
  const weekly = releases.filter((r) => r.week !== null && r.entries.length > 0);
  for (const poll of POLL_PREFERENCE) {
    const latest = weekly.filter((r) => r.poll === poll).sort((a, b) => (b.week ?? 0) - (a.week ?? 0))[0];
    if (latest) return latest;
  }
  return null;
}

export function PlayoffSection({
  seasonId,
  bracket,
  rankings,
  teams,
  groups,
  calendar,
  onChanged,
}: {
  seasonId: number;
  bracket: Bracket;
  rankings: SeasonRankings;
  teams: Team[];
  groups: [string, Team[]][];
  calendar: CalendarWeek[];
  onChanged: (bracket: Bracket) => void;
}) {
  const names = useMemo(() => new Map(teams.map((t) => [t.id, t.schoolName])), [teams]);
  const name = (id: number) => names.get(id) ?? "Unknown team";
  const hasResults = bracket.games.some((g) => g.result);
  const [editingSeeds, setEditingSeeds] = useState(bracket.seeds.length === 0);
  const [editingGame, setEditingGame] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEditingSeeds(bracket.seeds.length === 0);
    setEditingGame(null);
  }, [seasonId, bracket.seeds.length]);

  async function clearAll() {
    setError(null);
    try {
      onChanged(await clearPlayoff(seasonId));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section aria-labelledby="playoff-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="playoff-heading" className="text-lg font-semibold">
            College Football Playoff
          </h2>
          <p className="text-sm text-muted-foreground">
            Optional. Fill it in for seasons you want to remember, usually when your team made it.
          </p>
        </div>
        {bracket.seeds.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => void clearAll()}>
            Clear bracket
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {editingSeeds ? (
        <SeedsForm
          seasonId={seasonId}
          bracket={bracket}
          rankings={rankings}
          groups={groups}
          calendar={calendar}
          hasResults={hasResults}
          onCancel={bracket.seeds.length > 0 ? () => setEditingSeeds(false) : undefined}
          onSaved={(next) => {
            onChanged(next);
            setEditingSeeds(false);
          }}
        />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-4">
            {ROUNDS.map(({ round, label }) => (
              <div key={round} className="space-y-3">
                <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</h3>
                {bracket.games
                  .filter((g) => g.round === round)
                  .map((game) => {
                    const key = `${game.round}-${game.slot}`;
                    return (
                      <GameCard
                        key={key}
                        game={game}
                        label={`${label.replace(/s$/, "")}${round === "championship" ? "" : ` ${game.slot}`}`}
                        name={name}
                        ownTeamId={rankings.team?.id ?? null}
                        editing={editingGame === key}
                        onEdit={() => setEditingGame(key)}
                        onDone={() => setEditingGame(null)}
                        seasonId={seasonId}
                        onChanged={(next) => {
                          onChanged(next);
                          setEditingGame(null);
                        }}
                      />
                    );
                  })}
              </div>
            ))}
          </div>
          <Button variant="outline" onClick={() => setEditingSeeds(true)}>
            <Pencil />
            Edit seeds
          </Button>
        </>
      )}
    </section>
  );
}

function SeedsForm({
  seasonId,
  bracket,
  rankings,
  groups,
  calendar,
  hasResults,
  onCancel,
  onSaved,
}: {
  seasonId: number;
  bracket: Bracket;
  rankings: SeasonRankings;
  groups: [string, Team[]][];
  calendar: CalendarWeek[];
  hasResults: boolean;
  onCancel?: () => void;
  onSaved: (bracket: Bracket) => void;
}) {
  const [seeds, setSeeds] = useState<string[]>(() => {
    const list = Array.from({ length: SEEDS }, () => "");
    for (const s of bracket.seeds) list[s.seed - 1] = String(s.teamId);
    return list;
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const source = seedSource(rankings.releases);
  const sourceName = source
    ? `${pollLabel(source.poll)}, ${calendar.find((w) => w.week === source.week)?.label ?? `Week ${source.week}`}`
    : null;

  function fill() {
    if (!source) return;
    setSeeds(Array.from({ length: SEEDS }, (_, i) => {
      const entry = source.entries.find((e) => e.rank === i + 1);
      return entry ? String(entry.teamId) : "";
    }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await savePlayoffSeeds(
          seasonId,
          seeds.flatMap((team, i) => (team ? [{ seed: i + 1, teamId: Number(team) }] : [])),
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Seeds</CardTitle>
        <CardDescription>
          The seeds follow the final CFP rankings, except that the five highest-ranked conference champions always get
          in, even from outside the top 12. Fill them from the rankings, then change any seed the game set differently.
          Seeds 1–4 get a first-round bye.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} noValidate aria-label="Playoff seeds" className="space-y-4">
          {source ? (
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" onClick={fill} disabled={hasResults}>
                Fill from the {sourceName} Top 25
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Record a Top 25 above to fill the seeds from it, or choose the teams here.
            </p>
          )}
          {hasResults && (
            <p className="text-sm text-muted-foreground">Clear the results before changing the seeds.</p>
          )}
          <ol className="grid gap-x-8 gap-y-1.5 md:grid-cols-2">
            {seeds.map((team, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="w-7 text-right text-sm text-muted-foreground tabular-nums">{i + 1}</span>
                <TeamSelect
                  groups={groups}
                  aria-label={`Seed ${i + 1}`}
                  className="h-8"
                  value={team}
                  disabled={hasResults}
                  onChange={(e) => setSeeds((list) => list.map((v, index) => (index === i ? e.target.value : v)))}
                />
              </li>
            ))}
          </ol>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={saving || hasResults}>
              Save seeds
            </Button>
            {onCancel && (
              <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function GameCard({
  game,
  label,
  name,
  ownTeamId,
  editing,
  onEdit,
  onDone,
  seasonId,
  onChanged,
}: {
  game: BracketGame;
  label: string;
  name: (id: number) => string;
  ownTeamId: number | null;
  editing: boolean;
  onEdit: () => void;
  onDone: () => void;
  seasonId: number;
  onChanged: (bracket: Bracket) => void;
}) {
  const ready = game.teams[0] !== null && game.teams[1] !== null;
  const winner = game.result?.winnerTeamId;
  return (
    <Card className="gap-0 py-0" aria-label={label} role="group">
      <div className="flex items-center justify-between border-b px-3 py-1.5 text-xs text-muted-foreground">
        <span>{game.result?.bowlName ?? label}</span>
        {ready && !editing && (
          <Button variant="ghost" size="sm" className="-mr-2 h-6 px-2" aria-label={`Edit ${label}`} onClick={onEdit}>
            <Pencil />
          </Button>
        )}
      </div>
      <ul className="divide-y text-sm">
        {game.teams.map((team, i) => {
          const won = team !== null && team.teamId === winner;
          const score = game.result ? (won ? game.result.winnerScore : game.result.loserScore) : null;
          return (
            <li
              key={i}
              className={cn(
                "flex items-center gap-2 px-3 py-1.5",
                winner !== undefined && !won && "text-muted-foreground",
                won && "font-semibold",
              )}
            >
              {team ? (
                <>
                  <span className="w-5 text-xs text-muted-foreground tabular-nums">{team.seed}</span>
                  <span className="flex-1 truncate">{name(team.teamId)}</span>
                  {team.teamId === ownTeamId && <Badge variant="outline">You</Badge>}
                  {score !== null && <span className="tabular-nums">{score}</span>}
                </>
              ) : (
                <span className="text-muted-foreground">To be decided</span>
              )}
            </li>
          );
        })}
      </ul>
      {editing && ready && (
        <ResultForm game={game} label={label} name={name} seasonId={seasonId} onCancel={onDone} onChanged={onChanged} />
      )}
    </Card>
  );
}

function ResultForm({
  game,
  label,
  name,
  seasonId,
  onCancel,
  onChanged,
}: {
  game: BracketGame;
  label: string;
  name: (id: number) => string;
  seasonId: number;
  onCancel: () => void;
  onChanged: (bracket: Bracket) => void;
}) {
  const teams = game.teams.filter((t) => t !== null);
  const [winner, setWinner] = useState(String(game.result?.winnerTeamId ?? ""));
  const [winnerScore, setWinnerScore] = useState(game.result?.winnerScore?.toString() ?? "");
  const [loserScore, setLoserScore] = useState(game.result?.loserScore?.toString() ?? "");
  const [bowl, setBowl] = useState(game.result?.bowlName ?? "");
  const [saving, setSaving] = useState(false);
  const { errors, formError, clear, show } = useFormErrors();

  const number = (text: string) => (text.trim() === "" ? null : Number(text));

  async function save(event: FormEvent) {
    event.preventDefault();
    clear();
    if (!winner) {
      show(new CommandError("Choose the winner.", "validation", "winnerTeamId"), ["winnerTeamId"]);
      return;
    }
    for (const [field, text] of [
      ["winnerScore", winnerScore],
      ["loserScore", loserScore],
    ] as const) {
      if (text.trim() !== "" && !Number.isInteger(Number(text))) {
        show(new CommandError("Enter the score as a whole number.", "validation", field), [field]);
        return;
      }
    }
    setSaving(true);
    try {
      onChanged(
        await savePlayoffResult(seasonId, game.round, game.slot, {
          winnerTeamId: Number(winner),
          winnerScore: number(winnerScore),
          loserScore: number(loserScore),
          bowlName: bowl.trim() || null,
          gameId: game.result?.gameId ?? null,
        }),
      );
    } catch (e) {
      show(e, ["winnerTeamId", "winnerScore", "loserScore", "bowlName"]);
    } finally {
      setSaving(false);
    }
  }

  async function clearResult() {
    clear();
    setSaving(true);
    try {
      onChanged(await clearPlayoffResult(seasonId, game.round, game.slot));
    } catch (e) {
      show(e, []);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} noValidate aria-label={`Result of ${label}`} className="grid gap-3 border-t p-3">
      <fieldset className="grid gap-1.5">
        <legend className="mb-1 text-sm font-medium">Winner</legend>
        {teams.map((t) => (
          <label key={t.teamId} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name={`winner-${game.round}-${game.slot}`}
              className="size-4 accent-primary"
              value={t.teamId}
              checked={winner === String(t.teamId)}
              onChange={(e) => setWinner(e.target.value)}
            />
            {name(t.teamId)}
          </label>
        ))}
        {errors.winnerTeamId && <p className="text-sm text-destructive">{errors.winnerTeamId}</p>}
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Winner's score" error={errors.winnerScore}>
          <Input inputMode="numeric" value={winnerScore} onChange={(e) => setWinnerScore(e.target.value)} />
        </Field>
        <Field label="Loser's score" error={errors.loserScore}>
          <Input inputMode="numeric" value={loserScore} onChange={(e) => setLoserScore(e.target.value)} />
        </Field>
      </div>
      <Field label="Bowl" hint="Optional, e.g. Rose Bowl" error={errors.bowlName}>
        <Input value={bowl} onChange={(e) => setBowl(e.target.value)} />
      </Field>
      {formError && (
        <p role="alert" className="text-sm text-destructive">
          {formError}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={saving}>
          Save
        </Button>
        {game.result && (
          <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => void clearResult()}>
            Clear result
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
