import type { ExportResult, ExportTable } from "@/types/export";

import { invoke } from "./tauri";

/**
 * Asks where to save, then writes the picked tables as CSV files into a new folder there.
 * `null` when the user closes the folder window. `seasonId` null exports every season.
 */
export function exportCsv(
  dynastyId: number,
  seasonId: number | null,
  tables: ExportTable[],
): Promise<ExportResult | null> {
  return invoke<ExportResult | null>("export_csv", { dynastyId, seasonId, tables });
}
