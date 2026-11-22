import Link from "next/link";
import type { ReactNode } from "react";
import { SampleSize } from "@/components/sample-size";
import { formatPercent } from "@/lib/format";
import type { Tally } from "@/lib/stats/record";

/** One insight: the finding, its chart, its count and how it was calculated. */
export function InsightCard({
  id,
  title,
  headline,
  n,
  unit = "games",
  method,
  adminNote,
  admin,
  children,
}: {
  id: string;
  title: string;
  headline: string;
  n: number;
  unit?: string;
  /** Definitions and method, shown to everyone. */
  method: ReactNode;
  /** Confidence and data coverage, shown only to admins. */
  adminNote: ReactNode;
  admin: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      data-testid={`insight-${id}`}
      className="min-w-0 scroll-mt-4 space-y-3 rounded-lg border border-black/10 p-4 dark:border-white/15"
    >
      <div className="space-y-1">
        <h2 id={`${id}-title`} className="text-sm font-semibold text-foreground/70">
          {title}
        </h2>
        <p className="text-lg leading-snug font-bold" data-testid={`headline-${id}`}>
          {headline}
        </p>
        <p className="text-xs text-foreground/70" data-testid={`count-${id}`}>
          {n} {unit}
        </p>
      </div>
      {children}
      <p className="rounded bg-black/[.04] px-2 py-1.5 text-xs dark:bg-white/[.07]" data-testid={`method-${id}`}>
        <span className="font-semibold">How this is calculated: </span>
        {method}
      </p>
      {admin && (
        <p className="rounded border border-black/10 px-2 py-1.5 text-xs dark:border-white/15" data-testid={`admin-note-${id}`}>
          <span className="font-semibold">Admin notes: </span>
          {adminNote}
        </p>
      )}
    </section>
  );
}

export interface RateRow {
  key: string;
  href?: string;
  tally: Tally;
}

/** Win rates as bars against a 50% marker, with the record and n in text. */
export function RateBars({ rows }: { rows: RateRow[] }) {
  if (rows.length === 0) return <p className="text-sm text-foreground/70">No games to show.</p>;
  return (
    <ul className="space-y-2">
      {rows.map(({ key, href, tally }) => (
        <li key={key} className="text-xs">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="min-w-0 font-medium break-words">
              {href ? (
                <Link href={href} className="underline underline-offset-2">
                  {key}
                </Link>
              ) : (
                key
              )}
            </span>
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <span className="font-semibold">{formatPercent(tally.winRate)}</span>
              <span className="text-foreground/70">
                {tally.wins}-{tally.losses}-{tally.ties}
              </span>
              <SampleSize n={tally.n} compact />
            </span>
          </div>
          <div className="relative mt-0.5 h-2 rounded-sm bg-black/[.06] dark:bg-white/10">
            <div
              className="h-2 rounded-sm"
              style={{ width: `${(tally.winRate ?? 0) * 100}%`, background: "var(--chart-line)" }}
            />
            <span aria-hidden="true" className="absolute -top-0.5 left-1/2 h-3 w-px bg-foreground/60" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Simple ranked bars where every value is also printed. */
export function ValueBars({
  rows,
}: {
  rows: { key: string; value: number; max: number; display: string; n?: number }[];
}) {
  if (rows.length === 0) return <p className="text-sm text-foreground/70">Nothing to show.</p>;
  return (
    <ul className="space-y-2">
      {rows.map((row) => (
        <li key={row.key} className="text-xs">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="min-w-0 font-medium break-words">{row.key}</span>
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <span className="font-semibold">{row.display}</span>
              {row.n !== undefined && <SampleSize n={row.n} compact />}
            </span>
          </div>
          <div className="mt-0.5 h-2 rounded-sm bg-black/[.06] dark:bg-white/10">
            <div
              className="h-2 rounded-sm"
              style={{
                width: `${row.max > 0 ? (row.value / row.max) * 100 : 0}%`,
                background: "var(--chart-line)",
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** A labelled, collapsible breakdown so long cards stay readable on a phone. */
export function Split({
  title,
  open = false,
  children,
}: {
  title: ReactNode;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="text-sm">
      <summary className="cursor-pointer font-medium">{title}</summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}
