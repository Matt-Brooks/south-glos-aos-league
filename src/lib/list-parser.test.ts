import { describe, expect, it } from "vitest";
import { readImportSources } from "../import/read-sources";
import { buildImport } from "../import/transform";
import { formatList, parseList, type ParsedList } from "./list-parser";

const FIXTURE = `1000 Infantry 960/1000 pts
Soulblight Gravelords
Bacchanal of Blood
General's Handbook 2025-26
Drops: 2
Wounds: 81
Spell Lore - Lore of Undeath
Manifestation Lore - Manifestations of the Grave
Battle Tactic Cards: Intercept and Recover, Master the Paths

General's Regiment
Radukar the Beast (250)
• General
Askurgan Trueblades (130)
Dire Wolves (150)
Vargheists (120)
Deathrattle Skeletons (90)

Regiment 1
Vengorian Lord (220)
• Terminus Clock
• Immortal Ego

Faction Terrain
Cursed Sepulchre

Created with Warhammer Age of Sigmar: The App
App Version: 1.2.3
Data Version: 45`;

function parsed(text: string): ParsedList {
  const result = parseList(text);
  if (!result.ok) throw new Error(result.error);
  return result.list;
}

describe("parseList", () => {
  it("parses the league fixture", () => {
    const result = parseList(FIXTURE);
    expect(result).toMatchObject({ ok: true, calculatedPoints: 960, pointsMatch: true });
    const list = parsed(FIXTURE);
    expect(list).toMatchObject({
      name: "1000 Infantry",
      points: 960,
      pointsLimit: 1000,
      faction: "Soulblight Gravelords",
      battleFormation: "Bacchanal of Blood",
      handbookYear: "2025-26",
      drops: 2,
      wounds: 81,
      spellLore: "Lore of Undeath",
      manifestationLore: "Manifestations of the Grave",
      factionTerrain: "Cursed Sepulchre",
      regimentCount: 2,
      tactics: ["Intercept and Recover", "Master the Paths"],
      sourceApp: "Warhammer Age of Sigmar: The App",
      unparsed: [],
    });
    expect(list.units).toHaveLength(6);
    expect(list.units[0]).toMatchObject({ name: "Radukar the Beast", isGeneral: true });
    expect(list.units[5].enhancements.map((e) => e.name)).toEqual([
      "Terminus Clock",
      "Immortal Ego",
    ]);
  });

  it("splits tactics written with 'and', keeping Intercept and Recover whole", () => {
    const withTactics = (line: string) =>
      parsed(FIXTURE.replace(/Battle Tactic Cards:.*/, `Battle Tactic Cards: ${line}`)).tactics;
    expect(withTactics("Scouting Force and Smokescreen")).toEqual(["Scouting Force", "Smokescreen"]);
    expect(withTactics("Intercept and Recover and Master The Paths")).toEqual([
      "Intercept and Recover",
      "Master The Paths",
    ]);
  });

  it("reads a battleplan line exactly as written", () => {
    const text = FIXTURE.replace("Drops: 2", "Battleplan: Rooling Roots\nDrops: 2");
    expect(parsed(text).battleplan).toBe("Rooling Roots");
    expect(parsed(text).unparsed).toEqual([]);
    expect(parsed(FIXTURE).battleplan).toBeNull();
  });

  it("adds every costed part to the total", () => {
    const text = `Costed 200/1000 pts
Skaven
Formation (30)
Manifestation Lore - Some Lore (10 Points)

General's Regiment
Hero (100)
• General
• Reinforced
• Silver Wand (20)

Regiments of Renown
Hired Blades (30)
• Blade One

Faction Terrain
Gnawhole (10)`;
    const result = parseList(text);
    expect(result).toMatchObject({ ok: true, calculatedPoints: 200, pointsMatch: true });
    const list = parsed(text);
    expect(list.battleFormationPoints).toBe(30);
    expect(list.manifestationLorePoints).toBe(10);
    expect(list.units[0]).toMatchObject({ isGeneral: true, isReinforced: true });
    expect(list.units.map((u) => u.kind)).toEqual(["unit", "renown_regiment", "renown_unit"]);
  });

  it("does not count an enhancement the app already included", () => {
    const text = `App 120/1000 pts
Gloomspite Gitz
Pack

General's Regiment
Boss (120)
• Loontouched - (20) Points`;
    expect(parseList(text)).toMatchObject({ calculatedPoints: 120, pointsMatch: true });
    expect(parsed(text).units[0].enhancements[0]).toEqual({
      name: "Loontouched",
      points: 20,
      includedInUnitPoints: true,
    });
  });

  it("reports when the points do not add up", () => {
    const result = parseList(FIXTURE.replace("Vargheists (120)", "Vargheists (130)"));
    expect(result).toMatchObject({ ok: true, calculatedPoints: 970, pointsMatch: false });
  });

  it("reads the old Grand Alliance header", () => {
    const list = parsed(FIXTURE.replace(
      "Soulblight Gravelords\nBacchanal of Blood",
      "Grand Alliance Death | Soulblight Gravelords | Bacchanal of Blood",
    ));
    expect(list.faction).toBe("Soulblight Gravelords");
    expect(list.battleFormation).toBe("Bacchanal of Blood");
  });

  it("reads an Army of Renown header", () => {
    const list = parsed(FIXTURE.replace(
      "Soulblight Gravelords\nBacchanal of Blood",
      "Soulblight Gravelords | Legion of Shyish\nArmy of Renown",
    ));
    expect(list.armyOfRenown).toBe("Legion of Shyish");
    expect(list.battleFormation).toBeNull();
    expect(list.unparsed).toEqual([]);
  });

  it("copes with phone pastes: CRLF, curly apostrophes and hidden marks", () => {
    const list = parsed(FIXTURE.replace(/'/g, "’").replace(/\n/g, "‎\r\n"));
    expect(list.regimentCount).toBe(2);
    expect(list.handbookYear).toBe("2025-26");
  });

  it("normalises faction spellings and flags unknown factions", () => {
    expect(parsed(FIXTURE.replace("Soulblight Gravelords", "Hedonites of Slannesh")).faction)
      .toBe("Hedonites of Slaanesh");
    expect(parsed(FIXTURE.replace("Soulblight Gravelords", "Not A Faction")).faction).toBeNull();
  });

  it("returns an error rather than throwing on junk", () => {
    expect(parseList("hello")).toMatchObject({ ok: false });
    expect(parseList("")).toMatchObject({ ok: false });
    expect(parseList("Name 100/1000 pts")).toMatchObject({ ok: false });
  });

  it("keeps lines it cannot place so the preview can show them", () => {
    const list = parsed(FIXTURE.replace("Drops: 2", "Drops: 2\nSomething odd"));
    expect(list.unparsed).toEqual(["Something odd"]);
  });
});

describe("formatList", () => {
  const { lists } = buildImport(readImportSources());

  it("round-trips every imported list", () => {
    expect(lists.length).toBeGreaterThan(30);
    for (const stored of lists) {
      const text = formatList({ ...stored, tactics: stored.tactics.map((t) => t.tactic) });
      const result = parseList(text);
      if (!result.ok) throw new Error(`${stored.name}: ${result.error}`);
      expect(result.pointsMatch, stored.name).toBe(true);
      expect(result.list.unparsed, stored.name).toEqual([]);
      expect(result.list).toMatchObject({
        points: stored.points,
        faction: stored.faction,
        battleFormation: stored.battleFormation,
        battleFormationPoints: stored.battleFormationPoints,
        armyOfRenown: stored.armyOfRenown,
        factionTerrain: stored.factionTerrain,
        factionTerrainPoints: stored.factionTerrainPoints,
        manifestationLorePoints: stored.manifestationLorePoints,
        tactics: stored.tactics.map((t) => t.tactic),
      });
      expect(
        result.list.units.map((u) => [u.name, u.points, u.isGeneral, u.isReinforced, u.kind, u.enhancements]),
        stored.name,
      ).toEqual(
        stored.units.map((u) => [u.name, u.points, u.isGeneral, u.isReinforced, u.kind, u.enhancements]),
      );
    }
  });
});
