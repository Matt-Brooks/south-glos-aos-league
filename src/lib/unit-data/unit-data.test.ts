import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { loadImport } from "../../import/load";
import { readImportSources } from "../../import/read-sources";
import { buildImport } from "../../import/transform";
import { matchKey } from "../armies/names";
import { cleanRulesText, parseBattleScribe } from "./battlescribe";
import { diffUnits, stableJson } from "./diff";
import {
  buildUnitIndex,
  closestUnit,
  currentPoints,
  pointsNote,
  resolveUnit,
  syncAliases,
  type AliasRow,
  type IndexedUnit,
} from "./matching";
import { confirmAlias, fetchUnitIndex } from "./queries";
import { refreshUnitData } from "./refresh";
import { createFixtureSource } from "./sources/fixture";
import { createGitHubSource } from "./sources/github";
import { NO_LICENCE, type UnitDataSource, type UnitRecord } from "./types";

const indexed = (
  sourceId: string,
  name: string,
  faction: string,
  points: number | null = 100,
  pointsByCatalogue: Record<string, number> = points === null ? {} : { [faction]: points },
): IndexedUnit => ({ id: sourceId.length, sourceId, name, faction, points, pointsByCatalogue });

const record = (sourceId: string, name: string, over: Partial<UnitRecord> = {}): UnitRecord => ({
  sourceId,
  name,
  faction: "Skaven",
  points: 100,
  pointsByCatalogue: { Skaven: 100 },
  stats: { move: "6\"", health: "1", save: "5+", control: "1", banishment: null },
  weapons: [],
  abilities: [],
  keywords: ["TEST"],
  ...over,
});

describe("BattleScribe parser", () => {
  const library = `<?xml version="1.0"?><catalogue name="Skaven - Library" library="true">
    <sharedSelectionEntries>
      <selectionEntry id="u1" name="Test Rats" type="unit">
        <categoryLinks><categoryLink name="INFANTRY"/><categoryLink name="HERO"/></categoryLinks>
        <profiles>
          <profile name="Test Rats" typeName="Unit"><characteristics>
            <characteristic name="Move">6"</characteristic><characteristic name="Health">2</characteristic>
            <characteristic name="Save">5+</characteristic><characteristic name="Control">1</characteristic>
          </characteristics></profile>
          <profile name="Skitter" typeName="Ability (Activated)"><characteristics>
            <characteristic name="Timing">Any Hero Phase</characteristic>
            <characteristic name="Effect">**Move** a ^^Test^^ unit.</characteristic>
          </characteristics></profile>
        </profiles>
        <selectionEntries><selectionEntry id="m1" name="Rat" type="model"><selectionEntries>
          <selectionEntry id="w1" name="Claws" type="upgrade"><profiles><profile name="Claws" typeName="Melee Weapon"><characteristics>
            <characteristic name="Atk">2</characteristic><characteristic name="Hit">4+</characteristic><characteristic name="Wnd">4+</characteristic>
            <characteristic name="Rnd">-</characteristic><characteristic name="Dmg">1</characteristic><characteristic name="Ability">Crit</characteristic>
          </characteristics></profile></profiles></selectionEntry>
          <selectionEntry id="w2" name="Sling" type="upgrade"><profiles><profile name="Sling" typeName="Ranged Weapon"><characteristics>
            <characteristic name="Rng">10"</characteristic><characteristic name="Atk">1</characteristic>
          </characteristics></profile></profiles></selectionEntry>
        </selectionEntries></selectionEntry></selectionEntries>
        <selectionEntryGroups><selectionEntryGroup id="g1" name="The Anvil of Apotheosis"><selectionEntries>
          <selectionEntry id="x1" name="Custom" type="upgrade"><profiles><profile name="Not Part Of Unit" typeName="Ability (Passive)"/></profiles></selectionEntry>
        </selectionEntries></selectionEntryGroup></selectionEntryGroups>
      </selectionEntry>
    </sharedSelectionEntries></catalogue>`;
  const faction = `<catalogue name="Skaven"><entryLinks><entryLink name="Test Rats" targetId="u1"><costs><cost name="pts" value="120"/></costs></entryLink></entryLinks></catalogue>`;
  const aor = `<catalogue name="Skaven - Horde"><entryLinks><entryLink name="Test Rats" targetId="u1"><costs><cost name="pts" value="90"/></costs></entryLink></entryLinks></catalogue>`;
  const units = parseBattleScribe([
    { name: "Skaven - Library.cat", text: library },
    { name: "Skaven.cat", text: faction },
    { name: "Skaven - Horde.cat", text: aor },
    { name: "Path to Glory - Test.cat", text: `<catalogue><sharedSelectionEntries><selectionEntry id="p1" name="Skip" type="unit"/></sharedSelectionEntries></catalogue>` },
  ]);

  it("reads stats, keywords and catalogue points", () => {
    expect(units).toHaveLength(1);
    expect(units[0]).toMatchObject({
      sourceId: "u1",
      name: "Test Rats",
      faction: "Skaven",
      points: 120,
      pointsByCatalogue: { Skaven: 120, "Skaven - Horde": 90 },
      stats: { move: "6\"", health: "2", save: "5+", control: "1" },
      keywords: ["INFANTRY", "HERO"],
    });
  });

  it("reads nested weapons, treating a dash as empty", () => {
    expect(units[0].weapons.map((w) => [w.name, w.type])).toEqual([["Claws", "melee"], ["Sling", "ranged"]]);
    expect(units[0].weapons[0]).toMatchObject({ attacks: "2", rend: null, ability: "Crit" });
  });

  it("cleans ability text and leaves out optional upgrade groups", () => {
    expect(units[0].abilities).toHaveLength(1);
    expect(units[0].abilities[0]).toMatchObject({ name: "Skitter", type: "Activated", effect: "Move a Test unit." });
    expect(cleanRulesText("**Bold** ^^Key^^")).toBe("Bold Key");
  });

  it("removes single emphasis markers and keeps option line breaks", () => {
    expect(cleanRulesText("Pick 1:\r\n *First*: A  \n\n\n*Second*: B")).toBe(
      "Pick 1:\nFirst: A\n\nSecond: B",
    );
  });
});

