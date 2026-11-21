import { LOW_SAMPLE } from "@/lib/insights";

/** Shows n, with a low-sample warning when n is under 5. */
export function SampleSize({
  n,
  compact = false,
}: {
  n: number;
  /** A shorter warning for table cells. */
  compact?: boolean;
}) {
  const isLow = n < LOW_SAMPLE;
  return (
    <span
      data-low-sample={isLow ? "true" : undefined}
      aria-label={isLow ? `n=${n}, low sample` : `n=${n}`}
      title={isLow ? "Low sample: fewer than 5 games" : undefined}
      className="inline-flex items-center gap-1 text-xs whitespace-nowrap text-foreground/70"
    >
      <span>n={n}</span>
      {isLow && (
        <span className="rounded bg-yellow-100 px-1 font-medium text-yellow-900 dark:bg-yellow-900/50 dark:text-yellow-100">
          <span aria-hidden="true">⚠</span>
          {!compact && " Low sample"}
        </span>
      )}
    </span>
  );
}
