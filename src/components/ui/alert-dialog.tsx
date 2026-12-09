import * as React from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A pop-up message that blocks the page until it is dismissed with its button,
 * Escape, or a click outside it. Focus moves to the button while it is open
 * and returns to where it was when it closes.
 */
function AlertDialog({
  open,
  title,
  children,
  actionLabel = "OK",
  onClose,
  className,
}: {
  open: boolean;
  title: string;
  children: React.ReactNode;
  actionLabel?: string;
  onClose: () => void;
  className?: string;
}) {
  const titleId = React.useId();
  const bodyId = React.useId();
  const action = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    action.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      // The dialog has one button, so Tab keeps focus on it.
      if (event.key === "Tab") {
        event.preventDefault();
        action.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      data-slot="alert-dialog-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        data-slot="alert-dialog"
        className={cn(
          "grid w-full max-w-md gap-4 rounded-xl border bg-card p-6 text-card-foreground shadow-lg",
          className,
        )}
      >
        <h2 id={titleId} className="text-lg font-semibold">
          {title}
        </h2>
        <div id={bodyId} className="grid gap-2 text-sm">
          {children}
        </div>
        <div className="flex justify-end">
          <Button ref={action} type="button" onClick={onClose}>
            {actionLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export { AlertDialog };
