/**
 * How a form field shows a value read from a screenshot (`data-read`: gold tint), a value the reader was only
 * fairly sure of (`data-unsure`: dashed amber outline), and a value to check (`data-flagged`: solid amber outline
 * with a ring). They stay until the form is saved.
 */
export const READ_CLASSES =
  "data-read:bg-primary/10 dark:data-read:bg-primary/15 data-unsure:border-dashed data-unsure:border-warning data-flagged:border-solid data-flagged:border-warning data-flagged:ring-2 data-flagged:ring-warning/40";
