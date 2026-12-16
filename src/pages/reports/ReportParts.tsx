import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Building blocks of a printable report. They use theme tokens on screen; `index.css` swaps those for black on
 * white when printing, `break-inside-avoid` keeps a table row whole across pages, and a
 * section's title stays with its first rows.
 */

/** The report's title block: a school-colored rule, the title, and who and when it covers. */
export function ReportHeader({ kicker, title, lines }: { kicker: string; title: string; lines: string[] }) {
  return (
    <header className="border-b pb-5">
      <div aria-hidden className="mb-4 flex h-1.5 gap-1 [print-color-adjust:exact]">
        <span className="w-16 rounded-full bg-primary" />
        <span className="w-6 rounded-full bg-team-secondary" />
      </div>
      <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">{kicker}</p>
      <h2 className="mt-1 font-brand text-3xl font-black tracking-tight uppercase italic">{title}</h2>
      {lines.map((line) => (
        <p key={line} className="mt-1 text-sm text-muted-foreground">
          {line}
        </p>
      ))}
    </header>
  );
}

/** A row of headline numbers. */
export function Facts({ label, facts }: { label: string; facts: { label: string; value: string; note?: string }[] }) {
  return (
    <dl aria-label={label} className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3 lg:grid-cols-6 print:grid-cols-6">
      {facts.map((fact) => (
        <div key={fact.label} className="bg-card px-4 py-3">
          <dt className="text-xs text-muted-foreground">{fact.label}</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums print:text-base">
            {fact.value}
            {fact.note && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{fact.note}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** A titled part of the report. */
export function Section({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-label={title} className={className}>
      <h3 className="mb-2 break-after-avoid text-sm font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  );
}

/** A plain, compact table that prints well. `head` lists column labels; numbers align right with `numeric`. */
export function ReportTable({
  caption,
  head,
  numeric = [],
  rows,
}: {
  caption: string;
  head: string[];
  /** Indexes of columns to right-align. */
  numeric?: number[];
  rows: { key: string | number; cells: ReactNode[] }[];
}) {
  const align = (i: number) => (numeric.includes(i) ? "text-right tabular-nums" : "text-left");
  return (
    // A short table stays on one page; a long one splits between rows, and its header row repeats.
    <div className={cn("overflow-x-auto rounded-lg border print:overflow-visible", rows.length <= 16 && "break-inside-avoid")}>
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
          <tr>
            {head.map((label, i) => (
              <th key={i} scope="col" className={cn("px-3 py-2 font-medium", align(i))}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((row) => (
            <tr key={row.key} className="break-inside-avoid">
              {row.cells.map((cell, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className={cn("px-3 py-1.5 font-medium", align(i))}>
                    {cell}
                  </th>
                ) : (
                  <td key={i} className={cn("px-3 py-1.5", align(i))}>
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A note in place of a section's content. */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">{children}</p>;
}
