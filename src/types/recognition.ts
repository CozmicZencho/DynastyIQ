/**
 * Whether screenshot recognition can run, returned by the Rust
 * `get_recognition_status` command. Field names match `EngineStatus`.
 */
export interface RecognitionStatus {
  available: boolean;
  /** Where the engine was found: shipped with the app, a developer checkout, or nowhere. */
  source: "bundled" | "development" | "missing";
  engineVersion: string | null;
  /** A plain-English sentence for the Settings page. */
  message: string;
}
