/** Matches `src-tauri/src/models/game_moments.rs`. */
import type { Team } from "./dynasty";
import type { RecordFormat, RecordPlayer } from "./records";

export type MomentKind = "careerRecord" | "programRecord" | "careerHigh";

/** A record a game set, or a player's career high in it. */
export interface GameMoment {
  kind: MomentKind;
  /** Tells moments apart, so only the new ones after a save get a message. */
  key: string;
  /** The record's name ("Most points scored") or the statistic ("Passing yards"). */
  label: string;
  value: number;
  format: RecordFormat;
  /** The value it beat or tied. */
  previous: number | null;
  /** Shares the record with another game. */
  tied: boolean;
  player: RecordPlayer | null;
  school: Team;
}
