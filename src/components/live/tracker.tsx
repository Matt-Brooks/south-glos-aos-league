"use client";

import { TRACKER_SAFETY_MAX, type TrackerDef } from "@/lib/planned/progress";

const stepButton =
  "flex size-16 shrink-0 items-center justify-center rounded-full border border-line-strong bg-raised text-4xl leading-none font-semibold text-foreground disabled:opacity-35";

/** One counter, such as Command Points, with large − and + buttons. */
export function Tracker({
  def,
  player,
  value,
  disabled,
  onChange,
}: {
  def: TrackerDef;
  player: string;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const max = def.max ?? TRACKER_SAFETY_MAX;
  return (
    <div className="space-y-1" data-testid={`tracker-${def.key}`}>
      <p className="text-center text-sm font-semibold tracking-wide text-muted uppercase">{def.name}</p>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onChange(value - 1)}
          disabled={disabled || value <= def.min}
          aria-label={`${player}'s ${def.name}: take one off`}
          className={stepButton}
        >
          −
        </button>
        <output
          aria-live="polite"
          aria-label={`${player}'s ${def.name}`}
          className="min-w-12 text-center font-display text-stat font-bold tabular-nums"
        >
          {value}
        </output>
        <button
          type="button"
          onClick={() => onChange(value + 1)}
          disabled={disabled || value >= max}
          aria-label={`${player}'s ${def.name}: add one`}
          className={stepButton}
        >
          +
        </button>
      </div>
    </div>
  );
}