describe("GitHub source", () => {
  const sha = "c".repeat(40);
  const fake = (repoLicense: { spdx_id: string } | null) =>
    (async (url: string | URL | Request) => {
      const text = String(url);
      const json = (body: unknown) => new Response(JSON.stringify(body));
      if (text.includes("/commits")) return json([{ sha, commit: { committer: { date: "2026-11-18T00:00:00Z" } } }]);
      if (text.includes("/git/trees/")) return json({ truncated: false, tree: [{ path: "Skaven - Library.cat", type: "blob", size: 10 }, { path: "README.md", type: "blob", size: 1 }] });
      if (text.includes("raw.githubusercontent")) return new Response(`<catalogue><sharedSelectionEntries><selectionEntry id="u" name="Rat" type="unit"/></sharedSelectionEntries></catalogue>`);
      return json({ license: repoLicense });
    }) as typeof fetch;

  it("reports no licence honestly", async () => {
    const version = await createGitHubSource(fake(null)).latest();
    expect(version).toMatchObject({ commitHash: sha, licence: NO_LICENCE });
  });

  it("reports a licence when the source adds one", async () => {
    expect((await createGitHubSource(fake({ spdx_id: "MIT" })).latest()).licence).toBe("MIT");
  });

  it("loads only catalogue files at the pinned commit", async () => {
    const source = createGitHubSource(fake(null));
    const units = await source.load(await source.latest());
    expect(units.map((unit) => unit.name)).toEqual(["Rat"]);
  });

  it("rejects an invalid commit hash", async () => {
    await expect(
      createGitHubSource(fake(null)).load({ commitHash: "../evil", commitDate: "", url: "", licence: "" }),
    ).rejects.toThrow("Invalid commit");
  });
});

