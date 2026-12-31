// Mirrors src-tauri/src/models/csv_export.rs and ExportResult in src-tauri/src/database/csv_export.rs.

/** One table the user can export; each becomes one CSV file. */
export type ExportTable =
  | "games"
  | "boxScores"
  | "passingLines"
  | "rushingLines"
  | "receivingLines"
  | "teamSeasonTotals"
  | "passingSeasonTotals"
  | "rushingSeasonTotals"
  | "receivingSeasonTotals"
  | "defenseSeasonTotals"
  | "roster";

/** What an export wrote. */
export interface ExportResult {
  /** The new folder holding the files. */
  folder: string;
  files: string[];
}
