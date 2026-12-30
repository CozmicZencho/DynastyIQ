import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { ArrowRightLeft, Pencil, Plus, X } from "lucide-react";

import { Field } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, NativeSelect } from "@/components/ui/input";
import { useFormErrors } from "@/hooks/useFormErrors";
import {
  CONFERENCES,
  FCS_GROUP,
  NO_CONFERENCE,
  changeYears,
  groupByConference,
  type ConferenceGroup,
} from "@/lib/conferences";
import { listTeams } from "@/services/schedule";
import {
  addTeam,
  addTeamAlias,
  listTeamAliases,
  listTeamConferences,
  moveTeamConference,
  removeTeamAlias,
  replaceWithCustomTeam,
  restoreReplacedSchool,
  updateTeam,
} from "@/services/teams";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { Team, TeamAlias, TeamConference } from "@/types/dynasty";

export function TeamsPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const reloadDynasties = useDynastyStore((state) => state.load);
  const dynastyId = active?.dynasty.id ?? null;
  const startYear = active?.dynasty.startYear ?? null;
  const latestYear = active ? (active.latestSeasonYear ?? active.dynasty.startYear) : null;

  const [teams, setTeams] = useState<Team[] | null>(null);
  const [aliases, setAliases] = useState<TeamAlias[]>([]);
  const [conferences, setConferences] = useState<TeamConference[] | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [addingTo, setAddingTo] = useState<string | null>(null);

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

  const loadConferences = useCallback(async (id: number, year: number) => {
    try {
      setConferences(await listTeamConferences(id, year));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    setEditingId(null);
    setAddingTo(null);
    setYear(latestYear);
    if (dynastyId !== null) void load(dynastyId);
  }, [dynastyId, latestYear, load]);

  useEffect(() => {
    if (dynastyId !== null && year !== null) void loadConferences(dynastyId, year);
  }, [dynastyId, year, loadConferences]);

  const aliasesByTeam = useMemo(() => {
    const map = new Map<number, TeamAlias[]>();
    for (const alias of aliases) map.set(alias.teamId, [...(map.get(alias.teamId) ?? []), alias]);
    return map;
  }, [aliases]);

  const groups = useMemo(() => groupByConference(teams ?? [], conferences ?? []), [teams, conferences]);

  const query = search.trim().toLowerCase();
  const matches = useCallback(
    (team: Team) => {
      if (!query) return true;
      const names = [
        team.schoolName,
        team.nickname,
        team.abbreviation,
        ...(aliasesByTeam.get(team.id) ?? []).map((a) => a.alias),
      ];
      return names.some((name) => name?.toLowerCase().includes(query));
    },
    [query, aliasesByTeam],
  );

  if (!active) {
    return (
      <>
        <PageHeader
          title="Teams"
          description="Each season's conferences, team names, and the other names the game uses."
        />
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
  const years = changeYears(startYear!, active.latestSeasonYear);
  const shownCount = groups.reduce((n, g) => n + g.teams.filter((t) => matches(t.team)).length, 0);

  async function reload(id: number, year: number) {
    await Promise.all([load(id), loadConferences(id, year)]);
  }

  return (
    <>
      <PageHeader
        title="Teams"
        description="Each season's conferences. When the game realigns them, pick the first season of the change and move a school, or add one with the + by its new conference; earlier seasons keep theirs. Fix a team's names, put a custom team (made in Team Builder) in a school's place, and add the other names the game shows for it (such as TERPS) so screenshots can be matched."
      />

      {error && (
        <p role="alert" className="mb-4 text-sm text-muted-foreground">
          {error}
        </p>
      )}

      {teams && conferences && year !== null && (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-4">
            <div className="grid gap-2">
              <Label htmlFor="team-season">Season</Label>
              <NativeSelect
                id="team-season"
                className="w-48"
                value={year}
                onChange={(e) => {
                  setEditingId(null);
                  setAddingTo(null);
                  setYear(Number(e.target.value));
                }}
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y > latestYear! ? `${y} (next season)` : y}
                  </option>
                ))}
              </NativeSelect>
            </div>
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
            <p className="pb-2 text-sm text-muted-foreground">
              {shownCount} of {teams.length} teams
            </p>
          </div>

          <div className="grid items-start gap-4 xl:grid-cols-2">
            {groups.map((group) => {
              const shown = group.teams.filter((t) => matches(t.team));
              if (query && shown.length === 0) return null;
              return (
                <ConferenceCard
                  key={group.name}
                  group={group}
                  shown={shown}
                  year={year}
                  ownTeamId={ownTeamId}
                  aliasesByTeam={aliasesByTeam}
                  editingId={editingId}
                  onEdit={setEditingId}
                  adding={addingTo === group.name}
                  onAdding={(open) => setAddingTo(open ? group.name : null)}
                  otherTeams={groups.filter((g) => g.name !== group.name && g.name !== FCS_GROUP)}
                  onMoved={(list) => {
                    setConferences(list);
                    void load(active.dynasty.id);
                  }}
                  onAdded={(team) => {
                    setAddingTo(null);
                    setEditingId(team.id);
                    void reload(active.dynasty.id, year);
                  }}
                  onTeamSaved={(saved, conferenceChanged) => {
                    setEditingId(null);
                    if (conferenceChanged) void reload(active.dynasty.id, year);
                    else setTeams((list) => list?.map((t) => (t.id === saved.id ? saved : t)) ?? list);
                    // The sidebar and dashboard show the coach's team name and conference.
                    if (saved.id === ownTeamId) void reloadDynasties();
                  }}
                  onAliasAdded={(alias) => setAliases((list) => [...list, alias])}
                  onAliasRemoved={(id) => setAliases((list) => list.filter((a) => a.id !== id))}
                />
              );
            })}
          </div>
          {query && shownCount === 0 && <p className="py-6 text-sm text-muted-foreground">No teams match.</p>}
        </>
      )}
    </>
  );
}