describe("matching", () => {
  const units = [
    indexed("a", "Droggz da Sunchompa", "Gloomspite Gitz"),
    indexed("b", "Nagash", "Nighthaunt"),
    indexed("c", "Nagash", "Soulblight Gravelords"),
    indexed("d", "Ardboyz", "Orruk Warclans", 100, { "Big Waaagh!": 100, "Kruleboyz - Big Waaagh!": 110 }),
    indexed("e", "Warstomper Mega-Gargant", "Sons of Behemat"),
  ];
  const index = buildUnitIndex(units, [], null);

  it("matches exactly and after normalising", () => {
    expect(resolveUnit(index, "Droggz da Sunchompa", "Gloomspite Gitz")?.sourceId).toBe("a");
    expect(resolveUnit(index, "  droggz DA sunchompa", "Gloomspite Gitz")?.sourceId).toBe("a");
    expect(matchKey("Liberators")).toBe(matchKey("Liberator"));
  });

  it("prefers the list's faction when a name is shared", () => {
    expect(resolveUnit(index, "Nagash", "Soulblight Gravelords")?.sourceId).toBe("c");
  });

  it("refuses to guess between factions", () => {
    expect(resolveUnit(index, "Nagash", "Skaven")).toBeNull();
  });

  it("finds units held in another catalogue, and Regiment of Renown units", () => {
    expect(resolveUnit(index, "Ardboyz", "Kruleboyz")?.sourceId).toBe("d");
    expect(resolveUnit(index, "Warstomper Mega-Gargant", "Hedonites of Slaanesh")?.sourceId).toBe("e");
  });

  it("returns null for an unknown unit", () => {
    expect(resolveUnit(index, "Definitely Not A Unit", "Skaven")).toBeNull();
    expect(resolveUnit(buildUnitIndex([], [], null), "Nagash", "Skaven")).toBeNull();
  });

  it("uses a confirmed alias before name matching", () => {
    const aliased = buildUnitIndex(units, [{
      faction: "Skaven", aliasKey: matchKey("Big Lad"), aliasName: "Big Lad", targetSourceId: "e",
      status: "confirmed", closestSourceId: "e", closestName: "Warstomper Mega-Gargant",
    }], null);
    expect(resolveUnit(aliased, "Big Lad", "Skaven")?.sourceId).toBe("e");
  });

  it("ignores an alias waiting for review", () => {
    const aliased = buildUnitIndex(units, [{
      faction: "Skaven", aliasKey: matchKey("Big Lad"), aliasName: "Big Lad", targetSourceId: null,
      status: "unmatched", closestSourceId: "e", closestName: "Warstomper Mega-Gargant",
    }], null);
    expect(resolveUnit(aliased, "Big Lad", "Skaven")).toBeNull();
  });

  it("chooses points by Army of Renown, then faction, then default", () => {
    expect(currentPoints(units[3], "Kruleboyz", "Big Waaagh!")).toBe(110);
    expect(currentPoints(units[3], "Ironjawz", "Big Waaagh!")).toBe(100);
    expect(currentPoints(units[4], "Hedonites of Slaanesh", null)).toBe(100);
  });
});

describe("points note", () => {
  const unit = indexed("a", "Rats", "Skaven", 100);
  const note = (over: Partial<Parameters<typeof pointsNote>[1]>) =>
    pointsNote(unit, { faction: "Skaven", listPoints: 100, ...over });

  it("shows nothing when points agree", () => expect(note({})).toBeNull());

  it("shows the list and current points when they differ", () => {
    expect(note({ listPoints: 120 })).toEqual({ listPoints: 120, currentPoints: 100 });
  });

  it("doubles current points for a Reinforced unit", () => {
    expect(note({ listPoints: 200, isReinforced: true })).toBeNull();
    expect(note({ listPoints: 220, isReinforced: true })).toEqual({ listPoints: 220, currentPoints: 200 });
  });

  it("accounts for enhancement costs already in the list's points", () => {
    expect(note({ listPoints: 120, includedPoints: 20 })).toBeNull();
  });

  it("shows nothing without list or current points", () => {
    expect(note({ listPoints: null })).toBeNull();
    expect(pointsNote(indexed("b", "X", "Skaven", null), { faction: "Skaven", listPoints: 100 })).toBeNull();
  });
});

