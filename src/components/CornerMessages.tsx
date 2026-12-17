import { useEffect, useState } from "react";
import { Trophy, X } from "lucide-react";

import { BANNER_TEXTURE, useBannerColors } from "@/components/TeamBanner";
import { useCornerStore, type CornerMessage } from "@/stores/cornerStore";
import { useActiveDynasty } from "@/stores/dynastyStore";

/** How long a message stays, unless the pointer or focus is on it. */
export const CORNER_MESSAGE_MS = 9000;

/**
 * Small messages in the window's bottom-right corner (new records and career highs), in the coach's school colors.
 * They leave by themselves after a few seconds, or with their close button; hovering or focusing one keeps it.
 */
export function CornerMessages() {
  const messages = useCornerStore((state) => state.messages);
  const school = useActiveDynasty()?.currentJob?.team.schoolName ?? null;
  const colors = useBannerColors(school);
  return (
    <section
      aria-label="Messages"
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-2 print:hidden"
    >
      {messages.map((m) => (
        <Message key={m.id} message={m} background={colors.background} stripe={colors.stripe} eyebrow={colors.eyebrow} />
      ))}
    </section>
  );
}

function Message({
  message,
  background,
  stripe,
  eyebrow,
}: {
  message: CornerMessage;
  background: string;
  stripe: string;
  eyebrow: string;
}) {
  const dismiss = useCornerStore((state) => state.dismiss);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (held) return;
    const timer = window.setTimeout(() => dismiss(message.id), CORNER_MESSAGE_MS);
    return () => window.clearTimeout(timer);
  }, [held, message.id, dismiss]);

  return (
    <div
      role="status"
      className="pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-lg py-3 pr-2 pl-3 text-white shadow-lg ring-1 ring-white/15 motion-safe:animate-[corner-in_220ms_ease-out]"
      style={{ backgroundColor: background }}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span aria-hidden className="pointer-events-none absolute inset-0" style={BANNER_TEXTURE} />
      <span aria-hidden className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: stripe }} />
      <Trophy aria-hidden className="relative mt-0.5 size-5 shrink-0" style={{ color: eyebrow }} />
      <span className="relative min-w-0 flex-1">
        <span className="block font-brand text-sm font-black tracking-wide uppercase italic">{message.title}</span>
        <span className="block text-sm text-white/90">{message.body}</span>
      </span>
      <button
        type="button"
        aria-label={`Close: ${message.title}`}
        onClick={() => dismiss(message.id)}
        className="relative rounded p-1 text-white/80 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
