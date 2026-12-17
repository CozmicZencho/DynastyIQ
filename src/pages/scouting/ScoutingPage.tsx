import { useCallback, useEffect, useState } from "react";
import { Pencil, Telescope, Trash2 } from "lucide-react";

import { ImportButton } from "@/components/ImportButton";
import { NoDynasty } from "@/components/NoDynasty";
import { PageHeader } from "@/components/PageHeader";
import { ScreenshotReader, summaryText } from "@/components/ScreenshotReader";
import { SeasonPicker } from "@/components/SeasonPicker";
import { useTeamsByConference } from "@/components/TeamSelect";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSeasons } from "@/hooks/useSeasons";
import { cn } from "@/lib/utils";
import { readScoutingScreenshots } from "@/services/recognition";
import { listTeams } from "@/services/schedule";
import { deleteScoutedRoster, getScoutedRoster, listScoutedRosters } from "@/services/scouting";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { Team } from "@/types/dynasty";
import type { RecognizedScouting, ScoutedPlayer, ScoutedRoster, ScoutedRosterSummary } from "@/types/scouting";

import { ScoutedRosterEditor, type EditorSource } from "./ScoutedRosterEditor";

export function classText(player: ScoutedPlayer): string {
  if (!player.classYear) return "—";
  if (player.redshirting) return `${player.classYear} (redshirting)`;
  return player.redshirted ? `${player.classYear} (RS)` : player.classYear;
}

const rating = (value: number | null) => (value == null ? "—" : String(value));

