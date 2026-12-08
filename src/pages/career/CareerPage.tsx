import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import { Briefcase, Plus, Undo2 } from "lucide-react";

import { Field } from "@/components/Field";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/input";
import { coachRoleLabel } from "@/lib/format";
import { getCareer, leaveJob, recordNewJob, undoJobChange } from "@/services/career";
import { getSeasonCalendar, listSeasons, listTeams } from "@/services/schedule";
import { CommandError } from "@/services/tauri";
import { useActiveDynasty, useDynastyStore } from "@/stores/dynastyStore";
import type { Career, CareerJob, LeaveReason } from "@/types/career";
import type { CoachRole, Team } from "@/types/dynasty";
import type { CalendarWeek, Season } from "@/types/schedule";

const ROLES: CoachRole[] = ["head_coach", "offensive_coordinator", "defensive_coordinator"];
const LEAVE_REASONS: { value: LeaveReason; label: string }[] = [
  { value: "fired", label: "Fired" },
  { value: "resigned", label: "Resigned" },
  { value: "retired", label: "Retired" },
];

type Panel = "none" | "new-job" | "leave" | "undo";

export function CareerPage() {
  const active = useActiveDynasty();
  const dynastyStatus = useDynastyStore((state) => state.status);
  const reloadDynasties = useDynastyStore((state) => state.load);
  const dynastyId = active?.dynasty.id ?? null;

  const [career, setCareer] = useState<Career | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [calendar, setCalendar] = useState<CalendarWeek[]>([]);
  const [panel, setPanel] = useState<Panel>("none");
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (id: number) => {
    try {
      const [career, seasons, teams, calendar] = await Promise.all([
        getCareer(id),
        listSeasons(id),
        listTeams(id),
        getSeasonCalendar(),
      ]);
      setCareer(career);
      setSeasons(seasons);
      setTeams(teams.filter((t) => !t.fcs));
      setCalendar(calendar);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (dynastyId !== null) void load(dynastyId);
  }, [dynastyId, load]);

  /** After a change: show the new career, and refresh the dashboard and sidebar. */
  function changed(next: Career, text: string) {
    setCareer(next);
    setPanel("none");
    setNotice(text);
    if (dynastyId !== null) void load(dynastyId);
    void reloadDynasties();
  }

  if (!active) {
    return (
      <>
        <PageHeader title="Career" description="Your coach's jobs and record." />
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

  const current = career?.jobs.find((job) => job.stint.endReason === null) ?? null;
  const weekLabel = (week: number) => calendar.find((w) => w.week === week)?.label ?? `Week ${week}`;

  return (
    <>
      <PageHeader
        title="Career"
        description={
          career
            ? `Coach ${career.coach.firstName} ${career.coach.lastName} · ${career.record.wins}–${career.record.losses} career`
            : "Your coach's jobs and record."
        }
      />

      {error && (
        <p role="alert" className="mb-4 text-sm text-muted-foreground">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="mb-4 text-sm text-muted-foreground">
          {notice}
        </p>
      )}

      {career && (
        <div className="space-y-6">
          <Card className="py-0">
            <table className="w-full text-sm">
              <caption className="sr-only">Coaching jobs</caption>
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3 font-medium">Seasons</th>
                  <th scope="col" className="px-4 py-3 font-medium">Team</th>
                  <th scope="col" className="px-4 py-3 font-medium">Role</th>
                  <th scope="col" className="px-4 py-3 font-medium">Record</th>
                  <th scope="col" className="px-4 py-3 font-medium">How it ended</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {career.jobs.map((job) => (
                  <JobRow key={job.stint.id} job={job} weekLabel={weekLabel} />
                ))}
              </tbody>
            </table>
          </Card>

          {panel === "none" && (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => setPanel("new-job")}>
                <Briefcase />
                Record a new job
              </Button>
              {current && (
                <Button variant="outline" onClick={() => setPanel("leave")}>
                  Leave {current.team.schoolName}
                </Button>
              )}
              {career.lastChange && (
                <Button variant="ghost" onClick={() => setPanel("undo")}>
                  <Undo2 />
                  {career.lastChange}
                </Button>
              )}
            </div>
          )}

          {panel === "new-job" && (
            <NewJobForm
              career={career}
              current={current}
              seasons={seasons}
              teams={teams}
              onCancel={() => setPanel("none")}
              onSaved={(next, team, year) => changed(next, `Recorded the move to ${team}. The new job starts in Week 0 of ${year}.`)}
            />
          )}
          {panel === "leave" && current && (
            <LeaveForm
              career={career}
              current={current}
              seasons={seasons}
              calendar={calendar}
              onCancel={() => setPanel("none")}
              onSaved={(next) => changed(next, `Recorded leaving ${current.team.schoolName}.`)}
            />
          )}
          {panel === "undo" && career.lastChange && (
            <UndoConfirm
              career={career}
              onCancel={() => setPanel("none")}
              onSaved={(next) => changed(next, "Undone.")}
            />
          )}
        </div>
      )}
    </>
  );
}

/** "2026", "2026–2028", or "2027–present". */
function yearsOf(job: CareerJob): string {
  const { startYear, endYear } = job.stint;
  if (endYear === null) return `${startYear}–present`;
  return endYear === startYear ? String(startYear) : `${startYear}–${endYear}`;
}

function JobRow({ job, weekLabel }: { job: CareerJob; weekLabel: (week: number) => string }) {
  const { stint } = job;
  let ended: ReactNode;
  switch (stint.endReason) {
    case null:
      ended = <Badge>Current</Badge>;
      break;
    case "hired_away":
      ended = `Hired away after ${stint.endYear}`;
      break;
    case "promoted":
      ended = `Promoted after ${stint.endYear}`;
      break;
    case "fired":
      ended = `Fired after ${weekLabel(stint.endWeek ?? 0)}, ${stint.endYear}`;
      break;
    case "resigned":
      ended = `Resigned after ${weekLabel(stint.endWeek ?? 0)}, ${stint.endYear}`;
      break;
    case "retired":
      ended = `Retired after ${stint.endYear}`;
      break;
  }
  return (
    <tr>
      <td className="px-4 py-3 whitespace-nowrap">{yearsOf(job)}</td>
      <td className="px-4 py-3 font-medium">{job.team.schoolName}</td>
      <td className="px-4 py-3">{coachRoleLabel(stint.role)}</td>
      <td className="px-4 py-3 tabular-nums">
        {job.record.wins}–{job.record.losses}
      </td>
      <td className="px-4 py-3 text-muted-foreground">{ended}</td>
    </tr>
  );
}

/** Messages from the backend, put next to the field they name when there is one. */
function useErrors() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  return {
    errors,
    formError,
    clear: () => {
      setErrors({});
      setFormError(null);
    },
    show: (e: unknown, fields: string[]) => {
      const field = e instanceof CommandError ? e.field : undefined;
      if (field && fields.includes(field)) setErrors({ [field]: (e as Error).message });
      else setFormError((e as Error).message);
    },
  };
}

