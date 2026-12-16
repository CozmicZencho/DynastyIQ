import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSchoolColors } from "@/hooks/useTeamTheme";
import { schoolColors, type TeamColors } from "@/lib/teamColors";
import { useActiveDynasty } from "@/stores/dynastyStore";
import { useUiStore } from "@/stores/uiStore";

/** Used to fill the pickers for a school DynastyIQ has no colors for: the app's own gold and black. */
const APP_COLORS: TeamColors = { primary: "#fcc631", secondary: "#090a0b" };

/** Turns the school-colors theme on or off, and lets the user pick their own colors for the current school. */
export function TeamColorsCard() {
  const schoolName = useActiveDynasty()?.currentJob?.team.schoolName ?? null;
  const enabled = useUiStore((state) => state.useTeamColors);
  const setEnabled = useUiStore((state) => state.setUseTeamColors);
  const setOverride = useUiStore((state) => state.setTeamColorOverride);
  const clearOverride = useUiStore((state) => state.clearTeamColorOverride);
  const { colors, overridden } = useSchoolColors(schoolName);
  const shown = colors ?? APP_COLORS;

  function pick(part: keyof TeamColors, value: string) {
    if (schoolName) setOverride(schoolName, { ...shown, [part]: value });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Team colors</CardTitle>
        <CardDescription>
          Buttons, links, page titles, and the sidebar take your coach's current school colors, and change when the
          coach takes a new job. Text stays readable: colors too dark or too light for the dark theme are adjusted.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-primary"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
          Use my school's colors
        </label>

        {!schoolName && (
          <p className="text-sm text-muted-foreground">
            Your coach has no current job in this dynasty, so DynastyIQ uses its own gold.
          </p>
        )}

        {schoolName && enabled && (
          <div className="space-y-3">
            {!colors && (
              <p className="text-sm text-muted-foreground">
                DynastyIQ has no colors for {schoolName}. Pick them below to use them.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-6">
              <ColorPicker
                label={`${schoolName} primary color`}
                text="Primary"
                value={shown.primary}
                onChange={(value) => pick("primary", value)}
              />
              <ColorPicker
                label={`${schoolName} secondary color`}
                text="Secondary"
                value={shown.secondary}
                onChange={(value) => pick("secondary", value)}
              />
              {overridden && (
                <Button variant="outline" size="sm" onClick={() => clearOverride(schoolName)}>
                  {schoolColors(schoolName) ? `Reset to ${schoolName}'s colors` : "Remove my colors"}
                </Button>
              )}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ColorPicker(props: { label: string; text: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="color"
        aria-label={props.label}
        className="h-8 w-10 cursor-pointer rounded border border-input bg-transparent p-0.5"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {props.text}
      <span className="font-mono text-xs text-muted-foreground uppercase">{props.value}</span>
    </label>
  );
}