/** Scouting: other teams' rosters, read from the game's Rosters screen, kept apart from your own roster. */
export function ScoutingPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const { seasons, seasonId, setSeasonId, error: seasonsError } = useSeasons(dynastyId, active?.seasonCount ?? 0);

  const [teams, setTeams] = useState<Team[]>([]);
  const [summaries, setSummaries] = useState<ScoutedRosterSummary[] | null>(null);
  const [shown, setShown] = useState<ScoutedRoster | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  /** Rosters read from screenshots, waiting for review, each with its own key. */
  const [read, setRead] = useState<{ key: number; source: EditorSource }[]>([]);
  const groups = useTeamsByConference(teams.filter((t) => !t.fcs));

  useEffect(() => {
    if (dynastyId === null) return;
    listTeams(dynastyId)
      .then(setTeams)
      .catch((e: Error) => setError(e.message));
  }, [dynastyId]);

  const show = useCallback(async (season: number, teamId: number) => {
    try {
      setShown(await getScoutedRoster(season, teamId));
      setEditing(false);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const load = useCallback(
    async (season: number, select?: number) => {
      try {
        const list = await listScoutedRosters(season);
        setSummaries(list);
        setError(null);
        const teamId = select ?? list[0]?.team.id;
        if (teamId !== undefined && list.some((s) => s.team.id === teamId)) await show(season, teamId);
        else setShown(null);
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [show],
  );

  useEffect(() => {
    setRead([]);
    setEditing(false);
    setShown(null);
    if (seasonId !== null) void load(seasonId);
  }, [seasonId, load]);

  if (!active) {
    return (
      <>
        <PageHeader title="Scouting" description="Other teams' rosters, season by season." />
        {dynastyStatus !== "loading" && (
          <NoDynasty icon={Telescope} description="Start a dynasty to scout other teams' rosters." />
        )}
      </>
    );
  }

  const season = seasons?.find((s) => s.id === seasonId);

  async function remove(roster: ScoutedRoster) {
    if (seasonId === null) return;
    try {
      await deleteScoutedRoster(seasonId, roster.team.id);
      await load(seasonId);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <PageHeader
        title="Scouting"
        description={season ? `${season.year} · Other teams' rosters` : "Other teams' rosters, season by season."}
        actions={seasonId !== null && <ImportButton open={importOpen} onClick={() => setImportOpen(!importOpen)} />}
      />
      <SeasonPicker seasons={seasons} seasonId={seasonId} onChange={setSeasonId} />

      {(error ?? seasonsError) && (
        <p role="alert" className="mb-4 text-sm text-muted-foreground">
          {error ?? seasonsError}
        </p>
      )}

      {seasonId !== null && summaries && (
        <div className="space-y-6">
          <ScreenshotReader
            key={seasonId}
            open={importOpen}
            onOpenChange={setImportOpen}
            description="Add screenshots of the game's Rosters screen for any team but yours (pick the team at the top of the screen). Scroll down for the rest of the roster and add those screenshots too; screenshots of several teams can be read together. Each player's class, redshirt, position and overall are read, with the team's OVR, OFF and DEF. Check each team below, then save it; nothing is saved until you do. Screenshots are read on this computer and never kept."
            read={(files) => readScoutingScreenshots(seasonId, files)}
            onRead={(result) =>
              setRead(result.rosters.map((roster, i) => ({ key: Date.now() + i, source: { kind: "read", roster } })))
            }
            summary={(result) => <ReadSummary read={result} />}
          />

          {read.map((item) => (
            <ScoutedRosterEditor
              key={item.key}
              seasonId={seasonId}
              source={item.source}
              teams={groups}
              onSaved={(saved) => {
                setRead((all) => all.filter((r) => r.key !== item.key));
                void load(seasonId, saved.team.id);
              }}
              onDiscard={() => setRead((all) => all.filter((r) => r.key !== item.key))}
            />
          ))}

          {summaries.length === 0 && read.length === 0 && (
            <p className="text-sm text-muted-foreground">
              No other team's roster is saved for {season?.year ?? "this season"} yet. Import screenshots of the game's
              Rosters screen to scout a team. They are kept apart from your own roster.
            </p>
          )}

          {summaries.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Teams scouted</CardTitle>
                <CardDescription>Choose a team to see its roster.</CardDescription>
              </CardHeader>
              <CardContent>
                <table className="w-full max-w-3xl text-sm">
                  <caption className="sr-only">Teams scouted</caption>
                  <thead className="border-b text-left text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-medium">Team</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">OVR</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">OFF</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">DEF</th>
                      <th scope="col" className="py-2 text-right font-medium">Players</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {summaries.map((s) => (
                      <tr key={s.team.id} className={cn(shown?.team.id === s.team.id && "bg-accent/40")}>
                        <td className="py-1.5 pr-3">
                          <button
                            type="button"
                            className="font-medium hover:underline"
                            aria-current={shown?.team.id === s.team.id || undefined}
                            onClick={() => void show(seasonId, s.team.id)}
                          >
                            {s.team.schoolName}
                          </button>
                        </td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{rating(s.ratings.overall)}</td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{rating(s.ratings.offense)}</td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{rating(s.ratings.defense)}</td>
                        <td className="py-1.5 text-right tabular-nums">{s.players}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          {shown &&
            (editing ? (
              <ScoutedRosterEditor
                key={`edit-${shown.team.id}`}
                seasonId={seasonId}
                source={{ kind: "saved", roster: shown }}
                teams={groups}
                onSaved={(saved) => void load(seasonId, saved.team.id)}
                onDiscard={() => setEditing(false)}
              />
            ) : (
              <SavedRoster roster={shown} onEdit={() => setEditing(true)} onDelete={() => void remove(shown)} />
            ))}
        </div>
      )}
    </>
  );
}

function SavedRoster({
  roster,
  onEdit,
  onDelete,
}: {
  roster: ScoutedRoster;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const name = roster.team.schoolName;
  const count = roster.players.length;
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="grid gap-1.5">
          <CardTitle>{name} roster</CardTitle>
          <CardDescription>
            {count === 1 ? "1 player" : `${count} players`} · Team OVR {rating(roster.ratings.overall)}, OFF{" "}
            {rating(roster.ratings.offense)}, DEF {rating(roster.ratings.defense)}
          </CardDescription>
        </div>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" aria-label={`Edit ${name} roster`} onClick={onEdit}>
            <Pencil />
          </Button>
          <Button variant="ghost" size="icon" aria-label={`Delete ${name} roster`} onClick={onDelete}>
            <Trash2 />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {count === 0 ? (
          <p className="text-sm text-muted-foreground">No players saved, only the team's ratings.</p>
        ) : (
          <table className="w-full max-w-3xl text-sm">
            <caption className="sr-only">{name} players</caption>
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">Name</th>
                <th scope="col" className="py-2 pr-3 font-medium">Class</th>
                <th scope="col" className="py-2 pr-3 font-medium">Pos</th>
                <th scope="col" className="py-2 text-right font-medium">OVR</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {roster.players.map((p) => (
                <tr key={p.name}>
                  <td className="py-1.5 pr-3 font-medium">{p.name}</td>
                  <td className="py-1.5 pr-3">{classText(p)}</td>
                  <td className="py-1.5 pr-3">{p.position ?? "—"}</td>
                  <td className="py-1.5 text-right tabular-nums">{rating(p.overall)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}

function ReadSummary({ read }: { read: RecognizedScouting }) {
  const players = read.rosters.reduce((sum, r) => sum + r.players.length, 0);
  const teams = read.rosters.length;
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
        {teams === 0
          ? "No other team's roster was read."
          : `${players === 1 ? "1 player" : `${players} players`} of ${teams === 1 ? "1 team" : `${teams} teams`} read. Check them below, then save each team.`}
      </p>
    </div>
  );
}
