import { Link } from "react-router";
import { TriangleAlert } from "lucide-react";

import { ScreenshotReader, summaryText } from "@/components/ScreenshotReader";
import { cn } from "@/lib/utils";
import { readScreenshots } from "@/services/recognition";
import type { RecognizedGame, RecognizedScreen, ScreenType } from "@/types/recognition";

const SCREEN_LABELS: Record<ScreenType, string> = {
  box_score: "Box score",
  passing: "Passing",
  rushing: "Rushing",
  receiving: "Receiving",
};

/**
 * The game page's reader: post-game box score and player statistics screenshots. The values fill the forms below for
 * review. A box score spans two screenshots.
 */
export function ReadScreenshotsCard({
  gameId,
  onRead,
  open,
  onOpenChange,
}: {
  gameId: number;
  onRead: (result: RecognizedGame) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <ScreenshotReader
      open={open}
      onOpenChange={onOpenChange}
      description="Add the post-game box score and player statistics screenshots, then read them to fill in the forms below. Check the values, then save each card; nothing is saved until you do. Screenshots are read on this computer and never kept."
      read={(files) => readScreenshots(gameId, files)}
      onRead={onRead}
      summary={(result) => <ReadSummary result={result} />}
    />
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