function movedText(conference: TeamConference | undefined, year: number): string | null {
  if (!conference?.moved) return null;
  return conference.previous ? `New in ${year}, from ${conference.previous}` : `New in ${year}`;
}

function ConferenceCard({
  group,
  shown,
  year,
  ownTeamId,
  aliasesByTeam,
  editingId,
  onEdit,
  adding,
  onAdding,
  otherTeams,
  onMoved,
  onAdded,
  onTeamSaved,
  onAliasAdded,
  onAliasRemoved,
}: {
  group: ConferenceGroup;
  shown: ConferenceGroup["teams"];
  year: number;
  ownTeamId: number | null;
  aliasesByTeam: Map<number, TeamAlias[]>;
  editingId: number | null;
  onEdit: (id: number | null) => void;
  adding: boolean;
  onAdding: (open: boolean) => void;
  otherTeams: ConferenceGroup[];
  onMoved: (list: TeamConference[]) => void;
  onAdded: (team: Team) => void;
  onTeamSaved: (team: Team, conferenceChanged: boolean) => void;
  onAliasAdded: (alias: TeamAlias) => void;
  onAliasRemoved: (aliasId: number) => void;
}) {
  const headingId = `conference-${group.name.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <Card className="gap-0 py-0" aria-labelledby={headingId} role="region">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h2 id={headingId} className="text-sm font-semibold">
          {group.name}
          <span className="ml-2 font-normal text-muted-foreground">
            {group.teams.length} {group.teams.length === 1 ? "team" : "teams"}
          </span>
        </h2>
        {group.open && (
          <Button
            variant={adding ? "secondary" : "ghost"}
            size="sm"
            aria-label={`Add a school to ${group.name}`}
            aria-expanded={adding}
            onClick={() => onAdding(!adding)}
          >
            <Plus />
          </Button>
        )}
      </div>
      {adding && (
        <AddToConference
          conference={group.name}
          year={year}
          otherTeams={otherTeams}
          onMoved={(list) => {
            onAdding(false);
            onMoved(list);
          }}
          onAdded={onAdded}
          onClose={() => onAdding(false)}
        />
      )}
      {group.teams.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">No schools in {year}.</p>
      ) : (
        <table className="w-full text-sm">
          <caption className="sr-only">{`${group.name} teams`}</caption>
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">
                School
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Nickname
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Abbr.
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                Other names
              </th>
              <th scope="col" className="px-4 py-2">
                <span className="sr-only">Edit</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {shown.map(({ team, conference }) => {
              const teamAliases = aliasesByTeam.get(team.id) ?? [];
              const moved = movedText(conference, year);
              return (
                <Fragment key={team.id}>
                  <tr>
                    <td className="px-4 py-2 font-medium">
                      {team.schoolName}
                      {team.id === ownTeamId && (
                        <Badge variant="outline" className="ml-2">
                          Your team
                        </Badge>
                      )}
                      {team.replacedSchool && (
                        <Badge variant="secondary" className="ml-2" title={`Took ${team.replacedSchool}'s place`}>
                          Custom
                        </Badge>
                      )}
                      {moved && (
                        <Badge variant="secondary" className="ml-2">
                          {moved}
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-2">{team.nickname}</td>
                    <td className="px-4 py-2">{team.abbreviation}</td>
                    <td className="px-4 py-2 text-muted-foreground">{teamAliases.map((a) => a.alias).join(", ")}</td>
                    <td className="px-4 py-1 text-right">
                      {editingId !== team.id && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Edit ${team.schoolName}`}
                          onClick={() => onEdit(team.id)}
                        >
                          <Pencil />
                        </Button>
                      )}
                    </td>
                  </tr>
                  {editingId === team.id && (
                    <tr className="bg-muted/30">
                      <td colSpan={5} className="px-4 py-4">
                        <TeamEditor
                          team={team}
                          year={year}
                          conference={conference?.conference ?? team.conference}
                          aliases={teamAliases}
                          onDone={() => onEdit(null)}
                          onTeamSaved={onTeamSaved}
                          onAliasAdded={onAliasAdded}
                          onAliasRemoved={onAliasRemoved}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </Card>
  );
}

/** The + panel: move a school from another conference into this one, or add a new school to it. */
function AddToConference({
  conference,
  year,
  otherTeams,
  onMoved,
  onAdded,
  onClose,
}: {
  conference: string;
  year: number;
  otherTeams: ConferenceGroup[];
  onMoved: (list: TeamConference[]) => void;
  onAdded: (team: Team) => void;
  onClose: () => void;
}) {
  const dynastyId = useActiveDynasty()?.dynasty.id ?? null;
  const [teamId, setTeamId] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [busy, setBusy] = useState(false);
  const moving = useFormErrors();
  const adding = useFormErrors();

  async function move(event: FormEvent) {
    event.preventDefault();
    moving.clear();
    if (!teamId) {
      moving.show(new Error("Choose a school to move."), []);
      return;
    }
    setBusy(true);
    try {
      onMoved(await moveTeamConference(Number(teamId), { fromYear: year, conference }));
    } catch (e) {
      moving.show(e, ["conference", "fromYear"]);
    } finally {
      setBusy(false);
    }
  }

  async function add(event: FormEvent) {
    event.preventDefault();
    adding.clear();
    if (dynastyId === null) return;
    setBusy(true);
    try {
      onAdded(await addTeam(dynastyId, { schoolName, nickname: null, abbreviation: null, conference }, year));
    } catch (e) {
      adding.show(e, ["schoolName"]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 border-b bg-muted/30 px-4 py-4">
      <form
        onSubmit={move}
        noValidate
        aria-label={`Move a school to ${conference}`}
        className="grid content-start gap-2"
      >
        <Label htmlFor={`move-${conference}`}>Move a school here from {year} on</Label>
        <div className="flex gap-2">
          <NativeSelect
            id={`move-${conference}`}
            className="flex-1"
            value={teamId}
            onChange={(e) => setTeamId(e.target.value)}
          >
            <option value="">Choose a school</option>
            {otherTeams
              .filter((g) => g.teams.length > 0)
              .map((g) => (
                <optgroup key={g.name} label={g.name}>
                  {g.teams.map(({ team }) => (
                    <option key={team.id} value={team.id}>
                      {team.schoolName}
                    </option>
                  ))}
                </optgroup>
              ))}
          </NativeSelect>
          <Button type="submit" variant="outline" disabled={busy}>
            <ArrowRightLeft />
            Move
          </Button>
        </div>
        {(moving.formError ?? moving.errors.conference ?? moving.errors.fromYear) && (
          <p role="alert" className="text-sm text-destructive">
            {moving.formError ?? moving.errors.conference ?? moving.errors.fromYear}
          </p>
        )}
      </form>
      <form
        onSubmit={add}
        noValidate
        aria-label={`Add a new school to ${conference}`}
        className="grid content-start gap-2"
      >
        <Label htmlFor={`new-${conference}`}>Or add a new school</Label>
        <div className="flex gap-2">
          <Input
            id={`new-${conference}`}
            placeholder="School name"
            value={schoolName}
            aria-invalid={adding.errors.schoolName ? true : undefined}
            onChange={(e) => setSchoolName(e.target.value)}
          />
          <Button type="submit" variant="outline" disabled={busy}>
            <Plus />
            Add
          </Button>
        </div>
        {(adding.errors.schoolName ?? adding.formError) && (
          <p role="alert" className="text-sm text-destructive">
            {adding.errors.schoolName ?? adding.formError}
          </p>
        )}
      </form>
      <div>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}

function TeamEditor({
  team,
  year,
  conference: seasonConference,
  aliases,
  onDone,
  onTeamSaved,
  onAliasAdded,
  onAliasRemoved,
}: {
  team: Team;
  year: number;
  /** The team's conference in the season shown. */
  conference: string | null;
  aliases: TeamAlias[];
  onDone: () => void;
  onTeamSaved: (team: Team, conferenceChanged: boolean) => void;
  onAliasAdded: (alias: TeamAlias) => void;
  onAliasRemoved: (aliasId: number) => void;
}) {
  const [schoolName, setSchoolName] = useState(team.schoolName);
  const [nickname, setNickname] = useState(team.nickname ?? "");
  const [abbreviation, setAbbreviation] = useState(team.abbreviation ?? "");
  const [conference, setConference] = useState(seasonConference ?? "");
  const [newAlias, setNewAlias] = useState("");
  const [saving, setSaving] = useState(false);
  const details = useFormErrors();
  const names = useFormErrors();

  async function save(event: FormEvent) {
    event.preventDefault();
    details.clear();
    setSaving(true);
    try {
      const conferenceChanged = !team.fcs && conference !== (seasonConference ?? "");
      // Names first, keeping the conference the team is in now; a new conference counts from the season shown.
      const saved = await updateTeam(team.id, {
        schoolName,
        nickname: nickname.trim() || null,
        abbreviation: abbreviation.trim() || null,
        conference: team.conference,
      });
      if (conferenceChanged) {
        await moveTeamConference(team.id, { fromYear: year, conference: conference || null });
      }
      onTeamSaved(saved, conferenceChanged);
    } catch (e) {
      details.show(e, ["schoolName", "nickname", "abbreviation", "conference", "fromYear"]);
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
            label={`Conference from ${year} on`}
            error={details.errors.conference ?? details.errors.fromYear}
            hint={`Seasons before ${year} keep theirs.`}
          >
            <NativeSelect value={conference} onChange={(e) => setConference(e.target.value)}>
              {CONFERENCES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="">{NO_CONFERENCE}</option>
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
            Names the game shows for {team.fcs ? "FCS schools" : team.schoolName} on its screens, such as a short name
            or all capitals. Each name can belong to only one team.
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

      {!team.fcs && <CustomTeamSection team={team} onTeamSaved={(saved) => onTeamSaved(saved, true)} />}
    </div>
  );
}

/**
 * A custom team (the game's Team Builder) takes a school's place, as in the game: the school's row takes the custom
 * team's names and keeps its conference history. Only while nothing is recorded for the school.
 */
function CustomTeamSection({ team, onTeamSaved }: { team: Team; onTeamSaved: (team: Team) => void }) {
  const [open, setOpen] = useState(false);
  const [schoolName, setSchoolName] = useState("");
  const [nickname, setNickname] = useState("");
  const [abbreviation, setAbbreviation] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useFormErrors();

  async function replace(event: FormEvent) {
    event.preventDefault();
    form.clear();
    setBusy(true);
    try {
      onTeamSaved(
        await replaceWithCustomTeam(team.id, {
          schoolName,
          nickname: nickname.trim() || null,
          abbreviation: abbreviation.trim() || null,
        }),
      );
    } catch (e) {
      form.show(e, ["customSchoolName", "customNickname", "customAbbreviation"]);
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    form.clear();
    setBusy(true);
    try {
      onTeamSaved(await restoreReplacedSchool(team.id));
    } catch (e) {
      form.show(e, []);
    } finally {
      setBusy(false);
    }
  }

  const error = form.formError && (
    <p role="alert" className="text-sm text-destructive lg:col-span-2">
      {form.formError}
    </p>
  );

  if (team.replacedSchool) {
    return (
      <div className="grid gap-2 border-t pt-4 lg:col-span-2">
        <h3 className="text-sm font-medium">Custom team</h3>
        <p className="text-xs text-muted-foreground">
          Made in Team Builder; it took {team.replacedSchool}&apos;s place and conference. Rename it above. It uses the
          app&apos;s own colors.
        </p>
        <div>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void restore()}>
            Bring back {team.replacedSchool}
          </Button>
        </div>
        {error}
      </div>
    );
  }

  return (
    <div className="grid gap-3 border-t pt-4 lg:col-span-2">
      <div>
        <h3 className="text-sm font-medium">Custom team</h3>
        <p className="text-xs text-muted-foreground">
          In the game, a team made in Team Builder takes a school&apos;s place, with its conference and schedule. Only a
          school with nothing recorded yet can be replaced.
        </p>
      </div>
      {open ? (
        <form
          onSubmit={replace}
          noValidate
          aria-label={`Replace ${team.schoolName} with a custom team`}
          className="grid gap-4 sm:grid-cols-3"
        >
          <Field label="Custom team's school" error={form.errors.customSchoolName}>
            <Input value={schoolName} maxLength={60} onChange={(e) => setSchoolName(e.target.value)} />
          </Field>
          <Field label="Mascot" error={form.errors.customNickname}>
            <Input value={nickname} maxLength={60} onChange={(e) => setNickname(e.target.value)} />
          </Field>
          <Field label="Abbreviation" error={form.errors.customAbbreviation}>
            <Input value={abbreviation} maxLength={10} onChange={(e) => setAbbreviation(e.target.value)} />
          </Field>
          <div className="flex gap-2 sm:col-span-3">
            <Button type="submit" disabled={busy}>
              Replace {team.schoolName}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
          {error}
        </form>
      ) : (
        <div>
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
            Replace with a custom team
          </Button>
        </div>
      )}
    </div>
  );
}