describe("alias sync", () => {
  const units = [indexed("a", "Droggz da Sunchompa", "Gloomspite Gitz"), indexed("b", "Clanrats", "Skaven")];
  const alias = (over: Partial<AliasRow>): AliasRow => ({
    faction: "Skaven", aliasKey: matchKey("Old Rats"), aliasName: "Old Rats", targetSourceId: "gone",
    status: "confirmed", closestSourceId: null, closestName: null, ...over,
  });

  it("needs no alias for an exact name", () => {
    const sync = syncAliases([{ faction: "Skaven", name: "Clanrats" }], units, []);
    expect(sync).toMatchObject({ upserts: [], unmatchedNames: 0 });
  });

  it("seeds a normalised alias for a spelling difference", () => {
    const sync = syncAliases([{ faction: "Gloomspite Gitz", name: "Droggz Da Sunchompa" }], units, []);
    expect(sync.upserts).toEqual([expect.objectContaining({
      aliasName: "Droggz Da Sunchompa", targetSourceId: "a", status: "normalised",
    })]);
  });

  it("seeds an unmatched name with its closest candidate for review", () => {
    const sync = syncAliases([{ faction: "Skaven", name: "Clanratz Elite" }], units, []);
    expect(sync.unmatchedNames).toBe(1);
    expect(sync.upserts[0]).toMatchObject({ status: "unmatched", targetSourceId: null, closestName: "Clanrats" });
    expect(closestUnit("Clanratz", "Skaven", units)?.sourceId).toBe("b");
  });

  it("keeps a confirmed alias whose target still exists", () => {
    const sync = syncAliases([{ faction: "Skaven", name: "Old Rats" }], units, [alias({ targetSourceId: "b" })]);
    expect(sync).toMatchObject({ upserts: [], stale: [] });
  });

  it("flags a confirmed alias whose target has gone", () => {
    const sync = syncAliases([{ faction: "Skaven", name: "Old Rats" }], units, [alias({})]);
    expect(sync.stale).toEqual([{ faction: "Skaven", alias: "Old Rats" }]);
    expect(sync.upserts[0]).toMatchObject({ status: "stale", targetSourceId: null });
  });

  it("flags a stale alias even if no list uses that name now", () => {
    expect(syncAliases([], units, [alias({})]).stale).toHaveLength(1);
  });
});

describe("refresh diff", () => {
  it("reports added, removed, renamed, points and stats changes", () => {
    const before = [
      record("same", "Same"),
      record("gone", "Gone"),
      record("name", "Old Name"),
      record("cost", "Cost"),
      record("aor", "AoR"),
      record("stat", "Stat"),
    ];
    const after = [
      record("same", "Same"),
      record("new", "New"),
      record("name", "New Name"),
      record("cost", "Cost", { points: 120, pointsByCatalogue: { Skaven: 120 } }),
      record("aor", "AoR", { pointsByCatalogue: { Skaven: 100, "Skaven - Horde": 80 } }),
      record("stat", "Stat", { stats: { ...record("x", "x").stats, health: "9" }, keywords: ["NEW"] }),
    ];
    const diff = diffUnits(before, after);
    expect(diff.added).toEqual(["New (Skaven)"]);
    expect(diff.removed).toEqual(["Gone (Skaven)"]);
    expect(diff.renamed).toEqual([{ from: "Old Name", to: "New Name" }]);
    expect(diff.pointsChanged.map((p) => p.name)).toEqual(["AoR (Skaven)", "Cost (Skaven)"]);
    expect(diff.pointsChanged[1]).toMatchObject({ from: 100, to: 120 });
    expect(diff.statsChanged).toEqual([{ name: "Stat (Skaven)", fields: ["stats", "keywords"] }]);
  });

  it("reports nothing for identical data, whatever the key order", () => {
    const a = record("a", "A");
    const b = { ...a, stats: { banishment: null, control: "1", save: "5+", health: "1", move: "6\"" } };
    expect(stableJson(a.stats)).toBe(stableJson(b.stats));
    expect(diffUnits([a], [b])).toEqual({ added: [], removed: [], renamed: [], pointsChanged: [], statsChanged: [] });
  });
});

