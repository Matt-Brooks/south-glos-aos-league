import Link from "next/link";
import type { ReactNode } from "react";
import { SampleSize } from "@/components/sample-size";
import { Sparkline } from "@/components/ui/sparkline";
import { formatAverage, formatPercent, formatSigned } from "@/lib/format";
import type { Tally } from "@/lib/stats/record";

export interface RecordRow {
  key: string;
  label?: string;
  /** Replaces the plain label, for example with a unit hover card. */
  labelNode?: ReactNode;
  href?: string;
  tally: Tally;
  /** Rating over time, drawn as a sparkline when given. */
  trend?: number[];
  trendColour?: string;
  /** A faction colour shown as a small marker beside the name. */
  accent?: string;
}

function Average({ value, tally }: { value: string; tally: Tally }) {
  return (
    <>
      {value}
      {tally.scoredN !== tally.n && (
        <span className="block">
          <SampleSize n={tally.scoredN} compact />
        </span>
      )}
    </>
  );
}

const th = "px-2 py-1.5 text-right text-xs font-semibold whitespace-nowrap";
const td = "px-2 py-1.5 text-right align-top tabular-nums whitespace-nowrap";

/** A record table that scrolls sideways on small screens, with names pinned. */
export function RecordTable({
  heading,
  rows,
  testId,
}: {
  heading: string;
  rows: RecordRow[];
  testId?: string;
}) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted">No games to show.</p>;
  }
  return (
    <div className="plate overflow-x-auto" tabIndex={0} role="region" aria-label={`Record by ${heading.toLowerCase()}`} data-testid={testId}>
      <table className="w-full text-sm">
        <thead className="border-b border-line-strong">
          <tr>
            <th scope="col" className="sticky left-0 bg-surface px-2 py-1.5 text-left text-xs font-semibold">
              {heading}
            </th>
            <th scope="col" className={th}>Played</th>
            <th scope="col" className={th}>W-L-T</th>
            <th scope="col" className={th}>Win rate</th>
            <th scope="col" className={th}>Avg for</th>
            <th scope="col" className={th}>Avg against</th>
            <th scope="col" className={th}>Avg margin</th>
            {rows.some((row) => row.trend) && <th scope="col" className={`${th} hidden md:table-cell`}>Trend</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, label, labelNode, href, tally, trend, trendColour, accent }) => (
            <tr key={key} className="border-b border-line">
              <th scope="row" className="sticky left-0 max-w-32 bg-surface px-2 py-1.5 text-left align-top font-medium break-words">
                <span className="flex items-baseline gap-1.5">
                  {accent && <span aria-hidden="true" className="inline-block size-2 shrink-0 rotate-45 rounded-[1px]" style={{ background: accent }} />}
                  <span className="min-w-0">
                    {href ? (
                      <Link href={href} className="underline underline-offset-2">
                        {label ?? key}
                      </Link>
                    ) : (
                      (labelNode ?? label ?? key)
                    )}
                  </span>
                </span>
              </th>
              <td className={td}><SampleSize n={tally.n} compact /></td>
              <td className={td}>{tally.wins}-{tally.losses}-{tally.ties}</td>
              <td className={td}>{formatPercent(tally.winRate)}</td>
              <td className={td}><Average value={formatAverage(tally.averageFor)} tally={tally} /></td>
              <td className={td}><Average value={formatAverage(tally.averageAgainst)} tally={tally} /></td>
              <td className={td}><Average value={formatSigned(tally.averageMargin)} tally={tally} /></td>
              {trend && <td className={`${td} hidden md:table-cell`}><Sparkline values={trend} colour={trendColour} /></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
