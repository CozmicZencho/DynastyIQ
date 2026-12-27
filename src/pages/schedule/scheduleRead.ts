import type { RecognizedSchedule } from "@/types/recognition";
import type { GamePhase, Location, ScheduleWeek } from "@/types/schedule";

/** The grid fields a schedule screenshot can fill. */
export type ReadField = "opponentId" | "location" | "score";

/** How one week of the grid shows what was read, until the schedule is saved. */
export interface WeekMarks {
  /** Fields filled from the screenshots. */
  filled: Set<ReadField>;
  /** Fields to check: the reader flagged them, or they couldn't be filled. */
  flagged: Set<ReadField>;
  confidence: Partial<Record<ReadField, number>>;
  /** Notes for this week, as sentences. */
  notes: string[];
}

/** The parts of a grid row a screenshot can change. */
export interface ReadDraft {
  week: number;
  opponentId: string;
  location: Location;
  phase: GamePhase;
  teamScore: string;
  opponentScore: string;
}

/**
 * Fills grid rows with what was read from schedule screenshots. Weeks the screenshots don't show are left alone, and
 * so is anything the reader couldn't settle:
 *
 * - An opponent that matched no team keeps the current opponent, with a note. So does a game with statistics that the
 *   screenshot shows against someone else: the user picks the new opponent if the saved one was wrong.
 * - A bye on the screenshot doesn't remove a game already on the schedule; it gets a note instead, because clearing
 *   the opponent deletes the game when the schedule is saved.
 * - "vs" means a home game, but neutral-site games show "vs" too, so a neutral game stays neutral. The national
 *   championship comes as a neutral-site playoff game.
 * - A game not yet played keeps any score already typed.
 */
export function applyScheduleRead<D extends ReadDraft>(
  drafts: D[],
  weeks: ScheduleWeek[],
  read: RecognizedSchedule,
): { drafts: D[]; marks: Map<number, WeekMarks> } {
  const marks = new Map<number, WeekMarks>();
  const byWeek = new Map(read.weeks.map((w) => [w.week, w]));
  const next = drafts.map((draft) => {
    const shown = byWeek.get(draft.week);
    if (!shown) return draft;
    const week = weeks.find((w) => w.week === draft.week);
    const mark: WeekMarks = { filled: new Set(), flagged: new Set(), confidence: {}, notes: [] };
    marks.set(draft.week, mark);
    for (const field of ["opponentId", "location", "score"] as const) {
      const confidence = shown.confidence[field];
      if (confidence !== undefined) mark.confidence[field] = confidence;
    }
    for (const issue of shown.issues) {
      if (issue.field === "opponentId" || issue.field === "location" || issue.field === "score") {
        mark.flagged.add(issue.field);
      }
      mark.notes.push(issue.message);
    }

    if (shown.bye) {
      if (draft.opponentId !== "") {
        mark.flagged.add("opponentId");
        mark.notes.push(
          "The screenshot shows a bye this week. If this game is no longer on the schedule, clear its opponent.",
        );
      }
      return draft;
    }

    const updated = { ...draft };
    const locked = week?.game?.hasStats ?? false;
    if (shown.opponentId !== null) {
      const id = String(shown.opponentId);
      if (locked && draft.opponentId !== id) {
        mark.flagged.add("opponentId");
        mark.notes.push(
          `The screenshot shows ${shown.opponentShown ?? "another opponent"}, but this game already has statistics. If its opponent is wrong, pick the right one; the box score moves with it.`,
        );
      } else {
        updated.opponentId = id;
        mark.filled.add("opponentId");
      }
    } else {
      mark.flagged.add("opponentId");
    }
    if (shown.location !== null) {
      if (!(shown.location === "home" && draft.location === "neutral")) {
        updated.location = shown.location;
        mark.filled.add("location");
      }
    } else {
      mark.flagged.add("location");
    }
    if (shown.phase !== null) updated.phase = shown.phase;
    if (shown.teamScore !== null && shown.opponentScore !== null) {
      updated.teamScore = String(shown.teamScore);
      updated.opponentScore = String(shown.opponentScore);
      mark.filled.add("score");
    }
    return updated;
  });
  return { drafts: next, marks };
}
