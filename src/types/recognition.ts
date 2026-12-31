import type { PlayoffRound, Poll } from "./rankings";
import type { StatCategory, TeamGameStats } from "./games";
import type { RosterEntryInput } from "./roster";
import type { SeasonCategory } from "./seasonStats";
import type { GamePhase, Location } from "./schedule";
import type { TeamRatings } from "./scouting";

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
  /** How many values it gave, and how many the reader was less sure of. Null when nothing was read. */
  summary: ScreenSummary | null;
}

export interface ScreenSummary {
  values: number;
  /** Read, but below the "sure" level (`REVIEW_CONFIDENCE` in `src/lib/confidence.ts`). */
  fairlySure: number;
  /** Below the "clear" level; each also comes with an issue. */
  unclear: number;
}

/** How sure the reader was of each value it read, from 0 to 1. */
export interface ReadConfidence {
  score: number | null;
  /** Aligned with the periods. */
  periods: (number | null)[];
  /** Keyed like `TeamGameStats`. */
  stats: Partial<Record<string, number>>;
}

/** The scoreboard and both box scores, from your team's side. Null means not read. */
export interface RecognizedBoxScore {
  teamScore: number | null;
  opponentScore: number | null;
  /** Points by period, quarters first, then overtimes. Empty when not read. */
  teamPeriods: (number | null)[];
  opponentPeriods: (number | null)[];
  /** Each team's rank from the circle by its logo; null when the screen showed none (unranked, or cropped out). */
  teamRank: number | null;
  opponentRank: number | null;
  team: TeamGameStats;
  opponent: TeamGameStats;
  teamConfidence: ReadConfidence;
  opponentConfidence: ReadConfidence;
}

/** A value to check before saving. */
export interface RecognitionIssue {
  /** The scoreboard, the box score table, or a player table as a whole. */
  area: "score" | "box_score" | StatCategory;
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
  /** Your team's player lines from the passing, rushing and receiving screens. */
  players: Record<StatCategory, RecognizedLine[]>;
}

/** Who a name on a player screen is. Matches `NameMatch` in `src-tauri/src/models/player_names.rs`. */
export type NameMatch =
  | { kind: "roster"; playerId: number }
  /** On last season's roster only; choosing them brings them back. */
  | { kind: "returning"; playerId: number }
  | { kind: "several"; playerIds: number[] }
  | { kind: "none" };

/** One player row read from a player statistics screen. */
export interface RecognizedLine {
  /** The name as the screen shows it, like "R.Phenix". */
  screenName: string;
  player: NameMatch;
  /** Keyed like the player line fields (`yards`, `brokenTackles`); null when not read. */
  values: Record<string, number | null>;
  /** Values to check; `field` is null for the whole row. */
  issues: { field: string | null; message: string }[];
  /** How sure the reader was of each value read, from 0 to 1, keyed like `values`. */
  confidence: Partial<Record<string, number>>;
}

/** A fingerprint to keep once the values are saved. */
export interface ScreenshotImportInput {
  imageHash: string;
  screenType: ScreenType;
  teamShown: string | null;
}

/** One week read from the schedule screen. Matches `RecognizedWeek` in `src-tauri/src/models/recognized_schedule.rs`. */
export interface RecognizedWeek {
  week: number;
  bye: boolean;
  /** The opponent's name as the screen shows it. */
  opponentShown: string | null;
  /** The dynasty team that name matched, if any. */
  opponentId: number | null;
  location: Location | null;
  /** The final score from your team's side; null for a game not yet played. */
  teamScore: number | null;
  opponentScore: number | null;
  /** Set only when the week's label settles it: the national championship is a playoff game. */
  phase: GamePhase | null;
  /** How sure the reader was, keyed by grid field: `opponentId`, `location`, `score`. */
  confidence: Partial<Record<string, number>>;
  /** Values to check, keyed like `confidence`. */
  issues: { field: string | null; message: string }[];
}