function FormCard({
  title,
  description,
  label,
  onSubmit,
  saving,
  submitText,
  formError,
  onCancel,
  children,
}: {
  title: string;
  description: string;
  label: string;
  onSubmit: (event: FormEvent) => void;
  saving: boolean;
  submitText: string;
  formError: string | null;
  onCancel: () => void;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate aria-label={label} className="grid max-w-2xl gap-4 sm:grid-cols-2">
          {children}
          {formError && (
            <p role="alert" className="text-sm text-destructive sm:col-span-2">
              {formError}
            </p>
          )}
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={saving}>
              {submitText}
            </Button>
            <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function NewJobForm({
  career,
  current,
  seasons,
  teams,
  onCancel,
  onSaved,
}: {
  career: Career;
  current: CareerJob | null;
  seasons: Season[];
  teams: Team[];
  onCancel: () => void;
  onSaved: (career: Career, team: string, startYear: number) => void;
}) {
  // A new job can be recorded in the current job's first season or later.
  const earliest = current?.stint.startYear ?? career.jobs[career.jobs.length - 1]?.stint.endYear ?? 0;
  const choices = seasons.filter((s) => s.year >= earliest);
  const [seasonId, setSeasonId] = useState(String(choices[choices.length - 1]?.id ?? ""));
  const [teamId, setTeamId] = useState("");
  const [role, setRole] = useState<CoachRole>(current?.stint.role ?? "head_coach");
  const [saving, setSaving] = useState(false);
  const { errors, formError, clear, show } = useErrors();
  const groups = useMemo(() => {
    const map = new Map<string, Team[]>();
    for (const team of teams) {
      const key = team.conference ?? "Other";
      map.set(key, [...(map.get(key) ?? []), team]);
    }
    return [...map].sort(([a], [b]) => a.localeCompare(b));
  }, [teams]);
  const season = seasons.find((s) => String(s.id) === seasonId);

  async function submit(event: FormEvent) {
    event.preventDefault();
    clear();
    if (!teamId) {
      show(new CommandError("Choose a team.", "validation", "teamId"), ["teamId"]);
      return;
    }
    setSaving(true);
    try {
      const next = await recordNewJob(career.coach.id, {
        hiredInSeasonId: Number(seasonId),
        teamId: Number(teamId),
        role,
      });
      const team = teams.find((t) => String(t.id) === teamId)?.schoolName ?? "the new team";
      onSaved(next, team, (season?.year ?? 0) + 1);
    } catch (e) {
      show(e, ["hiredInSeasonId", "teamId", "role"]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <FormCard
      title="Record a new job"
      description="The game hires coaches at the end of a season. The new job starts in Week 0 of the next season; a new role at the same school is a promotion."
      label="Record a new job"
      onSubmit={submit}
      saving={saving}
      submitText="Record new job"
      formError={formError}
      onCancel={onCancel}
    >
      <Field
        label="Hired after the season"
        error={errors.hiredInSeasonId}
        hint={season ? `Starts in Week 0 of ${season.year + 1}.` : undefined}
      >
        <NativeSelect value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>
          {choices.map((s) => (
            <option key={s.id} value={s.id}>
              {s.year}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="New team" error={errors.teamId}>
        <NativeSelect value={teamId} onChange={(e) => setTeamId(e.target.value)}>
          <option value="">Choose a team</option>
          {groups.map(([conference, list]) => (
            <optgroup key={conference} label={conference}>
              {list.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.schoolName}
                </option>
              ))}
            </optgroup>
          ))}
        </NativeSelect>
      </Field>
      <fieldset className="grid gap-2 sm:col-span-2">
        <legend className="mb-2 text-sm leading-none font-medium">Role</legend>
        {ROLES.map((r) => (
          <label key={r} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="new-job-role"
              value={r}
              checked={role === r}
              onChange={() => setRole(r)}
              className="accent-primary"
            />
            {coachRoleLabel(r)}
          </label>
        ))}
        {errors.role && <p className="text-sm text-destructive">{errors.role}</p>}
      </fieldset>
    </FormCard>
  );
}

function LeaveForm({
  career,
  current,
  seasons,
  calendar,
  onCancel,
  onSaved,
}: {
  career: Career;
  current: CareerJob;
  seasons: Season[];
  calendar: CalendarWeek[];
  onCancel: () => void;
  onSaved: (career: Career) => void;
}) {
  const choices = seasons.filter((s) => s.year >= current.stint.startYear);
  const lastWeek = calendar[calendar.length - 1]?.week ?? 0;
  const [seasonId, setSeasonId] = useState(String(choices[choices.length - 1]?.id ?? ""));
  const [reason, setReason] = useState<LeaveReason>("fired");
  const [week, setWeek] = useState(String(lastWeek));
  const [saving, setSaving] = useState(false);
  const { errors, formError, clear, show } = useErrors();

  async function submit(event: FormEvent) {
    event.preventDefault();
    clear();
    setSaving(true);
    try {
      onSaved(await leaveJob(career.coach.id, { seasonId: Number(seasonId), week: Number(week), reason }));
    } catch (e) {
      show(e, ["week", "endWeek", "seasonId", "endSeasonId"]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <FormCard
      title={`Leave ${current.team.schoolName}`}
      description="A coach can be fired during the season. Games after the last week you coached stay on the schedule, greyed out, and do not count toward your record."
      label={`Leave ${current.team.schoolName}`}
      onSubmit={submit}
      saving={saving}
      submitText="Record leaving"
      formError={formError}
      onCancel={onCancel}
    >
      <Field label="Reason">
        <NativeSelect value={reason} onChange={(e) => setReason(e.target.value as LeaveReason)}>
          {LEAVE_REASONS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Season" error={errors.seasonId ?? errors.endSeasonId}>
        <NativeSelect value={seasonId} onChange={(e) => setSeasonId(e.target.value)}>
          {choices.map((s) => (
            <option key={s.id} value={s.id}>
              {s.year}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Last week coached" error={errors.week ?? errors.endWeek}>
        <NativeSelect value={week} onChange={(e) => setWeek(e.target.value)}>
          {calendar.map((w) => (
            <option key={w.week} value={w.week}>
              {w.label}
            </option>
          ))}
        </NativeSelect>
      </Field>
    </FormCard>
  );
}

function UndoConfirm({
  career,
  onCancel,
  onSaved,
}: {
  career: Career;
  onCancel: () => void;
  onSaved: (career: Career) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div role="group" aria-label="Confirm" className="flex flex-wrap items-center gap-3 rounded-md bg-muted p-3 text-sm">
      <p className="flex-1">
        {career.lastChange}? Seasons and games you entered are kept.
        {error && <span className="block text-destructive">{error}</span>}
      </p>
      <Button
        size="sm"
        disabled={saving}
        onClick={async () => {
          setSaving(true);
          try {
            onSaved(await undoJobChange(career.coach.id));
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setSaving(false);
          }
        }}
      >
        Yes, undo
      </Button>
      <Button size="sm" variant="outline" disabled={saving} onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}
