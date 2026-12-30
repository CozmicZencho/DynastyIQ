import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";

import { Field } from "@/components/Field";
import { ReadingWidth } from "@/components/layout/ReadingWidth";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { coachRoleLabel } from "@/lib/format";
import { listFbsTeams } from "@/services/dynasties";
import { CommandError } from "@/services/tauri";
import { useDynastyStore } from "@/stores/dynastyStore";
import type { CoachRole, FbsTeam } from "@/types/dynasty";

const DEFAULT_GAME_TITLE = "College Football 26";
const ROLES: CoachRole[] = ["head_coach", "offensive_coordinator", "defensive_coordinator"];

interface FormValues {
  name: string;
  gameTitle: string;
  startYear: string;
  firstName: string;
  lastName: string;
  schoolName: string;
  role: CoachRole;
  customSchoolName: string;
  customNickname: string;
  customAbbreviation: string;
}

type Errors = Partial<Record<keyof FormValues, string>>;

/** Groups teams by conference, keeping the order they arrive in. */
function byConference(teams: FbsTeam[]): [string, FbsTeam[]][] {
  const groups = new Map<string, FbsTeam[]>();
  for (const team of teams) {
    const group = groups.get(team.conference) ?? [];
    group.push(team);
    groups.set(team.conference, group);
  }
  return [...groups];
}

/** Checks what the browser can check; the backend checks everything again. */
function checkForm(values: FormValues, custom: boolean): Errors {
  const errors: Errors = {};
  if (!values.name.trim()) errors.name = "Enter a dynasty name.";
  if (!/^\d{4}$/.test(values.startYear.trim())) errors.startYear = "Enter a year, such as 2026.";
  if (!values.firstName.trim()) errors.firstName = "Enter a first name.";
  if (!values.lastName.trim()) errors.lastName = "Enter a last name.";
  if (!values.schoolName)
    errors.schoolName = custom ? "Choose the school your custom team replaces." : "Choose a team.";
  if (custom && !values.customSchoolName.trim()) errors.customSchoolName = "Enter your custom team's school name.";
  return errors;
}

export function NewDynastyPage() {
  const navigate = useNavigate();
  const start = useDynastyStore((state) => state.start);
  const [teams, setTeams] = useState<FbsTeam[] | null>(null);
  const [teamsError, setTeamsError] = useState<string | null>(null);
  const [values, setValues] = useState<FormValues>({
    name: "",
    gameTitle: DEFAULT_GAME_TITLE,
    startYear: String(new Date().getFullYear()),
    firstName: "",
    lastName: "",
    schoolName: "",
    role: "head_coach",
    customSchoolName: "",
    customNickname: "",
    customAbbreviation: "",
  });
  const [custom, setCustom] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    listFbsTeams()
      .then(setTeams)
      .catch((error: Error) => setTeamsError(error.message));
  }, []);

  const conferences = useMemo(() => (teams ? byConference(teams) : []), [teams]);

  const change = (field: keyof FormValues) => (event: { target: { value: string } }) => {
    setValues((current) => ({ ...current, [field]: event.target.value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const found = checkForm(values, custom);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      await start({
        name: values.name,
        gameTitle: values.gameTitle.trim() || null,
        startYear: Number(values.startYear),
        coach: { firstName: values.firstName, lastName: values.lastName, archetype: null, notes: null },
        schoolName: values.schoolName,
        role: values.role,
        customTeam: custom
          ? {
              schoolName: values.customSchoolName,
              nickname: values.customNickname.trim() || null,
              abbreviation: values.customAbbreviation.trim() || null,
            }
          : null,
      });
      navigate("/");
    } catch (error) {
      const field = error instanceof CommandError ? error.field : undefined;
      if (field && field in values) {
        setErrors({ [field]: (error as Error).message });
      } else {
        setFormError((error as Error).message);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <ReadingWidth>
      <PageHeader title="New dynasty" description="Set up your dynasty, your coach, and where your career begins." />

      <form onSubmit={submit} noValidate className="grid max-w-2xl gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Dynasty</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label="Dynasty name" error={errors.name}>
                <Input value={values.name} onChange={change("name")} placeholder="Fear the Turtle" maxLength={100} />
              </Field>
            </div>
            <Field label="Game" error={errors.gameTitle}>
              <Input value={values.gameTitle} onChange={change("gameTitle")} maxLength={100} />
            </Field>
            <Field label="First season" error={errors.startYear} hint="The year of your first season.">
              <Input value={values.startYear} onChange={change("startYear")} inputMode="numeric" maxLength={4} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Coach</CardTitle>
            <CardDescription>You can change jobs later; your first job starts in Week 0.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="First name" error={errors.firstName}>
              <Input value={values.firstName} onChange={change("firstName")} maxLength={50} autoComplete="off" />
            </Field>
            <Field label="Last name" error={errors.lastName}>
              <Input value={values.lastName} onChange={change("lastName")} maxLength={50} autoComplete="off" />
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={custom}
                onChange={(e) => {
                  setCustom(e.target.checked);
                  setErrors({});
                }}
                className="accent-primary"
              />
              My team is a custom team (made in Team Builder)
            </label>
            {custom && (
              <>
                <Field label="Custom team's school" error={errors.customSchoolName}>
                  <Input
                    value={values.customSchoolName}
                    onChange={change("customSchoolName")}
                    maxLength={60}
                    autoComplete="off"
                  />
                </Field>
                <Field label="Mascot" error={errors.customNickname}>
                  <Input value={values.customNickname} onChange={change("customNickname")} maxLength={60} />
                </Field>
                <Field
                  label="Abbreviation"
                  error={errors.customAbbreviation}
                  hint="As the game shows it, such as on the scoreboard."
                >
                  <Input value={values.customAbbreviation} onChange={change("customAbbreviation")} maxLength={10} />
                </Field>
              </>
            )}
            <Field
              label={custom ? "School it replaces" : "Team"}
              error={errors.schoolName ?? teamsError ?? undefined}
              hint={
                custom
                  ? "The school whose place your team took in the game; your team plays in its conference."
                  : undefined
              }
            >
              <NativeSelect value={values.schoolName} onChange={change("schoolName")} disabled={!teams}>
                <option value="">{teams ? (custom ? "Choose a school" : "Choose a team") : "Loading teams…"}</option>
                {conferences.map(([conference, group]) => (
                  <optgroup key={conference} label={conference}>
                    {group.map((team) => (
                      <option key={team.schoolName} value={team.schoolName}>
                        {team.schoolName} {team.nickname}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </NativeSelect>
            </Field>
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm leading-none font-medium">Role</legend>
              {ROLES.map((role) => (
                <label key={role} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="role"
                    value={role}
                    checked={values.role === role}
                    onChange={change("role")}
                    className="accent-primary"
                  />
                  {coachRoleLabel(role)}
                </label>
              ))}
            </fieldset>
          </CardContent>
        </Card>

        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}

        <div className="flex gap-3">
          <Button type="submit" disabled={saving}>
            {saving ? "Starting…" : "Start dynasty"}
          </Button>
          <Button asChild variant="outline">
            <Link to="/dynasties">Cancel</Link>
          </Button>
        </div>
      </form>
    </ReadingWidth>
  );
}
