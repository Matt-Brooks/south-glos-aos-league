import {
  NO_LICENCE,
  type SourceVersion,
  type UnitDataSource,
  type UnitRecord,
} from "../types";

/** Made-up unit data for automated tests. Contains no real rules. */
function unit(
  sourceId: string,
  name: string,
  faction: string,
  points: number,
  over: Partial<UnitRecord> = {},
): UnitRecord {
  return {
    sourceId,
    name,
    faction,
    points,
    pointsByCatalogue: { [faction]: points },
    stats: { move: "6\"", health: "10", save: "4+", control: "2", banishment: null },
    weapons: [
      { name: "Test Blade", type: "melee", range: null, attacks: "3", hit: "4+", wound: "3+", rend: "1", damage: "2", ability: "Crit (Test)" },
      { name: "Test Bow", type: "ranged", range: "12\"", attacks: "2", hit: "4+", wound: "4+", rend: null, damage: "1", ability: null },
    ],
    abilities: [
      { name: "Test Ability", type: "Passive", timing: null, cost: null, declare: null, effect: "Placeholder effect for testing.", keywords: null },
    ],
    keywords: ["TEST", faction.toUpperCase()],
    ...over,
  };
}

const VERSION_A: SourceVersion = {
  commitHash: "a".repeat(40),
  commitDate: "2026-11-01T12:00:00Z",
  url: "https://example.test/unit-data",
  licence: NO_LICENCE,
};
const VERSION_B: SourceVersion = {
  ...VERSION_A,
  commitHash: "b".repeat(40),
  commitDate: "2026-11-02T12:00:00Z",
};

const UNITS_A = [
  unit("fx-mancrusher", "Mancrusher Gargant", "Sons of Behemat", 999),
  unit("fx-warstomper", "Warstomper Mega-Gargant", "Sons of Behemat", 390),
  unit("fx-brodd", "King Brodd", "Sons of Behemat", 430),
  unit("fx-liberators", "Liberators", "Stormcast Eternals", 90),
  unit("fx-droggz", "Droggz da Sunchompa", "Gloomspite Gitz", 170),
  unit("fx-vampire", "Vampire Lord on Nightmare Steed", "Soulblight Gravelords", 190),
];

const UNITS_B = UNITS_A.map((item) =>
  item.sourceId === "fx-brodd"
    ? { ...item, points: 440, pointsByCatalogue: { "Sons of Behemat": 440 } }
    : item,
);

export function createFixtureSource(version: "a" | "b"): UnitDataSource {
  const current = version === "a" ? VERSION_A : VERSION_B;
  return {
    latest: async () => current,
    load: async () => (version === "a" ? UNITS_A : UNITS_B),
  };
}
