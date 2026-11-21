import { matchKey } from "../armies/names";

export interface IndexedUnit {
  id: number;
  sourceId: string;
  name: string;
  faction: string;
  points: number | null;
  pointsByCatalogue: Record<string, number>;
}

export type AliasStatus = "normalised" | "confirmed" | "unmatched" | "stale";

export interface AliasRow {
  faction: string;
  aliasKey: string;
  aliasName: string;
  targetSourceId: string | null;
  status: AliasStatus;
  closestSourceId: string | null;
  closestName: string | null;
}

export interface UnitIndex {
  byKey: Map<string, IndexedUnit[]>;
  bySourceId: Map<string, IndexedUnit>;
  aliases: Map<string, AliasRow>;
  version: {
    commitHash: string;
    commitDate: string;
    sourceUrl: string;
    licence: string;
  } | null;
}

export const aliasId = (faction: string, key: string) => `${faction}|${key}`;

export function buildUnitIndex(
  units: IndexedUnit[],
  aliases: AliasRow[],
  version: UnitIndex["version"],
): UnitIndex {
  const byKey = new Map<string, IndexedUnit[]>();
  for (const unit of units) {
    const key = matchKey(unit.name);
    byKey.set(key, [...(byKey.get(key) ?? []), unit]);
  }
  return {
    byKey,
    bySourceId: new Map(units.map((unit) => [unit.sourceId, unit])),
    aliases: new Map(
      aliases.map((alias) => [aliasId(alias.faction, alias.aliasKey), alias]),
    ),
    version,
  };
}

export const emptyUnitIndex = (): UnitIndex => buildUnitIndex([], [], null);

const inFactionCatalogue = (unit: IndexedUnit, faction: string) =>
  Object.keys(unit.pointsByCatalogue).some(
    (name) => name === faction || name.startsWith(`${faction} - `),
  );

function matchByName(
  candidates: IndexedUnit[],
  faction: string | null,
): IndexedUnit | null {
  if (candidates.length === 0) return null;
  if (faction) {
    const own = candidates.find((unit) => unit.faction === faction);
    if (own) return own;
    const available = candidates.filter((unit) => inFactionCatalogue(unit, faction));
    if (available.length === 1) return available[0];
    if (available.length > 1) return null;
  }
  // A name that belongs to several factions is too ambiguous to guess.
  return candidates.length === 1 ? candidates[0] : null;
}

/** Finds the data for a list's unit name, or null if there is no safe match. */
export function resolveUnit(
  index: UnitIndex,
  name: string,
  faction: string | null,
): IndexedUnit | null {
  const key = matchKey(name);
  if (faction) {
    const alias = index.aliases.get(aliasId(faction, key));
    if (
      alias?.targetSourceId &&
      (alias.status === "confirmed" || alias.status === "normalised")
    ) {
      const target = index.bySourceId.get(alias.targetSourceId);
      if (target) return target;
    }
  }
  return matchByName(index.byKey.get(key) ?? [], faction);
}

/** Current points for this faction and Army of Renown, before Reinforced. */
export function currentPoints(
  unit: IndexedUnit,
  faction: string | null,
  armyOfRenown: string | null,
): number | null {
  const options = [
    faction && armyOfRenown ? `${faction} - ${armyOfRenown}` : null,
    armyOfRenown,
    faction,
  ];
  for (const name of options) {
    if (name && unit.pointsByCatalogue[name] !== undefined) {
      return unit.pointsByCatalogue[name];
    }
  }
  return unit.points;
}

export interface PointsNote {
  listPoints: number;
  currentPoints: number;
}

/**
 * Compares like with like. The list's points are never changed: this only
 * decides whether the card should mention a different current value.
 */
export function pointsNote(
  unit: IndexedUnit,
  context: {
    faction: string | null;
    armyOfRenown?: string | null;
    listPoints: number | null;
    isReinforced?: boolean;
    /** Enhancement costs the list already counted in the unit's points. */
    includedPoints?: number;
  },
): PointsNote | null {
  if (context.listPoints === null) return null;
  const base = currentPoints(unit, context.faction, context.armyOfRenown ?? null);
  if (base === null) return null;
  const comparable =
    base * (context.isReinforced ? 2 : 1) + (context.includedPoints ?? 0);
  return comparable === context.listPoints
    ? null
    : { listPoints: context.listPoints, currentPoints: comparable };
}

