/**
 * How sure the screenshot reader was of a value, from 0 to 1. Mirrors `LOW_CONFIDENCE` and
 * `REVIEW_CONFIDENCE` in `python/parsers/common.py`: below the first the engine flags the value as unclear
 * (an issue), and between the two it is "fairly sure", which the forms mark lightly.
 */
export const LOW_CONFIDENCE = 0.9;
export const REVIEW_CONFIDENCE = 0.97;

type Confidence = number | null | undefined;

/** Read, but not sure enough to skip a glance. Values below `LOW_CONFIDENCE` come with an issue instead. */
export function isFairlySure(confidence: Confidence): boolean {
  return confidence != null && confidence >= LOW_CONFIDENCE && confidence < REVIEW_CONFIDENCE;
}

/** For a field's tooltip, like "Read with 94% confidence." Rounded down, so 0.999 is not shown as 100%. */
export function confidenceText(confidence: Confidence): string | undefined {
  return confidence == null ? undefined : `Read with ${Math.floor(confidence * 100)}% confidence.`;
}

/** The lowest of several confidences, for a field that holds several values (like "27-101-1"). */
export function lowest(confidences: Confidence[]): number | null {
  const known = confidences.filter((c): c is number => c != null);
  return known.length > 0 ? Math.min(...known) : null;
}
