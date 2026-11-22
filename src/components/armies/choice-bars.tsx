import { SampleSize } from "@/components/sample-size";
import { formatPercent } from "@/lib/format";
import type { ChoiceChart } from "@/lib/armies/analysis";

/** A ranked bar chart of how many lists made each choice. */
export function ChoiceBars({
  title,
  chart,
  testId,
}: {
  title: string;
  chart: ChoiceChart;
  testId?: string;
}) {
  return (
    <div data-testid={testId} className="min-w-0 rounded-lg border border-black/10 p-3 dark:border-white/15">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {chart.n > 0 ? (
          <SampleSize n={chart.n} unit="list" />
        ) : (
          <span className="text-xs text-foreground/70">n=0</span>
        )}
      </div>
      {chart.rows.length === 0 ? (
        <p className="mt-1 text-sm text-foreground/70">None recorded.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {chart.rows.map((row) => (
            <li key={row.name} className="text-xs">
              <div className="flex justify-between gap-2">
                <span className="min-w-0 break-words">{row.name}</span>
                <span className="shrink-0 tabular-nums text-foreground/70">
                  {row.count} ({formatPercent(row.share)})
                </span>
              </div>
              <div className="mt-0.5 h-2 rounded-sm bg-black/[.05] dark:bg-white/10">
                <div
                  className="h-2 rounded-sm"
                  style={{ width: `${row.share * 100}%`, background: "var(--chart-line)" }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {chart.missing > 0 && (
        <p className="mt-2 text-xs text-foreground/70">
          {chart.missing} {chart.missing === 1 ? "list has" : "lists have"} none.
        </p>
      )}
    </div>
  );
}
