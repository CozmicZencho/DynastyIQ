import type { NationalRank, NationalRanks } from "@/types/nationalRanks";

import { invoke } from "./tauri";

/** The coach's players' national ranks for a season; empty until saved. */
export function getNationalRanks(seasonId: number): Promise<NationalRanks> {
  return invoke<NationalRanks>("get_national_ranks", { seasonId });
}

/** Saves the coach's players' national ranks for a season, replacing every rank saved before. */
export function saveNationalRanks(seasonId: number, ranks: NationalRank[]): Promise<NationalRanks> {
  return invoke<NationalRanks>("save_national_ranks", { seasonId, ranks });
}
