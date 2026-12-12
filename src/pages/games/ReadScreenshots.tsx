import { useEffect, useRef, useState, type DragEvent } from "react";
import { Link } from "react-router";
import { ImageUp, TriangleAlert, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { readScreenshots } from "@/services/recognition";
import type { RecognizedGame, RecognizedScreen, ScreenSummary, ScreenType } from "@/types/recognition";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
/** Matches `MAX_SCREENSHOTS` in `src-tauri/src/models/recognized.rs`. */
export const MAX_SCREENSHOTS = 12;
const SCREEN_LABELS: Record<ScreenType, string> = {
  box_score: "Box score",
  passing: "Passing",
  rushing: "Rushing",
  receiving: "Receiving",
};

/** A screenshot waiting to be read, with a preview while it waits. Previews stay in memory. */
interface Pending {
  id: number;
  file: File;
  preview: string | null;
}

let nextPendingId = 1;

function isImage(file: File) {
  return ACCEPTED.includes(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);
}

function preview(file: File): string | null {
  return typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : null;
}

function release(items: Pending[]) {
  for (const item of items) if (item.preview) URL.revokeObjectURL(item.preview);
}

/**
 * Collects post-game screenshots (dropped, chosen, or pasted with Ctrl+V), reads them together, and hands the values
 * to the forms, which show them for review. They are read together because one box score spans two screenshots.
 * Nothing is saved here.
 */
export function ReadScreenshotsCard({ gameId, onRead }: { gameId: number; onRead: (result: RecognizedGame) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [reading, setReading] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RecognizedGame | null>(null);
  const pasted = useRef(0);
  const latest = useRef(pending);
  latest.current = pending;

  // Previews are released when the page closes.
  useEffect(() => () => release(latest.current), []);

  function add(files: File[], from: "pasted" | "added") {
    const images = files.filter(isImage).map((file) => {
      if (from !== "pasted") return file;
      // Pasted images are all called "image.png"; number them so the list and the results can tell them apart.
      pasted.current += 1;
      const extension = file.type.split("/")[1]?.replace("jpeg", "jpg") ?? "png";
      return new File([file], `Pasted screenshot ${pasted.current}.${extension}`, { type: file.type });
    });
    setError(null);
    if (images.length === 0) {
      setError("Add PNG, JPEG or WebP screenshots.");
      return;
    }
    const room = MAX_SCREENSHOTS - latest.current.length;
    if (images.length > room) setError(`Read at most ${MAX_SCREENSHOTS} screenshots at a time.`);
    const added = images
      .slice(0, Math.max(0, room))
      .map((file) => ({ id: nextPendingId++, file, preview: preview(file) }));
    latest.current = [...latest.current, ...added];
    setPending(latest.current);
  }

  // Ctrl+V anywhere on the game page. Text pasted into a field is left alone; only images are taken.
  useEffect(() => {
    function paste(event: ClipboardEvent) {
      if (reading !== null) return;
      const files = Array.from(event.clipboardData?.files ?? []).filter(isImage);
      if (files.length === 0) return;
      event.preventDefault();
      add(files, "pasted");
    }
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  });

  function remove(id: number) {
    release(latest.current.filter((p) => p.id === id));
    latest.current = latest.current.filter((p) => p.id !== id);
    setPending(latest.current);
  }

  async function read() {
    const items = pending;
    if (items.length === 0) return;
    setError(null);
    setReading(items.length);
    try {
      const read = await readScreenshots(
        gameId,
        items.map((p) => p.file),
      );
      setResult(read);
      onRead(read);
      release(items);
      latest.current = [];
      setPending([]);
    } catch (e) {
      // Keep the list so they can be read again.
      setError((e as Error).message);
    } finally {
      setReading(null);
    }
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (reading === null) add(Array.from(event.dataTransfer.files), "added");
  }

  const count = pending.length;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Read screenshots</CardTitle>
        <CardDescription>
          Add the post-game box score and player statistics screenshots, then read them to fill in the forms below.
          Check the values, then save each card; nothing is saved until you do. Screenshots are read on this computer
          and never kept.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div
          data-testid="screenshot-drop"
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={drop}
          className={cn(
            "grid gap-4 rounded-lg border border-dashed p-4 text-sm text-muted-foreground",
            dragging && "border-primary bg-primary/5",
          )}
        >
          <div className="flex flex-wrap items-center gap-4">
            <ImageUp className="size-6 text-primary" aria-hidden />
            <span className="flex-1">
              {reading !== null
                ? `Reading ${reading === 1 ? "1 screenshot" : `${reading} screenshots`}… This takes a few seconds.`
                : "Drop screenshots here, paste them with Ctrl+V, or"}
            </span>
            <Button type="button" variant="outline" disabled={reading !== null} onClick={() => input.current?.click()}>
              Choose screenshots
            </Button>
            <input
              ref={input}
              type="file"
              multiple
              accept={ACCEPTED.join(",")}
              aria-label="Screenshots"
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (files.length > 0) add(files, "added");
              }}
            />
          </div>
          {count > 0 && (
            <ul aria-label="Screenshots to read" className="flex flex-wrap gap-3">
              {pending.map((item) => (
                <li key={item.id} className="relative grid w-36 gap-1">
                  {item.preview ? (
                    <img src={item.preview} alt="" className="aspect-video w-36 rounded border object-cover" />
                  ) : (
                    <div className="aspect-video w-36 rounded border bg-muted/30" />
                  )}
                  <span className="truncate text-xs text-foreground" title={item.file.name}>
                    {item.file.name}
                  </span>
                  <Button
                    type="button"
                    size="icon"
                    variant="secondary"
                    aria-label={`Remove ${item.file.name}`}
                    disabled={reading !== null}
                    className="absolute top-1 right-1 size-6"
                    onClick={() => remove(item.id)}
                  >
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {count > 0 && (
            <div>
              <Button type="button" disabled={reading !== null} onClick={() => void read()}>
                {count === 1 ? "Read 1 screenshot" : `Read ${count} screenshots`}
              </Button>
            </div>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        {result && reading === null && <ReadSummary result={result} />}
      </CardContent>
    </Card>
  );
}

function ReadSummary({ result }: { result: RecognizedGame }) {
  const boxScreens = result.screens.filter((s) => s.screenType === "box_score").length;
  const playerLines = Object.values(result.players).reduce((n, lines) => n + lines.length, 0);
  return (
    <div className="grid gap-3 text-sm">
      <ul aria-label="Screenshots read" className="grid gap-1">
        {result.screens.map((screen, i) => (
          <ScreenLine key={`${i}-${screen.name}`} screen={screen} />
        ))}
      </ul>
      {result.boxScore || playerLines > 0 ? (
        <p>
          Values read from the screenshots are tinted gold in the forms below. A dashed amber outline marks a value the
          reader was less sure of, and a solid one a value to look at closely; hover over a value to see how sure it
          was. Check them against the screenshots, then save.
        </p>
      ) : (
        boxScreens === 0 && <p>No statistics screenshot was read, so nothing was filled in.</p>
      )}
      {result.sideNote && (
        <p className="flex gap-2 text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {result.sideNote}
        </p>
      )}
    </div>
  );
}

/** "30 values, all read clearly", or how many the reader was less sure of (they are marked in the forms). */
function summaryText(summary: ScreenSummary): string {
  const values = summary.values === 1 ? "1 value" : `${summary.values} values`;
  const unsure = summary.fairlySure + summary.unclear;
  return unsure === 0 ? `${values}, all read clearly` : `${values}, ${unsure} read less surely`;
}

function ScreenLine({ screen }: { screen: RecognizedScreen }) {
  const label = screen.screenType ? SCREEN_LABELS[screen.screenType] : "Not read";
  return (
    <li className="flex flex-wrap gap-x-2">
      <span className="font-medium">{screen.name}:</span>
      <span className={cn(screen.problem && "text-warning")}>{screen.problem ?? label}</span>
      {!screen.problem && screen.summary && (
        <span className="text-muted-foreground">· {summaryText(screen.summary)}</span>
      )}
      {screen.readBefore && <span className="text-warning">Already read into this game.</span>}
      {screen.earlierGameIds.map((id) => (
        <Link key={id} to={`/games/${id}`} className="text-warning underline">
          Already read into another game
        </Link>
      ))}
    </li>
  );
}
