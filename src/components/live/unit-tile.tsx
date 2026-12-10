"use client";

import { Badge } from "@/components/ui/badge";
import { headlineStats, type HeadlineStat } from "@/lib/ask/headline";
import type { TableUnit } from "@/lib/ask/types";

export function StatBoxes({ stats, testId }: { stats: HeadlineStat[]; testId?: string }) {
  return (
    <dl className={`grid gap-1.5 ${stats.length > 4 ? "grid-cols-5" : "grid-cols-4"}`} data-testid={testId}>
      {stats.map((stat) => (
        <div key={stat.label} className="rounded-control bg-raised px-1 py-2 text-center">
          <dt className="text-xs font-semibold tracking-wide text-muted uppercase">{stat.label}</dt>
          <dd className="font-display text-stat font-semibold tabular-nums">{stat.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A large, tappable unit card with the figures needed at a glance. */
export function UnitTile({
  unit,
  highlighted,
  onOpen,
}: {
  unit: TableUnit;
  highlighted: boolean;
  onOpen: () => void;
}) {
  const heading = (
    <span className="flex flex-wrap items-center gap-2">
      <span className="font-display text-heading font-semibold">{unit.listName}</span>
      {unit.reinforced && <Badge tone="brass">Reinforced</Badge>}
    </span>
  );
  return (
    <li
      id={`unit-${unit.key}`}
      data-testid="live-unit"
      data-highlighted={highlighted ? "true" : undefined}
      className={`scroll-mt-24 rounded-card ${highlighted ? "ring-3 ring-ember" : ""}`}
    >
      {unit.card ? (
        <button
          type="button"
          onClick={onOpen}
          aria-haspopup="dialog"
          className="plate plate-hover flex min-h-24 w-full flex-col gap-3 p-card text-left"
        >
          {heading}
          <StatBoxes stats={headlineStats(unit.card)} />
        </button>
      ) : (
        <div className="plate flex min-h-24 flex-col gap-2 p-card">
          {heading}
          <p className="text-base text-muted">No unit data yet.</p>
        </div>
      )}
    </li>
  );
}
