import type { ReactNode } from "react";

/**
 * The shared wrapper for a chart: title, note, the chart, and a collapsed
 * table so every chart has a text alternative.
 */
export function ChartFrame({
  title,
  note,
  legend,
  table,
  tableLabel = "Show as a table",
  testId,
  children,
}: {
  title?: ReactNode;
  note?: ReactNode;
  legend?: ReactNode;
  table?: ReactNode;
  tableLabel?: string;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <figure data-testid={testId} className="plate min-w-0 space-y-2 p-card">
      {(title || note) && (
        <figcaption>
          {title && <span className="block text-sm font-semibold">{title}</span>}
          {note && <span className="block text-xs text-muted">{note}</span>}
        </figcaption>
      )}
      {legend}
      {children}
      {table && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium text-ember-soft">{tableLabel}</summary>
          <div className="mt-2">{table}</div>
        </details>
      )}
    </figure>
  );
}

export function LegendSwatch({ colour, label }: { colour: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs">
      <span aria-hidden="true" className="inline-block size-2.5 rounded-sm" style={{ background: colour }} />
      {label}
    </span>
  );
}
