import { Label, NativeSelect } from "@/components/ui/input";
import type { Season } from "@/types/schedule";

/** Picks the season to view. Hidden while the dynasty has only one season. */
export function SeasonPicker({
  seasons,
  seasonId,
  onChange,
  disabled,
}: {
  seasons: Season[] | null;
  seasonId: number | null;
  onChange: (id: number) => void;
  disabled?: boolean;
}) {
  if (!seasons || seasons.length < 2) return null;
  return (
    <div className="mb-6 flex items-center gap-3">
      <Label htmlFor="season-picker">Season</Label>
      <NativeSelect
        id="season-picker"
        className="w-40"
        value={seasonId ?? ""}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {seasons.map((season) => (
          <option key={season.id} value={season.id}>
            {season.year}
          </option>
        ))}
      </NativeSelect>
    </div>
  );
}