/** What was read from schedule screenshots. Nothing is saved until you save the schedule. */
export interface RecognizedSchedule {
  screens: RecognizedScreen[];
  weeks: RecognizedWeek[];
  /** Problems that don't belong to one week. */
  issues: string[];
  /** Set when the screenshots seem to show another team's schedule. */
  teamNote: string | null;
  /** Whether the season has a Week 15, when the screenshots reach the conference championship. */
  hasWeek15: boolean | null;
  summary: ScreenSummary | null;
}

/** Your team's row of the season team tables. Matches `RecognizedSeasonTotals` in `recognized_season.rs`. */
export interface RecognizedSeasonTotals {
  screens: RecognizedScreen[];
  /** The values read, keyed like `TeamSeasonStats`; a value not read is left out. */
  stats: Partial<Record<string, number>>;
  /** How sure the reader was of each value, keyed like `stats`. */
  confidence: Partial<Record<string, number>>;
  /** Values to check; `field` is null for a note about the row as a whole. */
  issues: { field: string | null; message: string }[];
  /** Your players' rows of the season player tables, matched to the roster. */
  players: Record<SeasonCategory, RecognizedLine[]>;
}

/** One player read from the roster screen. Matches `RecognizedRosterRow` in `src-tauri/src/models/recognized_roster.rs`. */
export interface RecognizedRosterRow {
  /** The name as the screen shows it, like "G.Leamon". */
  screenName: string;
  /** The name split for a new player: the initial as the first name. */
  firstName: string | null;
  lastName: string;
  player: NameMatch;
  /** The entry read; values not read are null (or false). The screen shows no jersey number. */
  entry: RosterEntryInput;
  /** Keyed like `entry` (`classYear` covers the class and "(RS)"), plus `name`. */
  confidence: Partial<Record<string, number>>;
  /** Values to check, keyed like `entry`; `field` is null for the whole row. */
  issues: { field: string | null; message: string }[];
}

/** What was read from roster screenshots. Nothing is saved until the rows are saved. */
export interface RecognizedRoster {
  screens: RecognizedScreen[];
  players: RecognizedRosterRow[];
  /** The team's ratings from the Rosters screen's title; null when not read. */
  ratings: TeamRatings;
  /** Keyed like `ratings`. */
  ratingsConfidence: Partial<Record<string, number>>;
  /** Notes about a table as a whole. */
  issues: string[];
}

/** Top 25 and playoff bracket screenshots. Matches `src-tauri/src/models/recognized_rankings.rs`. */
export interface RecognizedRankings {
  screens: RecognizedScreen[];
  polls: RecognizedPoll[];
  bracket: RecognizedBracket | null;
}

export interface RecognizedPoll {
  /** The poll the screen named; null for the Top 25 grid, whose order is the Media (AP) poll's. */
  poll: Poll | null;
  /** "table" (a poll table) or "grid" (the End of Season Recap's Top 25). */
  layout: "table" | "grid";
  /** The screen said it is the end-of-season recap. */
  isFinal: boolean;
  seasonYear: number | null;
  entries: RecognizedPollEntry[];
  /** Notes about the poll as a whole. */
  issues: string[];
}

export interface RecognizedPollEntry {
  rank: number | null;
  /** The school as the screen shows it. */
  name: string | null;
  teamId: number | null;
  firstPlaceVotes: number | null;
  points: number | null;
  /** Last week's rank, shown for review; not saved. */
  lastWeek: number | null;
  /** The record shown; not saved. */
  record: string | null;
  /** Keyed `rank`, `name`, `points`. */
  confidence: Partial<Record<string, number | null>>;
  issues: string[];
}

export interface RecognizedBracket {
  seasonYear: number | null;
  seeds: RecognizedSeed[];
  games: RecognizedBracketGame[];
  champion: string | null;
  championTeamId: number | null;
  issues: string[];
}

export interface RecognizedSeed {
  seed: number;
  name: string;
  teamId: number | null;
  /** The CFP rank in front of the name. */
  rank: number | null;
  /** An automatic qualifier (marked * on the screen). */
  automatic: boolean;
  confidence: Partial<Record<string, number | null>>;
}

export interface RecognizedBracketGame {
  round: PlayoffRound;
  slot: number;
  /** Higher seed first. */
  teams: { seed: number; score: number | null }[];
  winnerSeed: number | null;
  confidence: { scores?: (number | null)[] };
}