function levenshtein(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const saved = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        previous + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      previous = saved;
    }
  }
  return row[b.length];
}

function similarity(a: string, b: string): number {
  const x = matchKey(a);
  const y = matchKey(b);
  const longest = Math.max(x.length, y.length) || 1;
  const left = new Set(x.split(" "));
  const right = new Set(y.split(" "));
  const shared = [...left].filter((word) => right.has(word)).length;
  return (
    0.6 * (1 - levenshtein(x, y) / longest) +
    0.4 * (shared / new Set([...left, ...right]).size)
  );
}

/** The most similar unit, preferring the same faction. For review only. */
export function closestUnit(
  name: string,
  faction: string,
  units: IndexedUnit[],
): IndexedUnit | null {
  let best: IndexedUnit | null = null;
  let bestScore = -1;
  for (const unit of units) {
    const score = similarity(name, unit.name) + (unit.faction === faction ? 0.05 : 0);
    if (score > bestScore) {
      best = unit;
      bestScore = score;
    }
  }
  return best;
}

export interface AliasSync {
  upserts: AliasRow[];
  /** Automatic rows that are no longer needed. */
  removeIds: string[];
  stale: { faction: string; alias: string }[];
  unmatchedNames: number;
}

/**
 * Keeps aliases in step with list names and the current data. Confirmed
 * choices are kept unless their target has gone, when they are flagged stale.
 */
export function syncAliases(
  listNames: { faction: string; name: string }[],
  units: IndexedUnit[],
  existing: AliasRow[],
): AliasSync {
  const index = buildUnitIndex(units, [], null);
  const current = new Map(
    existing.map((alias) => [aliasId(alias.faction, alias.aliasKey), alias]),
  );
  const upserts = new Map<string, AliasRow>();
  const removeIds = new Set<string>();
  const stale = new Map<string, { faction: string; alias: string }>();
  const unmatched = new Set<string>();

  const review = (faction: string, name: string, key: string, status: "unmatched" | "stale") => {
    const closest = closestUnit(name, faction, units);
    upserts.set(aliasId(faction, key), {
      faction,
      aliasKey: key,
      aliasName: name,
      targetSourceId: null,
      status,
      closestSourceId: closest?.sourceId ?? null,
      closestName: closest?.name ?? null,
    });
    unmatched.add(aliasId(faction, key));
    if (status === "stale") stale.set(aliasId(faction, key), { faction, alias: name });
  };

  const seen = new Set<string>();
  for (const { faction, name } of listNames) {
    const key = matchKey(name);
    const id = aliasId(faction, key);
    if (seen.has(id)) continue;
    seen.add(id);
    const row = current.get(id);

    if (row?.status === "confirmed" && row.targetSourceId) {
      if (!index.bySourceId.has(row.targetSourceId)) {
        review(faction, name, key, "stale");
      }
      continue;
    }

    const match = matchByName(index.byKey.get(key) ?? [], faction);
    if (!match) {
      const lostTarget =
        row?.status === "stale" ||
        (row?.status === "normalised" &&
          !!row.targetSourceId &&
          !index.bySourceId.has(row.targetSourceId));
      review(faction, name, key, lostTarget ? "stale" : "unmatched");
    } else if (match.name === name.trim()) {
      if (row) removeIds.add(id);
    } else {
      upserts.set(id, {
        faction,
        aliasKey: key,
        aliasName: name,
        targetSourceId: match.sourceId,
        status: "normalised",
        closestSourceId: match.sourceId,
        closestName: match.name,
      });
    }
  }

  // Aliases for names no longer in any list still get checked.
  for (const [id, row] of current) {
    if (seen.has(id)) continue;
    if (row.targetSourceId && !index.bySourceId.has(row.targetSourceId)) {
      review(row.faction, row.aliasName, row.aliasKey, "stale");
    }
  }

  return {
    upserts: [...upserts.values()],
    removeIds: [...removeIds],
    stale: [...stale.values()],
    unmatchedNames: unmatched.size,
  };
}
