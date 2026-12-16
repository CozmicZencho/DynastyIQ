import type { RecordsBook } from "@/types/records";

import { invoke } from "./tauri";

/**
 * The records book of one of the coach's programs, or of the whole career when `teamId` is null. Null if the
 * dynasty has no coach.
 */
export function getRecordsBook(dynastyId: number, teamId: number | null): Promise<RecordsBook | null> {
  return invoke<RecordsBook | null>("get_records_book", { dynastyId, teamId });
}
