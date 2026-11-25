import type { ReactNode } from "react";
import { CountUp } from "./count-up";

/** One headline number. Pass `count` to animate it, or `value` for text. */
export function StatTile({
  label,
  value,
  count,
  decimals,
  suffix,
  detail,
  accent = "var(--color-ember)",
  testId,
  className = "",
}: {
  label: string;
  value?: ReactNode;
  count?: number;
  decimals?: number;
  suffix?: string;
  detail?: ReactNode;
  accent?: string;
  testId?: string;
  /** Extra classes, such as plate-hover when the tile is a link. */
  className?: string;
}) {
  return (
    <div data-testid={testId} className={`plate min-w-0 border-t-2 p-3 ${className}`} style={{ borderTopColor: accent }}>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 font-display text-stat font-bold break-words">
        {count === undefined ? value : <CountUp value={count} decimals={decimals} suffix={suffix} />}
      </p>
      {detail && <div className="mt-1 text-xs text-muted">{detail}</div>}
    </div>
  );
}
