import { useCallback, useEffect, useState } from "react";
import { Award, Pencil, Plus, Trash2 } from "lucide-react";

import { ImportButton } from "@/components/ImportButton";
import { NoDynasty } from "@/components/NoDynasty";
import { PageHeader } from "@/components/PageHeader";
import { ScreenshotReader, summaryText } from "@/components/ScreenshotReader";
import { SeasonPicker } from "@/components/SeasonPicker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSeasons } from "@/hooks/useSeasons";
import { listLabel } from "@/lib/allAmericans";
import { cn } from "@/lib/utils";
import { deleteAllAmericanList, getAllAmericans } from "@/services/awards";
import { readAllAmericanScreenshots } from "@/services/recognition";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { AllAmerican, AllAmericanList, RecognizedAllAmericans, SeasonAllAmericans } from "@/types/awards";

import { AllAmericanEditor, type EditorSource } from "./AllAmericanEditor";
import { IndividualAwards } from "./IndividualAwards";

function classText(row: AllAmerican): string {
  if (!row.classYear) return "—";
  return row.redshirted ? `${row.classYear} (RS)` : row.classYear;
}

const listKey = (list: { scope: string; team: string }) => `${list.scope}|${list.team}`;

/**
 * Awards: the season's individual awards (entered by hand) and All-American lists (read from the game's All-Americans
 * screen or entered by hand).
 */
export function AwardsPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const dynastyId = active?.dynasty.id ?? null;
  const { seasons, seasonId, setSeasonId, error: seasonsError } = useSeasons(dynastyId, active?.seasonCount ?? 0);

  const [awards, setAwards] = useState<SeasonAllAmericans | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  /** Lists read from screenshots, waiting for review, each with its own key. */
  const [read, setRead] = useState<{ key: number; source: EditorSource }[]>([]);
  /** The saved list being edited (its key), or "new". */
  const [editing, setEditing] = useState<string | null>(null);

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

  if (!active) {
    return (
      <>
        <PageHeader title="Awards" description="Your players' individual awards and All-American teams, season by season." />
        {dynastyStatus !== "loading" && (
          <NoDynasty icon={Award} description="Start a dynasty to keep its awards and All-American teams." />
        )}
      </>
    );
  }

  const season = seasons?.find((s) => s.id === seasonId);
  const team = awards?.team ?? null;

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
          season
            ? `${season.year} · Awards and All-American teams${team ? ` · ${team.schoolName}` : ""}`
            : "Your players' individual awards and All-American teams, season by season."
        }
        actions={
          seasonId !== null &&
          team && (
            <>
              {editing === null && (
                <Button variant="outline" onClick={() => setEditing("new")}>
                  <Plus />
                  New All-American list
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

      {season && awards && !team && (
        <p className="text-sm text-muted-foreground">
          The coach had no team in {season.year}, so there are no awards or All-Americans to record.
        </p>
      )}

      {seasonId !== null && awards && team && (
        <div className="space-y-6">
          <IndividualAwards key={`awards-${seasonId}`} seasonId={seasonId} teamName={team.schoolName} />

          <h2 className="pt-2 text-lg font-semibold">All-American teams</h2>

          <ScreenshotReader
            key={seasonId}
            open={importOpen}
            onOpenChange={setImportOpen}
            description={`Add screenshots of the game's All-Americans screen: National or a conference, and 1st Team, 2nd Team, Freshman, or a Preseason team. Scroll down for the rest of the list and add those screenshots too; a list can span several. Only ${team.schoolName}'s players are kept. Check each list below, then save it; nothing is saved until you do. Screenshots are read on this computer and never kept.`}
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
              teamName={team.schoolName}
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
              teamName={team.schoolName}
              onSaved={(saved) => {
                setAwards(saved);
                setEditing(null);
              }}
              onDiscard={() => setEditing(null)}
            />
          )}

          {awards.lists.length === 0 && read.length === 0 && editing === null && (
            <p className="text-sm text-muted-foreground">
              No All-Americans for {team.schoolName} this season yet. Import screenshots of the game's All-Americans
              screen, or add a list by hand.
            </p>
          )}

          {awards.lists.map((list) =>
            editing === listKey(list) ? (
              <AllAmericanEditor
                key={listKey(list)}
                seasonId={seasonId}
                source={{ kind: "saved", list }}
                teamName={team.schoolName}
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
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="grid gap-1.5">
          <CardTitle>{label}</CardTitle>
          <CardDescription>
            {list.rows.length === 1 ? "1 player" : `${list.rows.length} players`}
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
              <th scope="col" className="py-2 pr-3 font-medium">Rank</th>
              <th scope="col" className="py-2 font-medium">Year</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.rows.map((row) => (
              <tr key={row.id}>
                <td className="py-1.5 pr-3">{row.position}</td>
                <td className="py-1.5 pr-3 font-medium">{row.name}</td>
                <td className="py-1.5 pr-3 tabular-nums">{row.rank ?? "—"}</td>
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
          : `${read.lists.length === 1 ? "1 list" : `${read.lists.length} lists`} with ${players === 1 ? "1 of your players" : `${players} of your players`} read. Check them below, then save each list.`}
      </p>
    </div>
  );
}
