"use client";

import { useState } from "react";
import { heatStyle } from "@/components/armies/heat";
import { UnitHoverCard } from "@/components/units/unit-hover-card";
import { heatLevel } from "@/lib/armies/heat-level";
import type { UnitCardProps } from "@/lib/unit-data/card-props";

const percent = (share: number) => `${Math.round(share * 100)}%`;

/** Which units are taken together. Tapping a cell shows its count and share. */
export function CooccurrenceMap({
  labels,
  counts,
  n,
  cards,
}: {
  labels: string[];
  counts: number[][];
  n: number;
  /** Hover card for each label, or null when the unit has no match. */
  cards: (UnitCardProps | null)[];
}) {
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const unitName = (index: number) => {
    const card = cards[index];
    return card ? <UnitHoverCard name={labels[index]} card={card} /> : labels[index];
  };

  const describe = (row: number, column: number) => {
    const count = counts[row][column];
    return row === column
      ? `${labels[row]}: in ${count} of ${n} lists (${percent(count / n)})`
      : `${labels[row]} + ${labels[column]}: together in ${count} of ${n} lists (${percent(count / n)})`;
  };

  return (
    <div className="space-y-2">
      <p
        role="status"
        data-testid="pair-readout"
        className="min-h-9 rounded bg-black/[.05] px-2 py-2 text-xs dark:bg-white/10"
      >
        {selected ? describe(selected[0], selected[1]) : "Tap a square to see the count and percentage."}
      </p>
      <div className="max-h-[75vh] overflow-auto rounded border border-black/10 dark:border-white/15" tabIndex={0} role="region" aria-label="Units taken together" data-testid="cooccurrence-map">
        <table className="border-separate border-spacing-0 text-xs">
          <thead>
            <tr>
              <th scope="col" className="sticky top-0 left-0 z-30 w-36 min-w-36 border-b border-black/20 bg-background p-2 text-left align-bottom font-semibold dark:border-white/25">
                Unit
              </th>
              {labels.map((label, column) => (
                <th key={label} scope="col" title={label} className="sticky top-0 z-20 border-b border-black/20 bg-background p-1 align-bottom font-medium dark:border-white/25">
                  <span className="mx-auto block max-h-36 overflow-hidden text-left [writing-mode:vertical-rl]">
                    {unitName(column)}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {labels.map((label, row) => (
              <tr key={label}>
                <th scope="row" className="sticky left-0 z-10 w-36 max-w-36 min-w-36 border-b border-black/10 bg-background p-2 text-left font-medium break-words dark:border-white/15">
                  {unitName(row)}
                </th>
                {labels.map((other, column) => {
                  const count = counts[row][column];
                  const isSelected = selected?.[0] === row && selected?.[1] === column;
                  return (
                    <td key={other} className="border-b border-black/10 p-0.5 dark:border-white/15">
                      {count > 0 ? (
                        <button
                          type="button"
                          aria-label={describe(row, column)}
                          aria-pressed={isSelected}
                          onClick={() => setSelected([row, column])}
                          className={`flex size-8 items-center justify-center rounded-sm font-semibold tabular-nums ${
                            isSelected ? "outline-2 outline-offset-1 outline-foreground" : ""
                          } ${row === column ? "bg-black/10 text-foreground dark:bg-white/15" : ""}`}
                          style={row === column ? undefined : heatStyle(heatLevel(count / n))}
                        >
                          {count}
                        </button>
                      ) : (
                        <span className="block size-8" aria-hidden="true" />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
