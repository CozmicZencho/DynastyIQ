import type { OpponentReport, Opponents } from "@/types/opponents";

import { invoke } from "./tauri";

/** Your series against every opponent, and your schools' rivalries. Null if the dynasty has no coach. */
export function getOpponents(dynastyId: number): Promise<Opponents | null> {
  return invoke<Opponents | null>("get_opponents", { dynastyId });
}

/** One opponent's report. Null if the dynasty has no coach. */
export function getOpponentReport(dynastyId: number, teamId: number): Promise<OpponentReport | null> {
  return invoke<OpponentReport | null>("get_opponent_report", { dynastyId, teamId });
}
