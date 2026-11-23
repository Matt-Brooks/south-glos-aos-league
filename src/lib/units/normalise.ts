/**
 * Unit names. Each full entry name is its own unit, including its loadout.
 * Names merge automatically only when they differ by case, spacing or
 * apostrophe style. A likely typo is flagged for an admin, never merged or
 * split silently.
 */

/** Matches names that differ only by case, spacing or apostrophe style. */
export function unitKey(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/[‘’`]/g, "'")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

/** The name as written, with spacing tidied. */
export const tidyName = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ");

/** The text before " with ", such as "Infernal Cohort". Null when there is no loadout. */
export function baseNameOf(name: string): string | null {
  const index = tidyName(name).toLowerCase().indexOf(" with ");
  return index > 0 ? tidyName(name).slice(0, index) : null;
}

export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

/** Typos change a letter or two. Short names are left alone, since "Lord" v "Lore" is not a typo. */
export const TYPO_MAX_DISTANCE = 2;
export const TYPO_MIN_LENGTH = 6;

export function isLikelyTypo(a: string, b: string): boolean {
  const [x, y] = [unitKey(a), unitKey(b)];
  if (x === y) return false;
  if (Math.min(x.length, y.length) < TYPO_MIN_LENGTH) return false;
  // Different loadouts are different units, even when their names are close.
  const [baseX, baseY] = [baseNameOf(x), baseNameOf(y)];
  if (baseX && baseY && unitKey(baseX) === unitKey(baseY)) {
    const loadout = (key: string, base: string) => key.slice(base.length + 6);
    return editDistance(loadout(x, baseX), loadout(y, baseY)) <= 1;
  }
  return editDistance(x, y) <= TYPO_MAX_DISTANCE;
}

/** Why two different units have names close enough to need a look. */
export function ambiguityReason(a: string, b: string): string | null {
  const [x, y] = [unitKey(a), unitKey(b)];
  if (x === y) return null;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  const strip = (key: string) => key.replace(/\s*\([^)]*\)\s*$/, "");
  if (strip(long) === short || strip(short) === strip(long)) {
    return "The names differ only by a note in brackets, such as a Scourge edition. Kept separate.";
  }
  const [baseX, baseY] = [baseNameOf(x), baseNameOf(y)];
  if (baseX && baseY && baseX === baseY) {
    return `Two loadouts of ${tidyName(baseNameOf(a)!)}. Kept separate.`;
  }
  if (long.startsWith(`${short} `)) {
    return "One name starts with the other, such as a hero and the same hero on a mount. Kept separate.";
  }
  return null;
}

export interface KnownAlias {
  aliasKey: string;
  unitId: number;
}

export interface KnownUnit {
  id: number;
  name: string;
}

export type NameDecision =
  | { kind: "known"; name: string; unitId: number }
  /** `unitId` is a negative placeholder until the unit is created. */
  | { kind: "new"; name: string; unitId: number }
  /** A likely typo of an existing name. It joins that unit, flagged for review. */
  | { kind: "review"; name: string; unitId: number; closest: string };

/**
 * Decides where each written name belongs. Pass the most common names first,
 * so the usual spelling becomes the canonical one. New names are matched
 * against earlier new names too, using the returned placeholder ids (negative).
 */
export function planNames(
  names: string[],
  units: KnownUnit[],
  aliases: KnownAlias[],
): NameDecision[] {
  const byKey = new Map(aliases.map((alias) => [alias.aliasKey, alias.unitId]));
  const known: KnownUnit[] = [...units];
  const decisions: NameDecision[] = [];
  let placeholder = -1;

  for (const raw of names) {
    const name = tidyName(raw);
    const key = unitKey(name);
    const existing = byKey.get(key);
    if (existing !== undefined) {
      decisions.push({ kind: "known", name, unitId: existing });
      continue;
    }
    const near = known
      .filter((unit) => isLikelyTypo(unit.name, name))
      .sort((a, b) => editDistance(unitKey(a.name), key) - editDistance(unitKey(b.name), key))[0];
    if (near) {
      decisions.push({ kind: "review", name, unitId: near.id, closest: near.name });
      byKey.set(key, near.id);
      continue;
    }
    const id = placeholder--;
    decisions.push({ kind: "new", name, unitId: id });
    known.push({ id, name });
    byKey.set(key, id);
  }
  return decisions;
}

/** Most common spelling first, then alphabetical, so results never depend on row order. */
export function orderNames(names: string[]): string[] {
  const counts = new Map<string, number>();
  for (const name of names.map(tidyName)) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name]) => name);
}
