import type { TeamGameStats } from "./games";

/**
 * Matches `src-tauri/src/recognition.rs` (`EngineStatus`) and `src-tauri/src/models/recognized.rs`.
 *
 * Whether screenshot recognition can run, returned by the Rust
 * `get_recognition_status` command.
 */
export interface RecognitionStatus {
  available: boolean;
  /** Where the engine was found: shipped with the app, a developer checkout, or nowhere. */
  source: "bundled" | "development" | "missing";
  engineVersion: string | null;
  /** A plain-English sentence for the Settings page. */
  message: string;
}

export type ScreenType = "box_score" | "passing" | "rushing" | "receiving";

/** One screenshot that was read. */
export interface RecognizedScreen {
  name: string;
  /** Null when it isn't a statistics screen the reader knows. */
  screenType: ScreenType | null;
  /** SHA-256 of the image file; kept when the box score is saved, to spot duplicates. */
  imageHash: string | null;
  /** Why nothing was read from it, as a sentence. */
  problem: string | null;
  /** Other games in this dynasty this screenshot was already read into. */
  earlierGameIds: number[];
  /** It was already read into this game. */
  readBefore: boolean;
}

/** The scoreboard and both box scores, from your team's side. Null means not read. */
export interface RecognizedBoxScore {
  teamScore: number | null;
  opponentScore: number | null;
  /** Points by period, quarters first, then overtimes. Empty when not read. */
  teamPeriods: (number | null)[];
  opponentPeriods: (number | null)[];
  team: TeamGameStats;
  opponent: TeamGameStats;
}

/** A value to check before saving. */
export interface RecognitionIssue {
  area: "score" | "box_score";
  side: "team" | "opponent" | null;
  /** The box score statistic (for example "rushAttempts"). */
  field: string | null;
  message: string;
}

/** What was read from a game's screenshots. Nothing is saved until you save the forms. */
export interface RecognizedGame {
  screens: RecognizedScreen[];
  boxScore: RecognizedBoxScore | null;
  issues: RecognitionIssue[];
  /** Set when the team names didn't identify the teams, so the columns may be swapped. */
  sideNote: string | null;
}

/** A fingerprint to keep once the values are saved. */
export interface ScreenshotImportInput {
  imageHash: string;
  screenType: ScreenType;
  teamShown: string | null;
}
