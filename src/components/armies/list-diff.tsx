import { UnitLabel } from "@/components/units/unit-label";
import type { ListDiff } from "@/lib/armies/analysis";
import type { UnitIndex } from "@/lib/unit-data/matching";

const copies = (count: number) => (count > 1 ? ` x${count}` : "");

export function ListDiffView({
  diff,
  unitIndex,
  faction,
}: {
  diff: ListDiff;
  unitIndex: UnitIndex;
  faction: string;
}) {
  if (diff.isSame) {
    return <p className="text-sm text-foreground/70">No changes from the previous version.</p>;
  }
  return (
    <div className="space-y-2 text-sm">
      {diff.added.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold">Added</h4>
          <ul>
            {diff.added.map((unit) => (
              <li key={unit.name} className="text-emerald-800 dark:text-emerald-300">
                <span aria-hidden="true">+ </span>
                <UnitLabel name={unit.name} index={unitIndex} faction={faction} />
                {copies(unit.count)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {diff.removed.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold">Removed</h4>
          <ul>
            {diff.removed.map((unit) => (
              <li key={unit.name} className="text-red-800 dark:text-red-300">
                <span aria-hidden="true">− </span>
                <UnitLabel name={unit.name} index={unitIndex} faction={faction} />
                {copies(unit.count)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {diff.changed.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold">Changed</h4>
          <ul className="space-y-1">
            {diff.changed.map((unit) => (
              <li key={unit.name}>
                <UnitLabel name={unit.name} index={unitIndex} faction={faction} />
                <span className="block text-xs text-foreground/70">
                  {unit.changes.join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {diff.settings.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold">List choices</h4>
          <ul className="space-y-1">
            {diff.settings.map((setting) => (
              <li key={setting.label} className="break-words">
                {setting.label}
                <span className="block text-xs text-foreground/70">
                  {setting.from ?? "None"} to {setting.to ?? "None"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
