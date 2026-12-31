import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";

import { seasonFromSearch } from "@/lib/chartLinks";
import { listSeasons } from "@/services/schedule";
import type { Season } from "@/types/schedule";

/**
 * A dynasty's seasons and the one being viewed, which starts at the latest, or at the year a link
 * names (`?season=2027`, from a chart click) when the dynasty has that season.
 * The list reloads when the season count changes (advancing or a new job).
 */
export function useSeasons(dynastyId: number | null, seasonCount: number) {
  const [params] = useSearchParams();
  const linkedYear = seasonFromSearch(params);
  const [seasons, setSeasons] = useState<Season[] | null>(null);
  const [seasonId, setSeasonId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (dynastyId === null) return;
    listSeasons(dynastyId)
      .then((list) => {
        setSeasons(list);
        const linked = linkedYear === null ? undefined : list.find((s) => s.year === linkedYear);
        setSeasonId(linked?.id ?? list[list.length - 1]?.id ?? null);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));
  }, [dynastyId, seasonCount, linkedYear]);

  return { seasons, seasonId, setSeasonId, error };
}
