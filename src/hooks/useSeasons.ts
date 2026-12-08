import { useEffect, useState } from "react";

import { listSeasons } from "@/services/schedule";
import type { Season } from "@/types/schedule";

/**
 * A dynasty's seasons and the one being viewed, which starts at the latest.
 * The list reloads when the season count changes (advancing or a new job).
 */
export function useSeasons(dynastyId: number | null, seasonCount: number) {
  const [seasons, setSeasons] = useState<Season[] | null>(null);
  const [seasonId, setSeasonId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (dynastyId === null) return;
    listSeasons(dynastyId)
      .then((list) => {
        setSeasons(list);
        setSeasonId(list[list.length - 1]?.id ?? null);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, [dynastyId, seasonCount]);

  return { seasons, seasonId, setSeasonId, error };
}
