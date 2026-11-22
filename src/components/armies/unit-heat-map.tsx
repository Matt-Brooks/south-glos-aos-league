import Link from "next/link";
import { HeatLegend, heatStyle } from "@/components/armies/heat";
import { UnitLabel } from "@/components/units/unit-label";
import { formatPercent } from "@/lib/format";
import { heatLevel, type FrequencyRow } from "@/lib/armies/analysis";
import type { ArmyList } from "@/lib/armies/types";
import type { UnitIndex } from "@/lib/unit-data/matching";

/** Units by list, with sticky unit names so it can scroll on a phone. */
export function UnitHeatMap({
  lists,
  rows,
  unitIndex,
  faction,
}: {
  lists: ArmyList[];
  rows: FrequencyRow[];
  unitIndex: UnitIndex;
  faction: string;
}) {
  return (
    <div className="space-y-2">
      <HeatLegend label="Share of lists with the unit:" />
      <p className="text-xs text-foreground/70">
        Numbers are copies in that list. Two copies still count as one list.
      </p>
      <div className="max-h-[75vh] overflow-auto rounded border border-black/10 dark:border-white/15" tabIndex={0} role="region" aria-label="Units by list" data-testid="unit-heat-map">
        <table className="border-separate border-spacing-0 text-xs">
          <thead>
            <tr>
              <th scope="col" className="sticky top-0 left-0 z-30 w-36 min-w-36 border-b border-black/20 bg-background p-2 text-left align-bottom font-semibold dark:border-white/25">
                Unit
              </th>
              {lists.map((list) => (
                <th key={list.id} scope="col" className="sticky top-0 z-20 border-b border-black/20 bg-background p-1 align-bottom font-medium dark:border-white/25">
                  <Link
                    href={`/aos/lists/${list.id}`}
                    title={`${list.player}: ${list.name}`}
                    className="mx-auto block max-h-36 overflow-hidden text-left underline underline-offset-2 [writing-mode:vertical-rl]"
                  >
                    {list.name}
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row" className="sticky left-0 z-10 w-36 max-w-36 min-w-36 border-b border-black/10 bg-background p-2 text-left font-medium break-words dark:border-white/15">
                  <UnitLabel name={row.name} index={unitIndex} faction={faction} />
                  <span className="block font-normal text-foreground/70">
                    {row.listsWith} of {lists.length} ({formatPercent(row.frequency)})
                  </span>
                </th>
                {row.counts.map((count, index) => (
                  <td key={lists[index].id} className="border-b border-black/10 p-0.5 dark:border-white/15">
                    <span
                      role="img"
                      aria-label={
                        count > 0
                          ? `${row.name}: ${count} in ${lists[index].name}`
                          : `${row.name}: none in ${lists[index].name}`
                      }
                      className="flex size-8 items-center justify-center rounded-sm font-semibold tabular-nums"
                      style={count > 0 ? heatStyle(heatLevel(row.frequency)) : undefined}
                    >
                      {count > 0 ? count : ""}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
