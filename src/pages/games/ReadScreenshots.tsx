import { useRef, useState, type DragEvent } from "react";
import { Link } from "react-router";
import { ImageUp, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { readScreenshots } from "@/services/recognition";
import type { RecognizedGame, RecognizedScreen, ScreenType } from "@/types/recognition";

const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
const SCREEN_LABELS: Record<ScreenType, string> = {
  box_score: "Box score",
  passing: "Passing",
  rushing: "Rushing",
  receiving: "Receiving",
};

/**
 * Reads post-game screenshots and hands the values to the score and box score forms, which show them for review.
 * Nothing is saved here.
 */
export function ReadScreenshotsCard({ gameId, onRead }: { gameId: number; onRead: (result: RecognizedGame) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RecognizedGame | null>(null);

  async function read(files: File[]) {
    const images = files.filter((f) => ACCEPTED.includes(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name));
    setError(null);
    if (images.length === 0) {
      setError("Choose PNG, JPEG or WebP screenshots.");
      return;
    }
    setReading(images.length);
    try {
      const read = await readScreenshots(gameId, images);
      setResult(read);
      onRead(read);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading(null);
    }
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    if (reading === null) void read(Array.from(event.dataTransfer.files));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Read screenshots</CardTitle>
        <CardDescription>
          Add the post-game box score screenshots to fill in the score and box score below. Check the values, then save
          each card; nothing is saved until you do. Screenshots are read on this computer and never kept.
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
            "flex flex-wrap items-center gap-4 rounded-lg border border-dashed p-4 text-sm text-muted-foreground",
            dragging && "border-primary bg-primary/5",
          )}
        >
          <ImageUp className="size-6 text-primary" aria-hidden />
          <span className="flex-1">
            {reading !== null
              ? `Reading ${reading === 1 ? "1 screenshot" : `${reading} screenshots`}… This takes a few seconds.`
              : "Drop screenshots here, or"}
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
              if (files.length > 0) void read(files);
            }}
          />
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
  const playerScreens = result.screens.filter((s) => s.screenType && s.screenType !== "box_score").length;
  return (
    <div className="grid gap-3 text-sm">
      <ul aria-label="Screenshots read" className="grid gap-1">
        {result.screens.map((screen, i) => (
          <ScreenLine key={`${i}-${screen.name}`} screen={screen} />
        ))}
      </ul>
      {result.boxScore ? (
        <p>
          Values read from the screenshots are tinted gold in the forms below. Check them against the screenshots, then
          save.
          {result.issues.length > 0 && " Values to look at closely have an amber outline."}
        </p>
      ) : (
        boxScreens === 0 && <p>No box score screenshot was found, so nothing was filled in.</p>
      )}
      {playerScreens > 0 && (
        <p className="text-muted-foreground">
          Player statistics screens are recognized, but filling in player lines comes in a later version.
        </p>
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

function ScreenLine({ screen }: { screen: RecognizedScreen }) {
  const label = screen.screenType ? SCREEN_LABELS[screen.screenType] : "Not read";
  return (
    <li className="flex flex-wrap gap-x-2">
      <span className="font-medium">{screen.name}:</span>
      <span className={cn(!screen.screenType && "text-warning")}>{screen.problem ?? label}</span>
      {screen.readBefore && <span className="text-warning">Already read into this game.</span>}
      {screen.earlierGameIds.map((id) => (
        <Link key={id} to={`/games/${id}`} className="text-warning underline">
          Already read into another game
        </Link>
      ))}
    </li>
  );
}
