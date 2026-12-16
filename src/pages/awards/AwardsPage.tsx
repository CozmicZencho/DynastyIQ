import { useCallback, useEffect, useState } from "react";
import { Award, Pencil, Plus, Trash2 } from "lucide-react";

import { ImportButton } from "@/components/ImportButton";
import { NoDynasty } from "@/components/NoDynasty";
import { PageHeader } from "@/components/PageHeader";
import { ScreenshotReader, summaryText } from "@/components/ScreenshotReader";
import { SeasonPicker } from "@/components/SeasonPicker";
import { useTeamsByConference } from "@/components/TeamSelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSeasons } from "@/hooks/useSeasons";
import { listLabel } from "@/lib/allAmericans";
import { cn } from "@/lib/utils";
import { deleteAllAmericanList, getAllAmericans } from "@/services/awards";
import { readAllAmericanScreenshots } from "@/services/recognition";
import { listTeams } from "@/services/schedule";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { AllAmerican, AllAmericanList, RecognizedAllAmericans, SeasonAllAmericans } from "@/types/awards";
import type { Team } from "@/types/dynasty";

import { AllAmericanEditor, type EditorSource } from "./AllAmericanEditor";

function classText(row: AllAmerican): string {
  if (!row.classYear) return "—";
  return row.redshirted ? `${row.classYear} (RS)` : row.classYear;
}

const listKey = (list: { scope: string; team: string }) => `${list.scope}|${list.team}`;

