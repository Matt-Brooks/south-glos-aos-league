/** Source-neutral unit data. A new source only has to produce these shapes. */

export interface UnitCoreStats {
  move: string | null;
  health: string | null;
  save: string | null;
  control: string | null;
  banishment: string | null;
}

export interface UnitWeapon {
  name: string;
  type: "melee" | "ranged";
  range: string | null;
  attacks: string | null;
  hit: string | null;
  wound: string | null;
  rend: string | null;
  damage: string | null;
  ability: string | null;
}

export interface UnitAbility {
  name: string;
  type: string;
  timing: string | null;
  cost: string | null;
  declare: string | null;
  effect: string | null;
  keywords: string | null;
}

export interface UnitRecord {
  sourceId: string;
  name: string;
  faction: string;
  /** Default current points, before Reinforced. */
  points: number | null;
  /** Current points by faction or Army of Renown catalogue. */
  pointsByCatalogue: Record<string, number>;
  stats: UnitCoreStats;
  weapons: UnitWeapon[];
  abilities: UnitAbility[];
  keywords: string[];
}

export interface SourceVersion {
  commitHash: string;
  /** ISO 8601. */
  commitDate: string;
  url: string;
  /** The source's stated licence, or NO_LICENCE. */
  licence: string;
}

export const NO_LICENCE = "None stated";

/** The swappable boundary: replace this to change where unit data comes from. */
export interface UnitDataSource {
  latest(): Promise<SourceVersion>;
  load(version: SourceVersion): Promise<UnitRecord[]>;
}

export interface UnitChangeSummary {
  /** True for the first load, when every unit is new. */
  baseline: boolean;
  totalUnits: number;
  added: string[];
  removed: string[];
  renamed: { from: string; to: string }[];
  pointsChanged: { name: string; from: number | null; to: number | null }[];
  statsChanged: { name: string; fields: string[] }[];
  staleAliases: { faction: string; alias: string }[];
  /** List unit names with no match, waiting for review in /admin. */
  unmatchedNames: number;
  licenceChanged: { from: string; to: string } | null;
}