describe("refresh against a database", () => {
  const db = drizzle(new PGlite(), { schema });
  const appDb = db as unknown as AppDb;

  const pointsSnapshot = async () =>
    JSON.stringify(await db.select().from(schema.listUnits).orderBy(schema.listUnits.id));

  beforeAll(async () => {
    await migrate(db, { migrationsFolder: join(process.cwd(), "drizzle") });
    await loadImport(db, buildImport(readImportSources()));
  });

  it("shows no cards before the first load", async () => {
    const index = await fetchUnitIndex(appDb);
    expect(index.version).toBeNull();
    expect(resolveUnit(index, "King Brodd", "Sons of Behemat")).toBeNull();
  });

  it("loads a baseline with source details and leaves list points alone", async () => {
    const before = await pointsSnapshot();
    const result = await refreshUnitData(appDb, createFixtureSource("a"));
    expect(result).toMatchObject({ status: "updated", summary: { baseline: true, totalUnits: 6, added: [] } });
    const [row] = await db.select().from(schema.unitStats).where(eq(schema.unitStats.name, "King Brodd"));
    expect(row).toMatchObject({ sourceCommit: "a".repeat(40), licence: NO_LICENCE, sourceUrl: "https://example.test/unit-data" });
    expect(await pointsSnapshot()).toBe(before);
  });

  it("seeds the Droggz alias and queues unmatched list names for review", async () => {
    const aliases = await db.select().from(schema.unitAliases);
    expect(aliases.find((a) => a.aliasName === "Droggz Da Sunchompa")).toMatchObject({ status: "normalised", targetSourceId: "fx-droggz" });
    expect(aliases.some((a) => a.status === "unmatched")).toBe(true);
  });

  it("does nothing when already at the latest commit", async () => {
    const versions = await db.select().from(schema.unitDataVersions);
    expect(await refreshUnitData(appDb, createFixtureSource("a"))).toMatchObject({ status: "up-to-date" });
    expect(await db.select().from(schema.unitDataVersions)).toHaveLength(versions.length);
  });

  it("logs a real change and never touches list points", async () => {
    const before = await pointsSnapshot();
    const result = await refreshUnitData(appDb, createFixtureSource("b"));
    expect(result).toMatchObject({
      status: "updated",
      summary: { baseline: false, pointsChanged: [{ name: "King Brodd (Sons of Behemat)", from: 430, to: 440 }], added: [], removed: [] },
    });
    expect(await pointsSnapshot()).toBe(before);
  });

  it("refuses a suspiciously small load and changes nothing", async () => {
    const source: UnitDataSource = {
      latest: async () => ({ commitHash: "d".repeat(40), commitDate: "2026-11-03T00:00:00Z", url: "x", licence: NO_LICENCE }),
      load: async () => [record("only", "Only One")],
    };
    await expect(refreshUnitData(appDb, source)).rejects.toThrow("Nothing was changed");
    expect(await db.select().from(schema.unitStats)).toHaveLength(6);
  });

  it("confirming an alias makes the name match and is audited", async () => {
    const [alias] = (await db.select().from(schema.unitAliases)).filter((a) => a.status === "unmatched");
    await confirmAlias(appDb, alias.id, "fx-liberators", "admin");
    const index = await fetchUnitIndex(appDb);
    expect(resolveUnit(index, alias.aliasName, alias.faction)?.sourceId).toBe("fx-liberators");
    const audit = await db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "confirm_unit_alias"));
    expect(audit).toHaveLength(1);
  });
});
