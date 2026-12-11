import type { RecognitionStatus, RecognizedGame, ScreenshotImportInput } from "@/types/recognition";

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
export async function readScreenshots(gameId: number, files: File[]): Promise<RecognizedGame> {
  const parts = await Promise.all(files.map(async (file) => new Uint8Array(await file.arrayBuffer())));
  const header = new TextEncoder().encode(
    JSON.stringify({ gameId, images: files.map((file, i) => ({ name: file.name, size: parts[i].length })) }) + "\n",
  );
  const body = new Uint8Array(header.length + parts.reduce((sum, part) => sum + part.length, 0));
  body.set(header, 0);
  let offset = header.length;
  for (const part of parts) {
    body.set(part, offset);
    offset += part.length;
  }
  return invoke<RecognizedGame>("read_screenshots", body);
}

/** Keeps the fingerprints of screenshots whose values were saved, so reading one again is pointed out. */
export function recordScreenshotImports(gameId: number, imports: ScreenshotImportInput[]): Promise<void> {
  return invoke<void>("record_screenshot_imports", { gameId, imports });
}
