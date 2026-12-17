import { recordValue } from "@/pages/records/recordFormat";
import type { GameMoment } from "@/types/moments";

/** "A. Lopez" from a records book player. */
function playerName(moment: GameMoment): string | null {
  const p = moment.player;
  if (!p) return null;
  return p.firstName ? `${p.firstName.charAt(0)}. ${p.lastName}` : p.lastName;
}

/** A corner message for a game moment: a title and one line. */
export function momentMessage(moment: GameMoment): { title: string; body: string } {
  const value = recordValue(moment.value, moment.format);
  const previous = moment.previous === null ? null : recordValue(moment.previous, moment.format);
  const name = playerName(moment);
  const what = name ? `${name}, ${moment.label.toLowerCase()}` : moment.label;
  switch (moment.kind) {
    case "careerHigh":
      return {
        title: `Career high for ${name ?? "a player"}`,
        body: `${moment.label}: ${value}${previous ? ` (best before: ${previous})` : ""}.`,
      };
    case "careerRecord":
    case "programRecord": {
      const scope = moment.kind === "careerRecord" ? "coaching career" : moment.school.schoolName;
      const title = moment.tied ? `Ties the ${scope} record` : `New ${scope} record`;
      const was = previous && !moment.tied ? ` (was ${previous})` : "";
      return { title, body: `${what}: ${value}${was}.` };
    }
  }
}

/** The moments whose keys aren't in `before`: what a save just added. */
export function newMoments(before: GameMoment[], after: GameMoment[]): GameMoment[] {
  const seen = new Set(before.map((m) => m.key));
  return after.filter((m) => !seen.has(m.key));
}
