import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** True when the system asks for less motion, or when it can't be asked (as in tests). */
function reducedMotion(): boolean {
  return typeof window.matchMedia !== "function" || window.matchMedia(REDUCED_MOTION).matches;
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, reducedMotion);
}

/**
 * How far a count-up has come, eased from 0 to 1 over `duration` ms. It plays once, when the component mounts (key the
 * component to play it again). With reduced motion on it is 1 at once, and turning it on mid-way finishes the count.
 */
export function useCountUp(duration = 1400): number {
  const reduced = usePrefersReducedMotion();
  const [progress, setProgress] = useState(reduced ? 1 : 0);
  const done = useRef(reduced);

  useEffect(() => {
    if (reduced) done.current = true;
    if (done.current) return;
    let frame = 0;
    let start: number | null = null;
    const step = (now: number) => {
      start ??= now;
      const p = Math.min(1, (now - start) / duration);
      setProgress(p);
      if (p < 1) frame = requestAnimationFrame(step);
      else done.current = true;
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [reduced, duration]);

  if (reduced || done.current) return 1;
  return 1 - Math.pow(1 - progress, 3);
}