/** Awards: the season's All-American lists, read from the game's All-Americans screen or entered by hand. */
export function AwardsPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const { seasons, seasonId, setSeasonId, error: seasonsError } = useSeasons(dynastyId, active?.seasonCount ?? 0);

  const [awards, setAwards] = useState<SeasonAllAmericans | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  /** Lists read from screenshots, waiting for review, each with its own key. */
  const [read, setRead] = useState<{ key: number; source: EditorSource }[]>([]);
  /** The saved list being edited (its key), or "new". */
  const [editing, setEditing] = useState<string | null>(null);
  const groups = useTeamsByConference(teams.filter((t) => !t.fcs));

  const load = useCallback(async (id: number) => {
    try {
      setAwards(await getAllAmericans(id));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    setRead([]);
    setEditing(null);
    if (seasonId !== null) void load(seasonId);
  }, [seasonId, load]);

  useEffect(() => {
    if (dynastyId === null) return;
    listTeams(dynastyId)
      .then(setTeams)
      .catch((e: Error) => setError(e.message));
  }, [dynastyId]);

  if (!active) {
    return (
      <>
        <PageHeader title="Awards" description="All-American teams, season by season." />
        {dynastyStatus !== "loading" && (
          <NoDynasty icon={Award} description="Start a dynasty to keep its All-American teams." />
        )}
      </>
    );
  }

  const season = seasons?.find((s) => s.id === seasonId);
  const ownTeamId = awards?.team?.id ?? null;
  const yours = (awards?.lists ?? []).flatMap((list) => list.rows.filter((r) => r.own).map((r) => ({ list, row: r })));

  async function remove(list: AllAmericanList) {
    if (seasonId === null) return;
    try {
      setAwards(await deleteAllAmericanList(seasonId, list.scope, list.team));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <PageHeader
        title="Awards"
        description={
          season ? `${season.year} · All-American teams${awards?.team ? ` · ${awards.team.schoolName}` : ""}` : "All-American teams, season by season."
        }
        actions={
          seasonId !== null && (
            <>
              {editing === null && (
                <Button variant="outline" onClick={() => setEditing("new")}>
                  <Plus />
                  New list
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

      {seasonId !== null && awards && (
        <div className="space-y-6">
          <ScreenshotReader
            key={seasonId}
            open={importOpen}
            onOpenChange={setImportOpen}
            description="Add screenshots of the game's All-Americans screen: National or a conference, and 1st Team, 2nd Team, Freshman, or a Preseason team. Scroll down for the rest of the list and add those screenshots too; a list can span several. Check each list below, then save it; nothing is saved until you do. Screenshots are read on this computer and never kept."
            read={(files) => readAllAmericanScreenshots(seasonId, files)}
            onRead={(result) =>
              setRead(result.lists.map((list, i) => ({ key: Date.now() + i, source: { kind: "read", list } })))
            }
            summary={(result) => <ReadSummary read={result} />}
          />

          {read.map((item) => (
            <AllAmericanEditor
              key={item.key}
              seasonId={seasonId}
              source={item.source}
              teams={teams}
              groups={groups}
              ownTeamId={ownTeamId}
              onSaved={(saved) => {
                setAwards(saved);
                setRead((all) => all.filter((r) => r.key !== item.key));
              }}
              onDiscard={() => setRead((all) => all.filter((r) => r.key !== item.key))}
            />
          ))}

          {editing === "new" && (
            <AllAmericanEditor
              seasonId={seasonId}
              source={{ kind: "new" }}
              teams={teams}
              groups={groups}
              ownTeamId={ownTeamId}
              onSaved={(saved) => {
                setAwards(saved);
                setEditing(null);
              }}
              onDiscard={() => setEditing(null)}
            />
          )}

          {yours.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Your All-Americans</CardTitle>
                <CardDescription>
                  {awards.team?.schoolName} players on this season's lists.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul aria-label="Your All-Americans" className="grid gap-1 text-sm">
                  {yours.map(({ list, row }) => (
                    <li key={`${listKey(list)}-${row.id}`} className="flex flex-wrap gap-x-2">
                      <span className="font-medium">{row.name}</span>
                      <span className="text-muted-foreground">{row.position}</span>
                      <span>· {listLabel(list.scope, list.team)}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {awards.lists.length === 0 && read.length === 0 && editing === null && (
            <p className="text-sm text-muted-foreground">
              No All-American lists for this season yet. Import screenshots of the game's All-Americans screen, or add a
              list by hand.
            </p>
          )}

          {awards.lists.map((list) =>
            editing === listKey(list) ? (
              <AllAmericanEditor
                key={listKey(list)}
                seasonId={seasonId}
                source={{ kind: "saved", list }}
                teams={teams}
                groups={groups}
                ownTeamId={ownTeamId}
                onSaved={(saved) => {
                  setAwards(saved);
                  setEditing(null);
                }}
                onDiscard={() => setEditing(null)}
              />
            ) : (
              <SavedList
                key={listKey(list)}
                list={list}
                onEdit={() => setEditing(listKey(list))}
                onDelete={() => void remove(list)}
              />
            ),
          )}
        </div>
      )}
    </>
  );
}

function SavedList({ list, onEdit, onDelete }: { list: AllAmericanList; onEdit: () => void; onDelete: () => void }) {
  const label = listLabel(list.scope, list.team);
  const own = list.rows.filter((r) => r.own).length;
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="grid gap-1.5">
          <CardTitle>{label}</CardTitle>
          <CardDescription>
            {list.rows.length === 1 ? "1 player" : `${list.rows.length} players`}
            {own > 0 && ` · ${own} yours`}
          </CardDescription>
        </div>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" aria-label={`Edit ${label}`} onClick={onEdit}>
            <Pencil />
          </Button>
          <Button variant="ghost" size="icon" aria-label={`Delete ${label}`} onClick={onDelete}>
            <Trash2 />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <table className="w-full text-sm">
          <caption className="sr-only">{label}</caption>
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 pr-3 font-medium">Pos</th>
              <th scope="col" className="py-2 pr-3 font-medium">Name</th>
              <th scope="col" className="py-2 pr-3 font-medium">School</th>
              <th scope="col" className="py-2 font-medium">Year</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.rows.map((row) => (
              <tr key={row.id} className={cn(row.own && "bg-primary/10 font-medium")}>
                <td className="py-1.5 pr-3">{row.position}</td>
                <td className="py-1.5 pr-3">
                  <span className="flex items-center gap-2">
                    {row.name}
                    {row.own && <Badge>Yours</Badge>}
                  </span>
                </td>
                <td className="py-1.5 pr-3">
                  {row.rank !== null && <span className="mr-1 text-xs text-muted-foreground">{row.rank}</span>}
                  {row.school.schoolName}
                </td>
                <td className="py-1.5">{classText(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

function ReadSummary({ read }: { read: RecognizedAllAmericans }) {
  const players = read.lists.reduce((sum, l) => sum + l.rows.length, 0);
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
        {read.lists.length === 0
          ? "No All-American lists were read."
          : `${read.lists.length === 1 ? "1 list" : `${read.lists.length} lists`} with ${players === 1 ? "1 player" : `${players} players`} read. Check them below, then save each list.`}
      </p>
    </div>
  );
}
