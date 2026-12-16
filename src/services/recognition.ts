import type { RecognizedAllAmericans } from "@/types/awards";
import type { RecognizedNationalRanks } from "@/types/nationalRanks";
import type { RecognizedScouting } from "@/types/scouting";
import type {
  RecognitionStatus,
  RecognizedGame,
  RecognizedRankings,
  RecognizedRoster,
  RecognizedSchedule,
  RecognizedSeasonTotals,
  ScreenshotImportInput,
} from "@/types/recognition";

import { invoke } from "./tauri";

/**
 * Runs the recognition engine's self-test. Takes a few seconds while the OCR
 * models load. Never rejects for a missing or broken engine: that is reported
 * in the status.
 */
export function getRecognitionStatus(): Promise<RecognitionStatus> {
  return invoke<RecognitionStatus>("get_recognition_status");
}

/**
 * Reads screenshots for a game and returns the values to fill its forms with. Saves nothing.
 *
 * The images are sent as raw bytes: one line of JSON naming them, then each file's bytes. The backend hands
 * them to the recognition engine in memory; they are never written to disk.
 */
export function readScreenshots(gameId: number, files: File[]): Promise<RecognizedGame> {
  return upload(files, { gameId }).then((body) => invoke<RecognizedGame>("read_screenshots", body));
}

/** Reads schedule screenshots for a season and returns rows to fill the schedule grid with. Saves nothing. */
export function readScheduleScreenshots(seasonId: number, files: File[]): Promise<RecognizedSchedule> {
  return upload(files, { seasonId }).then((body) => invoke<RecognizedSchedule>("read_schedule_screenshots", body));
}

/** Reads the season team tables (Offense, Defense, Turnovers) and returns your team's totals. Saves nothing. */
export function readSeasonScreenshots(seasonId: number, files: File[]): Promise<RecognizedSeasonTotals> {
  return upload(files, { seasonId }).then((body) => invoke<RecognizedSeasonTotals>("read_season_screenshots", body));
}

/** Reads roster screenshots for a season and returns the rows to review. Saves nothing. */
export function readRosterScreenshots(seasonId: number, files: File[]): Promise<RecognizedRoster> {
  return upload(files, { seasonId }).then((body) => invoke<RecognizedRoster>("read_roster_screenshots", body));
}

/** Reads roster screenshots of other teams (the game's Rosters screen) and groups them by team. Saves nothing. */
export function readScoutingScreenshots(seasonId: number, files: File[]): Promise<RecognizedScouting> {
  return upload(files, { seasonId }).then((body) => invoke<RecognizedScouting>("read_scouting_screenshots", body));
}

/** Reads Top 25 and playoff bracket screenshots for a season and returns what they show. Saves nothing. */
export function readRankingsScreenshots(seasonId: number, files: File[]): Promise<RecognizedRankings> {
  return upload(files, { seasonId }).then((body) => invoke<RecognizedRankings>("read_rankings_screenshots", body));
}

/** Reads All-Americans screenshots for a season and returns the lists to review. Saves nothing. */
export function readAllAmericanScreenshots(seasonId: number, files: File[]): Promise<RecognizedAllAmericans> {
  return upload(files, { seasonId }).then((body) =>
    invoke<RecognizedAllAmericans>("read_all_american_screenshots", body),
  );
}

/** Reads national player leader tables for a season and returns your players' national ranks. Saves nothing. */
export function readNationalRankScreenshots(seasonId: number, files: File[]): Promise<RecognizedNationalRanks> {
  return upload(files, { seasonId }).then((body) =>
    invoke<RecognizedNationalRanks>("read_national_rank_screenshots", body),
  );
}

/** The raw upload body: one line of JSON naming the images (plus what they are for), then each file's bytes. */
async function upload(files: File[], target: { gameId: number } | { seasonId: number }): Promise<Uint8Array> {
  const parts = await Promise.all(files.map(async (file) => new Uint8Array(await file.arrayBuffer())));
  const header = new TextEncoder().encode(
    JSON.stringify({ ...target, images: files.map((file, i) => ({ name: file.name, size: parts[i].length })) }) + "\n",
  );
  const body = new Uint8Array(header.length + parts.reduce((sum, part) => sum + part.length, 0));
  body.set(header, 0);
  let offset = header.length;
  for (const part of parts) {
    body.set(part, offset);
    offset += part.length;
  }
  return body;
}

/** Keeps the fingerprints of screenshots whose values were saved, so reading one again is pointed out. */
export function recordScreenshotImports(gameId: number, imports: ScreenshotImportInput[]): Promise<void> {
  return invoke<void>("record_screenshot_imports", { gameId, imports });
}
