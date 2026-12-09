/** The parts of a list that decide its drops. Safe to import from client components. */
export interface DropInput {
  drops: number | null;
  units: { kind: "unit" | "renown_regiment" | "renown_unit"; regimentIndex: number; regimentName: string }[];
}

/** Auxiliary units are each deployed on their own. */
const isAuxiliary = (regimentName: string) => /^auxiliar/i.test(regimentName.trim());

/**
 * A list's drops: the separate deployments it makes. The number stated in the
 * export wins. Otherwise each regiment (General's Regiment and Regiment 1..n)
 * is one drop, and each auxiliary unit and each Regiment of Renown is one more.
 * Null for a list with no units.
 */
export function dropsOf(list: DropInput): number | null {
  if (list.drops !== null) return list.drops;
  if (list.units.length === 0) return null;
  const units = list.units.filter((unit) => unit.kind === "unit");
  const regiments = new Set(
    units.filter((unit) => !isAuxiliary(unit.regimentName)).map((unit) => unit.regimentIndex),
  ).size;
  const auxiliaries = units.filter((unit) => isAuxiliary(unit.regimentName)).length;
  const renown = list.units.filter((unit) => unit.kind === "renown_regiment").length;
  return regiments + auxiliaries + renown;
}
