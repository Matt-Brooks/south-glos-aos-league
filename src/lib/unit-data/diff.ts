import type { UnitChangeSummary, UnitRecord } from "./types";

/** JSON with sorted keys, because the database may reorder stored objects. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(object[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

const label = (unit: UnitRecord) => `${unit.name} (${unit.faction})`;
const byName = (a: string, b: string) => a.localeCompare(b);

export type UnitDiff = Pick<
  UnitChangeSummary,
  "added" | "removed" | "renamed" | "pointsChanged" | "statsChanged"
>;

/** What changed between two loads, matching units by their stable source id. */
export function diffUnits(before: UnitRecord[], after: UnitRecord[]): UnitDiff {
  const previous = new Map(before.map((unit) => [unit.sourceId, unit]));
  const current = new Map(after.map((unit) => [unit.sourceId, unit]));
  const diff: UnitDiff = {
    added: [],
    removed: [],
    renamed: [],
    pointsChanged: [],
    statsChanged: [],
  };

  for (const unit of after) {
    const old = previous.get(unit.sourceId);
    if (!old) {
      diff.added.push(label(unit));
      continue;
    }
    if (old.name !== unit.name) {
      diff.renamed.push({ from: old.name, to: unit.name });
    }
    if (
      old.points !== unit.points ||
      stableJson(old.pointsByCatalogue) !== stableJson(unit.pointsByCatalogue)
    ) {
      diff.pointsChanged.push({
        name: label(unit),
        from: old.points,
        to: unit.points,
      });
    }
    const fields = (["stats", "weapons", "abilities", "keywords"] as const).filter(
      (field) => stableJson(old[field]) !== stableJson(unit[field]),
    );
    if (fields.length > 0) diff.statsChanged.push({ name: label(unit), fields });
  }
  for (const unit of before) {
    if (!current.has(unit.sourceId)) diff.removed.push(label(unit));
  }

  diff.added.sort(byName);
  diff.removed.sort(byName);
  diff.renamed.sort((a, b) => a.to.localeCompare(b.to));
  diff.pointsChanged.sort((a, b) => a.name.localeCompare(b.name));
  diff.statsChanged.sort((a, b) => a.name.localeCompare(b.name));
  return diff;
}
