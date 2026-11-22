/** A plain count, shown as context for a statistic. */
export function SampleSize({
  n,
  compact = false,
  unit = "game",
}: {
  n: number;
  /** A shorter form for table cells. */
  compact?: boolean;
  /** What is being counted, in the singular. */
  unit?: string;
}) {
  return (
    <span className="text-xs whitespace-nowrap text-foreground/70">
      {compact ? `n=${n}` : `${n} ${unit}${n === 1 ? "" : "s"}`}
    </span>
  );
}
