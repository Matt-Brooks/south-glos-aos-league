import { describe, expect, it } from "vitest";
import { readImportSources } from "../import/read-sources";
import { buildImport } from "../import/transform";
import { cleanLine, formatList, parseList, type ParsedList } from "./list-parser";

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

/** Exactly as Sigdex exports it, without its default Discord formatting. */
const SIGDEX = `Q4 Bones 1990/2000 pts

Soulblight Gravelords
Deathmarch
General's Handbook 2026-27
Drops: 3
Wounds: 123
Spell Lore - Lore of Undeath
Manifestation Lore - Manifestations of the Grave

Battle Tactic Cards: Siege of Ashes, Burning for Vengeance

General's Regiment
Mannfred von Carstein, Mortarch of Night (410)
• General
Necromancer (110)
Deathrattle Skeletons (180)
• Reinforced
Revenant Draconith (170)
Fell Bats (90)

Regiment 1
Vengorian Lord (Scourge of Aqshy) (310)
• Shard of Night
• Immortal Ego
Wight King (80)
Barrow Guard (260)
• Reinforced
• The Incarnadine Killers (10)

Regiment 2
Wight King on Skeletal Steed (180)
Barrow Knights (190)

Faction Terrain
Cursed Sepulchre


Created with Sigdex: sigdex.io
App Version: 18.0.12
Data Version: v45`;

/** Sigdex's default: the same list in a Discord code block. */
const SIGDEX_DISCORD = "```\n" + SIGDEX + "\n```";

describe("list formats", () => {
  it("reads a Sigdex list in full, faction terrain included", () => {
    const result = parseList(SIGDEX);
    if (!result.ok) throw new Error(result.error);
    expect(result.pointsMatch).toBe(true);
    expect(result.list).toMatchObject({
      name: "Q4 Bones",
      points: 1990,
      pointsLimit: 2000,
      sourceApp: "Sigdex",
      faction: "Soulblight Gravelords",
      battleFormation: "Deathmarch",
      handbookYear: "2026-27",
      drops: 3,
      wounds: 123,
      spellLore: "Lore of Undeath",
      manifestationLore: "Manifestations of the Grave",
      tactics: ["Siege of Ashes", "Burning for Vengeance"],
      factionTerrain: "Cursed Sepulchre",
      regimentCount: 3,
      unparsed: [],
    });
    expect(result.list.units.map((u) => u.name)).toEqual([
      "Mannfred von Carstein, Mortarch of Night",
      "Necromancer",
      "Deathrattle Skeletons",
      "Revenant Draconith",
      "Fell Bats",
      "Vengorian Lord (Scourge of Aqshy)",
      "Wight King",
      "Barrow Guard",
      "Wight King on Skeletal Steed",
      "Barrow Knights",
    ]);
    const barrowGuard = result.list.units.find((u) => u.name === "Barrow Guard")!;
    expect(barrowGuard).toMatchObject({ isReinforced: true, points: 260 });
    expect(barrowGuard.enhancements).toEqual([expect.objectContaining({ name: "The Incarnadine Killers", points: 10 })]);
  });

  it("reads Sigdex's Discord format exactly like the plain list", () => {
    expect(parseList(SIGDEX_DISCORD)).toEqual(parseList(SIGDEX));
  });

  it("reads a Warhammer app export with or without a Discord code block", () => {
    const plain = parseList(FIXTURE);
    expect(plain.ok && plain.list.factionTerrain).toBe("Cursed Sepulchre");
    expect(plain.ok && plain.list.sourceApp).toBe("Warhammer Age of Sigmar: The App");
    expect(parseList("```\n" + FIXTURE + "\n```")).toEqual(plain);
    expect(parseList("```text\n" + FIXTURE + "\n```")).toEqual(plain);
    // Fences stuck to the first and last lines.
    expect(parseList("```" + FIXTURE + "```")).toEqual(plain);
  });

  it("ignores chat formatting: bold, italics, quotes, escapes, markdown bullets and odd spaces", () => {
    const formatted = SIGDEX.split("\n")
      .map((line) => {
        if (line === "General's Regiment" || /^Regiment \d$/.test(line) || line === "Faction Terrain") return `**${line}**`;
        if (line.startsWith("• ")) return line.replace("• ", "- ");
        if (line === "Soulblight Gravelords") return `> __${line}__`;
        if (line.startsWith("Drops")) return `*${line}*`;
        if (line.startsWith("Wight King (80)")) return `Wight King (80)​`;
        return line;
      })
      .join("\n")
      .replace("Q4 Bones", "Q4 Bones \*");
    const result = parseList(formatted);
    if (!result.ok) throw new Error(result.error);
    const { name, ...rest } = result.list;
    const original = parseList(SIGDEX);
    if (!original.ok) throw new Error(original.error);
    const { name: _name, ...expected } = original.list;
    expect(name).toBe("Q4 Bones *");
    expect(rest).toEqual(expected);
  });

  it("keeps a stray line after the faction terrain out of it", () => {
    const result = parseList(SIGDEX.replace("Cursed Sepulchre", "Cursed Sepulchre\nSomething else"));
    expect(result.ok && result.list.factionTerrain).toBe("Cursed Sepulchre");
    expect(result.ok && result.list.unparsed).toEqual(["Something else"]);
  });

  it("leaves ordinary lines alone", () => {
    expect(cleanLine("Spell Lore - Lore of Undeath")).toBe("Spell Lore - Lore of Undeath");
    expect(cleanLine("Mannfred von Carstein, Mortarch of Night (410)")).toBe("Mannfred von Carstein, Mortarch of Night (410)");
    expect(cleanLine("• The Incarnadine Killers (10)")).toBe("• The Incarnadine Killers (10)");
    expect(cleanLine("```")).toBe("");
    expect(cleanLine("**Regiment 1**")).toBe("Regiment 1");
  });
});
