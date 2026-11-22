import { SampleSize } from "@/components/sample-size";
import { formatPercent } from "@/lib/format";
import type { UsageRow } from "@/lib/stats/reference-usage";

const th = "px-1.5 py-1.5 text-right align-bottom text-xs font-semibold";
const td = "px-1.5 py-1.5 text-right align-top tabular-nums whitespace-nowrap";

/** Usage plus a win rate, each with its own sample size. */
export function UsageTable({
  heading,
  rows,
  testId,
  recordHeading,
}: {
  heading: string;
  rows: UsageRow[];
  testId: string;
  recordHeading: string;
}) {
  if (rows.length === 0) return <p className="text-sm text-foreground/70">Nothing to show for these filters.</p>;
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${heading} usage`} data-testid={testId}>
      <table className="w-full text-sm">
        <thead className="border-b border-black/20 dark:border-white/25">
          <tr>
            <th scope="col" className="sticky left-0 bg-background px-1.5 py-1.5 text-left align-bottom text-xs font-semibold">{heading}</th>
            <th scope="col" className={th}>Used</th>
            <th scope="col" className={th}>Share</th>
            <th scope="col" className={th}>{recordHeading}</th>
            <th scope="col" className={th}>Win rate</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.name} className="border-b border-black/10 dark:border-white/15">
              <th scope="row" className="sticky left-0 max-w-28 bg-background px-1.5 py-1.5 sm:max-w-none text-left align-top font-medium break-words">{row.name}</th>
              <td className={td}><SampleSize n={row.used} compact /></td>
              <td className={td}>{formatPercent(row.share)}</td>
              <td className={td}>{row.record.wins}-{row.record.losses}-{row.record.ties}</td>
              <td className={td}>
                {formatPercent(row.record.winRate)}
                <span className="block"><SampleSize n={row.record.n} compact /></span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
