import type { RecognitionStatus } from "@/types/recognition";

import { invoke } from "./tauri";

/**
 * Runs the recognition engine's self-test. Takes a few seconds while the OCR
 * models load. Never rejects for a missing or broken engine: that is reported
 * in the status.
 */
export function getRecognitionStatus(): Promise<RecognitionStatus> {
  return invoke<RecognitionStatus>("get_recognition_status");
}
