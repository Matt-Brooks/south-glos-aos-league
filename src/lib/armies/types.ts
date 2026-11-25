export interface ArmyEnhancement {
  name: string;
  points: number | null;
  includedInUnitPoints: boolean;
}

export interface ArmyListUnit {
  listUnitId: number;
  /** As written in the list. */
  name: string;
  /** The canonical unit, or null for a Regiment of Renown's header line. */
  unitId: number | null;
  unitName: string | null;
  baseName: string | null;
  /** Null until known. Never guessed. */
  isHero: boolean | null;
  /** True on the entry where this unit first appeared in a confirmed game. */
  firstSeen: boolean;
  points: number | null;
  regimentIndex: number;
  regimentName: string;
  isGeneral: boolean;
  isReinforced: boolean;
  kind: "unit" | "renown_regiment" | "renown_unit";
  enhancements: ArmyEnhancement[];
}

export interface ArmyList {
  id: number;
  name: string;
  points: number;
  faction: string;
  /** Who played it. A list can be posted by someone else. */
  player: string | null;
  /** Points levels of the public games it was played in, for the stats points scope. */
  pointsLevels: number[];
  postedAt: string | null;
  battleFormation: string | null;
  battleFormationPoints: number | null;
  armyOfRenown: string | null;
  spellLore: string | null;
  prayerLore: string | null;
  manifestationLore: string | null;
  manifestationLorePoints: number | null;
  factionTerrain: string | null;
  factionTerrainPoints: number | null;
  drops: number | null;
  wounds: number | null;
  tactics: string[];
  /** In list order. */
  units: ArmyListUnit[];
}
