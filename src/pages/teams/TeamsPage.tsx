import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Pencil, Plus, X } from "lucide-react";

import { Field } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { useFormErrors } from "@/hooks/useFormErrors";
import { listTeams } from "@/services/schedule";
import { addTeamAlias, listTeamAliases, removeTeamAlias, updateTeam } from "@/services/teams";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { Team, TeamAlias } from "@/types/dynasty";

const ALL = "";

export function TeamsPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const reloadDynasties = useDynastyStore((state) => state.load);
  const dynastyId = active?.dynasty.id ?? null;

  const [teams, setTeams] = useState<Team[] | null>(null);
  const [aliases, setAliases] = useState<TeamAlias[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [conference, setConference] = useState(ALL);
  const [editingId, setEditingId] = useState<number | null>(null);

  const load = useCallback(async (id: number) => {
    try {
      const [teams, aliases] = await Promise.all([listTeams(id), listTeamAliases(id)]);
      setTeams(teams);
      setAliases(aliases);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    setEditingId(null);
    if (dynastyId !== null) void load(dynastyId);
  }, [dynastyId, load]);

  const conferences = useMemo(
    () => [...new Set((teams ?? []).map((t) => t.conference).filter((c): c is string => c !== null))].sort(),
    [teams],
  );

  const aliasesByTeam = useMemo(() => {
    const map = new Map<number, TeamAlias[]>();
    for (const alias of aliases) map.set(alias.teamId, [...(map.get(alias.teamId) ?? []), alias]);
    return map;
  }, [aliases]);

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (teams ?? []).filter((team) => {
      if (conference !== ALL && (team.conference ?? "FCS") !== conference) return false;
      if (!query) return true;
      const names = [team.schoolName, team.nickname, team.abbreviation, ...(aliasesByTeam.get(team.id) ?? []).map((a) => a.alias)];
      return names.some((name) => name?.toLowerCase().includes(query));
    });
  }, [teams, search, conference, aliasesByTeam]);

  if (!active) {
    return (
      <>
        <PageHeader title="Teams" description="Team names, conferences, and the other names the game uses." />
        {dynastyStatus !== "loading" && (
          <Button asChild>
            <Link to="/dynasties/new">
              <Plus />
              Start a dynasty
            </Link>
          </Button>
        )}
      </>
    );
  }

  const ownTeamId = active.currentJob?.team.id ?? null;

  return (
    <>
      <PageHeader
        title="Teams"
        description="Fix a team's names or conference, and add the other names the game shows for it (such as TERPS) so screenshots can be matched."
      />

      {error && (
        <p role="alert" className="mb-4 text-sm text-muted-foreground">
          {error}
        </p>
      )}

      {teams && (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-4">
            <div className="grid gap-2">
              <Label htmlFor="team-search">Search</Label>
              <Input
                id="team-search"
                type="search"
                className="w-64"
                placeholder="School, nickname, or other name"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="team-conference">Conference</Label>
              <NativeSelect
                id="team-conference"
                className="w-48"
                value={conference}
                onChange={(e) => setConference(e.target.value)}
              >
                <option value={ALL}>All conferences</option>
                {conferences.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value="FCS">FCS</option>
              </NativeSelect>
            </div>
            <p className="pb-2 text-sm text-muted-foreground">
              {shown.length} of {teams.length} teams
            </p>
          </div>

          <Card className="py-0">
            <table className="w-full text-sm">
              <caption className="sr-only">Teams</caption>
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">School</th>
                  <th scope="col" className="px-4 py-3 font-medium">Nickname</th>
                  <th scope="col" className="px-4 py-3 font-medium">Abbr.</th>
                  <th scope="col" className="px-4 py-3 font-medium">Conference</th>
                  <th scope="col" className="px-4 py-3 font-medium">Other names</th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Edit</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.map((team) => {
                  const teamAliases = aliasesByTeam.get(team.id) ?? [];
                  return (
                    <Fragment key={team.id}>
                      <tr>
                        <td className="px-4 py-2.5 font-medium">
                          {team.schoolName}
                          {team.id === ownTeamId && (
                            <Badge variant="outline" className="ml-2">
                              Your team
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-2.5">{team.nickname}</td>
                        <td className="px-4 py-2.5">{team.abbreviation}</td>
                        <td className="px-4 py-2.5">{team.fcs ? "FCS" : team.conference}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">
                          {teamAliases.map((a) => a.alias).join(", ")}
                        </td>
                        <td className="px-4 py-1.5 text-right">
                          {editingId !== team.id && (
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Edit ${team.schoolName}`}
                              onClick={() => setEditingId(team.id)}
                            >
                              <Pencil />
                            </Button>
                          )}
                        </td>
                      </tr>
                      {editingId === team.id && (
                        <tr className="bg-muted/30">
                          <td colSpan={6} className="px-4 py-4">
                            <TeamEditor
                              team={team}
                              aliases={teamAliases}
                              conferences={conferences}
                              onDone={() => setEditingId(null)}
                              onTeamSaved={(saved) => {
                                setTeams((list) => list?.map((t) => (t.id === saved.id ? saved : t)) ?? list);
                                setEditingId(null);
                                // The sidebar and dashboard show the coach's team name.
                                if (saved.id === ownTeamId) void reloadDynasties();
                              }}
                              onAliasAdded={(alias) => setAliases((list) => [...list, alias])}
                              onAliasRemoved={(id) => setAliases((list) => list.filter((a) => a.id !== id))}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            {shown.length === 0 && <p className="px-4 py-6 text-sm text-muted-foreground">No teams match.</p>}
          </Card>
        </>
      )}
    </>
  );
}

function TeamEditor({
  team,
  aliases,
  conferences,
  onDone,
  onTeamSaved,
  onAliasAdded,
  onAliasRemoved,
}: {
  team: Team;
  aliases: TeamAlias[];
  conferences: string[];
  onDone: () => void;
  onTeamSaved: (team: Team) => void;
  onAliasAdded: (alias: TeamAlias) => void;
  onAliasRemoved: (aliasId: number) => void;
}) {
  const [schoolName, setSchoolName] = useState(team.schoolName);
  const [nickname, setNickname] = useState(team.nickname ?? "");
  const [abbreviation, setAbbreviation] = useState(team.abbreviation ?? "");
  const [conference, setConference] = useState(team.conference ?? "");
  const [newAlias, setNewAlias] = useState("");
  const [saving, setSaving] = useState(false);
  const details = useFormErrors();
  const names = useFormErrors();

  async function save(event: FormEvent) {
    event.preventDefault();
    details.clear();
    setSaving(true);
    try {
      onTeamSaved(
        await updateTeam(team.id, {
          schoolName,
          nickname: nickname.trim() || null,
          abbreviation: abbreviation.trim() || null,
          conference: team.fcs ? null : conference || null,
        }),
      );
    } catch (e) {
      details.show(e, ["schoolName", "nickname", "abbreviation", "conference"]);
    } finally {
      setSaving(false);
    }
  }

  async function addAlias(event: FormEvent) {
    event.preventDefault();
    names.clear();
    try {
      onAliasAdded(await addTeamAlias(team.id, newAlias));
      setNewAlias("");
    } catch (e) {
      names.show(e, ["alias"]);
    }
  }

  async function removeAlias(alias: TeamAlias) {
    names.clear();
    try {
      await removeTeamAlias(alias.id);
      onAliasRemoved(alias.id);
    } catch (e) {
      names.show(e, []);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={save} noValidate aria-label={`Edit ${team.schoolName}`} className="grid gap-4 sm:grid-cols-2">
        <Field label="School" error={details.errors.schoolName}>
          <Input value={schoolName} onChange={(e) => setSchoolName(e.target.value)} />
        </Field>
        <Field label="Nickname" error={details.errors.nickname}>
          <Input value={nickname} onChange={(e) => setNickname(e.target.value)} />
        </Field>
        <Field label="Abbreviation" error={details.errors.abbreviation}>
          <Input value={abbreviation} onChange={(e) => setAbbreviation(e.target.value)} />
        </Field>
        {!team.fcs && (
          <Field
            label="Conference"
            error={details.errors.conference}
            hint="Changes the conference from now on. Past seasons keep theirs."
          >
            <NativeSelect value={conference} onChange={(e) => setConference(e.target.value)}>
              {conferences.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        {details.formError && (
          <p role="alert" className="text-sm text-destructive sm:col-span-2">
            {details.formError}
          </p>
        )}
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" disabled={saving}>
            Save
          </Button>
          <Button type="button" variant="outline" disabled={saving} onClick={onDone}>
            Close
          </Button>
        </div>
      </form>

      <div className="grid content-start gap-3">
        <div>
          <h3 className="text-sm font-medium">Other names</h3>
          <p className="text-xs text-muted-foreground">
            Names the game shows for {team.fcs ? "FCS schools" : team.schoolName} on its screens, such as a short
            name or all capitals. Each name can belong to only one team.
          </p>
        </div>
        {aliases.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label={`Other names for ${team.schoolName}`}>
            {aliases.map((alias) => (
              <li key={alias.id}>
                <Badge variant="secondary" className="gap-1 py-1 pr-1">
                  {alias.alias}
                  <button
                    type="button"
                    className="rounded-sm p-0.5 hover:bg-background/40"
                    aria-label={`Remove ${alias.alias}`}
                    onClick={() => void removeAlias(alias)}
                  >
                    <X />
                  </button>
                </Badge>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={addAlias} noValidate aria-label="Add another name" className="flex items-start gap-2">
          <div className="grid flex-1 gap-1">
            <Input
              aria-label="Another name"
              placeholder="e.g. TERPS"
              value={newAlias}
              aria-invalid={names.errors.alias ? true : undefined}
              onChange={(e) => setNewAlias(e.target.value)}
            />
            {(names.errors.alias ?? names.formError) && (
              <p role="alert" className="text-sm text-destructive">
                {names.errors.alias ?? names.formError}
              </p>
            )}
          </div>
          <Button type="submit" variant="outline">
            <Plus />
            Add
          </Button>
        </form>
      </div>
    </div>
  );
}
