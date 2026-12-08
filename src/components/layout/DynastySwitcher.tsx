import { useState } from "react";

import { NativeSelect } from "@/components/ui/input";
import { useDynastyStore } from "@/stores/dynastyStore";

/** Picks the dynasty in use. Hidden until a dynasty exists. */
export function DynastySwitcher() {
  const dynasties = useDynastyStore((state) => state.dynasties);
  const activeId = useDynastyStore((state) => state.activeId);
  const select = useDynastyStore((state) => state.select);
  const [error, setError] = useState<string | null>(null);

  if (dynasties.length === 0) return null;

  return (
    <div className="grid gap-1.5 px-2 pb-2">
      <label htmlFor="dynasty-switcher" className="px-1 text-xs font-medium text-muted-foreground">
        Dynasty
      </label>
      <NativeSelect
        id="dynasty-switcher"
        value={activeId ?? ""}
        onChange={(event) => {
          setError(null);
          select(Number(event.target.value)).catch((e: Error) => setError(e.message));
        }}
        className="h-8 bg-sidebar-accent/40"
      >
        {dynasties.map(({ dynasty }) => (
          <option key={dynasty.id} value={dynasty.id}>
            {dynasty.name}
          </option>
        ))}
      </NativeSelect>
      {error && (
        <p role="alert" className="px-1 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
