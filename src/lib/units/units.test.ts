import { and, eq, isNotNull } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { seededDb } from "../../test/db";
import type { ArmyList, ArmyListUnit } from "../armies/types";
import type { GameView, SeatView } from "../games";
import {
  heroDataComplete,
  heroShare,
  heroShareCard,
  leanestWinningList,
  mostTakenUnit,
  reinforcedShare,
  signatureUnit,
  summaryCards,
  type SummaryInput,
} from "../insight-cards/summary";
import { refreshUnitData } from "../unit-data/refresh";
import { NO_LICENCE, type UnitDataSource } from "../unit-data/types";
import {
  confirmUnitAlias,
  mergeUnits,
  moveUnitAlias,
  renameUnit,
  setUnitHeroes,
  splitUnitAlias,
} from "./admin";
import { groupVariants, unitCatalogue } from "./catalogue";
import { compareGames, computeFirstSeen, listDebuts, type DebutGame } from "./first-seen";
import {
  ambiguityReason,
  baseNameOf,
  isLikelyTypo,
  orderNames,
  planNames,
  unitKey,
} from "./normalise";
import { buildNormalisationReport, countUnitMatches, formatUnitMatches } from "./report";
import { syncUnits } from "./sync";
import { firstSeenText } from "./types";

describe("unit names", () => {
  it("matches names that differ only by case, spacing or apostrophes", () => {
    expect(unitKey("  Mancrusher   GARGANT ")).toBe(unitKey("Mancrusher Gargant"));
    expect(unitKey("Sigvald’s Guard")).toBe(unitKey("Sigvald's Guard"));
    expect(unitKey("Mancrusher Gargants")).not.toBe(unitKey("Mancrusher Gargant"));
  });

  it("takes the base name from before ' with ' only", () => {
    expect(baseNameOf("Infernal Cohort with Hashutite Spears")).toBe("Infernal Cohort");
    expect(baseNameOf("Killaboss with Stab-grot (Scourge of Aqshy)")).toBe("Killaboss");
    expect(baseNameOf("Kraken-eater Mega-Gargant (Scourge of Ghyran)")).toBeNull();
    expect(baseNameOf("Liberators")).toBeNull();
  });

  it("treats loadouts as different units and flags only likely typos", () => {
    expect(isLikelyTypo("Infernal Cohort with Hashutite Spears", "Infernal Cohort with Hashutite Blades")).toBe(false);
    expect(isLikelyTypo("Infernal Cohort with Hashutite Spears", "Infernal Cohort with Hashutite Spear")).toBe(true);
    expect(isLikelyTypo("Mancrusher Gargant", "Mancrusher Gargnat")).toBe(true);
    expect(isLikelyTypo("Mancrusher Gargant", "Mancrusher Gargants")).toBe(true);
    expect(isLikelyTypo("Barrow Guard", "Barrow Knights")).toBe(false);
    // Short names are too easy to confuse, so they are never treated as typos.
    expect(isLikelyTypo("Lord", "Lore")).toBe(false);
  });

  it("explains close names kept as separate units", () => {
    expect(ambiguityReason("Vengorian Lord", "Vengorian Lord (Scourge of Aqshy)")).toMatch(/brackets/);
    expect(ambiguityReason("Dominator Engine with Bane Maces", "Dominator Engine with Immolation Cannons")).toMatch(
      /Two loadouts of Dominator Engine/,
    );
    expect(ambiguityReason("Wight King", "Wight King on Skeletal Steed")).toMatch(/starts with/);
    expect(ambiguityReason("Liberators", "Prosecutors")).toBeNull();
  });

  it("makes the most common spelling canonical and never silently creates a unit for a typo", () => {
    const names = orderNames(["Vargheists", "vargheists", "Vargheists", "Vargheist", "Fell Bats"]);
    expect(names).toEqual(["Vargheists", "Fell Bats", "Vargheist", "vargheists"]);
    const plan = planNames(names, [], []);
    expect(plan.map((d) => d.kind)).toEqual(["new", "new", "review", "known"]);
    const [varg, , typo, cased] = plan;
    expect(typo).toMatchObject({ name: "Vargheist", unitId: varg.unitId, closest: "Vargheists" });
    expect(cased).toMatchObject({ unitId: varg.unitId });
  });

  it("resolves names through existing aliases first", () => {
    const plan = planNames(["mancrusher gargant", "Mancrusher Gargnat", "Gatebreaker Mega-Gargant"], [{ id: 7, name: "Mancrusher Gargant" }], [
      { aliasKey: "mancrusher gargant", unitId: 7 },
    ]);
    expect(plan).toEqual([
      { kind: "known", name: "mancrusher gargant", unitId: 7 },
      { kind: "review", name: "Mancrusher Gargnat", unitId: 7, closest: "Mancrusher Gargant" },
      { kind: "new", name: "Gatebreaker Mega-Gargant", unitId: -1 },
    ]);
  });
});

describe("first appearances", () => {
  const game = (gameId: number, playedOn: string, gameNumber: number | null): DebutGame => ({ gameId, playedOn, gameNumber });
  const entry = (listUnitId: number, listId: number, unitId: number, position = listUnitId, baseName: string | null = null) => ({
    listUnitId,
    listId,
    unitId,
    position,
    baseName,
  });

  it("goes by game date, not entry order", () => {
    const debuts = new Map([
      [1, game(10, "2026-03-01", 5)],
      [2, game(11, "2026-01-01", 9)],
    ]);
    const result = computeFirstSeen([entry(1, 1, 100), entry(2, 2, 100)], debuts);
    expect([...result.keys()]).toEqual([2]);
    expect(result.get(2)).toEqual({ gameId: 11, newVariant: false });
  });

  it("breaks a same-day tie by the lower game number", () => {
    const debuts = new Map([
      [1, game(20, "2026-03-23", 14)],
      [2, game(21, "2026-03-23", 13)],
    ]);
    expect([...computeFirstSeen([entry(1, 1, 100), entry(2, 2, 100)], debuts).keys()]).toEqual([2]);
    expect(compareGames(game(1, "2026-03-23", 13), game(2, "2026-03-23", 14))).toBeLessThan(0);
  });

  it("marks both players when a unit first appears on both sides of one game, and a doubled unit once", () => {
    const shared = game(30, "2026-04-01", 15);
    const debuts = new Map([
      [1, shared],
      [2, shared],
    ]);
    const result = computeFirstSeen([entry(1, 1, 100, 0), entry(2, 1, 100, 1), entry(3, 2, 100, 0)], debuts);
    expect([...result.keys()].sort()).toEqual([1, 3]);
  });

  it("counts each loadout separately and calls a later one a new variant", () => {
    const debuts = new Map([
      [1, game(40, "2026-01-01", 1)],
      [2, game(41, "2026-02-01", 2)],
    ]);
    const result = computeFirstSeen(
      [entry(1, 1, 100, 0, "Infernal Cohort"), entry(2, 2, 101, 0, "Infernal Cohort"), entry(3, 2, 100, 1, "Infernal Cohort")],
      debuts,
    );
    expect(result.get(1)).toEqual({ gameId: 40, newVariant: false });
    expect(result.get(2)).toEqual({ gameId: 41, newVariant: true });
    expect(result.has(3)).toBe(false);
  });

  it("uses each list's earliest confirmed game and ignores lists with none", () => {
    const debuts = listDebuts([
      { listId: 1, game: game(2, "2026-05-01", 2) },
      { listId: 1, game: game(1, "2026-04-01", 1) },
    ]);
    expect(debuts.get(1)?.gameId).toBe(1);
    expect(computeFirstSeen([entry(1, 9, 100)], debuts).size).toBe(0);
  });

  it("describes the first appearance in the tooltip", () => {
    const info = { gameId: 1, gameLabel: "Game 4", playedOn: "2026-01-01", player: "Kurt", newVariantOf: null };
    expect(firstSeenText(info)).toBe("First time on the table: Kurt, Game 4.");
    expect(firstSeenText({ ...info, newVariantOf: "Infernal Cohort" })).toBe(
      "First time on the table: Kurt, Game 4. New variant of Infernal Cohort.",
    );
  });
});

/* Cards */

let nextId = 1;
const listUnit = (name: string, over: Partial<ArmyListUnit> = {}): ArmyListUnit => ({
  listUnitId: nextId++,
  name,
  unitId: name.length,
  unitName: name,
  baseName: null,
  isHero: false,
  firstSeen: false,
  points: 100,
  regimentIndex: 0,
  regimentName: "General's Regiment",
  isGeneral: false,
  isReinforced: false,
  kind: "unit",
  enhancements: [],
  ...over,
});
const armyList = (id: number, points: number, units: ArmyListUnit[], over: Partial<ArmyList> = {}): ArmyList => ({
  id, name: `List ${id}`, points, faction: "Sons of Behemat", player: "Kurt", pointsLevels: [2000], postedAt: null,
  battleFormation: null, battleFormationPoints: null, armyOfRenown: null, spellLore: null, prayerLore: null,
  manifestationLore: null, manifestationLorePoints: null, factionTerrain: null, factionTerrainPoints: null,
  drops: 2, wounds: null, tactics: [], units, ...over,
});
const seat = (player: string, listId: number | null, over: Partial<SeatView> = {}): SeatView => ({
  playerId: player.length, player, faction: "Sons of Behemat", score: 50, isWinner: false, isFirst: false,
  listId, listName: null, listPoints: null, battleFormation: null, listMatchConfidence: listId === null ? null : "High",
  listMatchNotes: null, rulesSource: null, rulesSourceBasis: null, release: null, ...over,
});
const game = (id: number, pointsLevel: number, a: SeatView, b: SeatView, playedOn = `2026-0${id}-01`): GameView => ({
  id, gameNumber: id, playedOn, recordedOn: null, mode: "standard", pointsLevel, handbookYear: "2025-26",
  battleplan: null, battleplanMatchConfidence: null, battleplanMatchNotes: null, firstPlayer: null,
  firstPlayerSource: null, notes: null, roundScoresSource: null, roundScoresNotes: null, hasRounds: false,
  hasRoundSplit: false, seats: [a, b],
});

describe("unit and list cards", () => {
  const lists = [
    armyList(1, 1990, [listUnit("King Brodd", { isHero: true, isGeneral: true }), listUnit("Mancrusher Gargant", { isReinforced: true }), listUnit("Mancrusher Gargant")]),
    armyList(2, 1850, [listUnit("Gatebreaker Mega-Gargant", { points: 480 }), listUnit("Mancrusher Gargant")], { player: "Matt" }),
    armyList(3, 995, [listUnit("Liberators", { isReinforced: true }), listUnit("Knight-Arcanum", { isHero: true })], { player: "Thom", pointsLevels: [1000] }),
    armyList(4, 1700, [listUnit("Vindictors")], { player: "Jonty" }),
  ];
  const games = [
    game(1, 2000, seat("Kurt", 1, { isWinner: true }), seat("Matt", 2)),
    game(2, 1000, seat("Thom", 3, { isWinner: true }), seat("Jonty", null)),
    // A Low-confidence match is never counted.
    game(3, 2000, seat("Jonty", 4, { isWinner: true, listMatchConfidence: "Low" }), seat("Matt", null)),
  ];
  const input: SummaryInput = { games, lists, cardsByList: new Map() };

  it("works out the reinforced share from every unit entry", () => {
    expect(reinforcedShare("aos", "all", input)).toEqual({ part: 2, whole: 7, share: 2 / 7 });
    expect(reinforcedShare("aos", "2000", input)).toEqual({ part: 1, whole: 5, share: 1 / 5 });
  });

  it("works out the hero share from units with a known type only", () => {
    expect(heroShare("aos", "all", input)).toEqual({ part: 2, whole: 7, share: 2 / 7 });
    const unknown = { ...input, lists: lists.map((list) => ({ ...list, units: list.units.map((u) => (u.unitName === "Liberators" ? { ...u, isHero: null } : u)) })) };
    expect(heroShare("aos", "all", unknown)).toEqual({ part: 2, whole: 6, share: 2 / 6 });
    expect(heroShareCard("aos", "all", unknown)?.needsHeroData).toBe(true);
    expect(heroDataComplete(unknown.lists)).toBe(false);
    expect(heroDataComplete(lists)).toBe(true);
  });

  it("finds the leanest winning list and states its points level", () => {
    const all = leanestWinningList("aos", "all", input)!;
    expect(all.headline).toBe("995 points");
    expect(all.subtitle).toBe("Thom won Game 2, a 1000-point game");
    expect(all.href).toBe("/aos/lists/3");
    // Losing lists and Low-confidence matches never count.
    expect(leanestWinningList("aos", "2000", input)!.headline).toBe("1990 points");
  });

  it("applies the points scope to a card and its link", () => {
    expect(mostTakenUnit("aos", "all", input)).toMatchObject({
      headline: "Mancrusher Gargant",
      subtitle: "In 2 of 3 lists",
      href: "/aos/games?q=Mancrusher+Gargant",
    });
    const full = mostTakenUnit("aos", "2000", input)!;
    expect(full.subtitle).toBe("In 2 of 2 lists");
    expect(full.href).toBe("/aos/games?q=Mancrusher+Gargant&points=2000");
    const onlyThom = { ...input, games: [games[1]] };
    expect(mostTakenUnit("aos", "2000", onlyThom)).toBeNull();
    expect(mostTakenUnit("aos", "all", onlyThom)!.headline).toBe("Knight-Arcanum");
  });

  it("finds a player's signature unit and leaves out empty cards", () => {
    expect(signatureUnit("aos", "all", input, "Kurt")?.headline).toBe("King Brodd");
    expect(signatureUnit("aos", "all", input, "Ben")).toBeNull();
    const empty = summaryCards("aos", "all", { games: [], lists: [], cardsByList: new Map() }, new Date("2026-11-23"));
    expect(empty).toEqual({ units: [], lists: [], games: [] });
    const cards = summaryCards("aos", "all", input, new Date("2026-11-23"));
    expect(cards.lists.map((c) => c.id)).not.toContain("common-terrain");
    expect(cards.games.map((c) => c.id)).not.toContain("this-month");
    expect(cards.units.map((c) => c.id)).toContain("most-reinforced-unit");
  });

  it("lists every unit with how often it was played and reinforced", () => {
    const rows = unitCatalogue("aos", "all", input, new Map());
    const mancrusher = rows.find((row) => row.name === "Mancrusher Gargant")!;
    expect(mancrusher).toMatchObject({ timesPlayed: 2, timesReinforced: 1 });
    expect(mancrusher.players).toEqual([{ player: "Kurt", n: 1 }, { player: "Matt", n: 1 }]);
    expect(rows.find((row) => row.name === "Vindictors")).toBeUndefined();
    const grouped = groupVariants([
      { ...mancrusher, name: "Infernal Cohort with Hashutite Spears", baseName: "Infernal Cohort" },
      { ...mancrusher, name: "Infernal Cohort with Hashutite Blades", baseName: "Infernal Cohort" },
    ]);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].variants).toHaveLength(2);
  });
});

describe("units in the database", () => {
  const db = seededDb() as unknown as AppDb;
  const unitId = async (name: string) =>
    (await db.select({ id: schema.units.id }).from(schema.units).where(eq(schema.units.name, name)))[0]?.id;

  let list: number;
  beforeAll(async () => {
    [{ id: list }] = await db.select({ id: schema.lists.id }).from(schema.lists).limit(1);
  });

  it("gives every imported entry a unit, one per loadout, and is safe to re-run", async () => {
    const entries = await db.select().from(schema.listUnits);
    const units = await db.select().from(schema.units);
    expect(units).toHaveLength(117);
    expect(entries.filter((e) => e.kind !== "renown_regiment").every((e) => e.unitId !== null)).toBe(true);
    expect(await unitId("Infernal Cohort with Hashutite Spears")).not.toBe(await unitId("Infernal Cohort with Hashutite Blades"));
    const cohort = units.find((u) => u.name === "Infernal Cohort with Hashutite Spears")!;
    expect(cohort.baseName).toBe("Infernal Cohort");
    const again = await db.transaction((tx) => syncUnits(tx));
    expect(again).toMatchObject({ newUnits: [], flagged: [] });
    expect(await db.select().from(schema.units)).toHaveLength(117);
  });

  it("counts list entries with no unit and says how to match them", async () => {
    const matched = await countUnitMatches(db);
    expect(matched.entries).toBeGreaterThan(0);
    expect(matched.unmatched).toBe(0);
    expect(formatUnitMatches(matched)).not.toMatch(/units:sync/);
    expect((await buildNormalisationReport(db)).unmatched).toBe(0);

    await db.insert(schema.listUnits).values({
      listId: list,
      position: 950,
      regimentIndex: 1,
      regimentName: "Regiment 1",
      name: "Not synced yet",
    });
    const after = await countUnitMatches(db);
    expect(after).toEqual({ entries: matched.entries + 1, unmatched: 1 });
    expect(formatUnitMatches(after)).toMatch(/Run pnpm units:sync to match the other 1\./);
    await db.delete(schema.listUnits).where(eq(schema.listUnits.name, "Not synced yet"));
  });

  it("marks one first appearance per unit, at its earliest confirmed game", async () => {
    const rows = await db
      .select({ unitId: schema.listUnits.unitId, gameId: schema.listUnits.firstSeenGameId, playedOn: schema.games.playedOn })
      .from(schema.listUnits)
      .innerJoin(schema.games, eq(schema.listUnits.firstSeenGameId, schema.games.id))
      .where(eq(schema.listUnits.firstSeen, true));
    const perUnit = new Map<number, Set<number>>();
    for (const row of rows) perUnit.set(row.unitId!, (perUnit.get(row.unitId!) ?? new Set()).add(row.gameId!));
    // Two players can debut a unit in the same game, but never in two games.
    expect([...perUnit.values()].every((games) => games.size === 1)).toBe(true);

    // Every unit in a confirmed game has a first appearance, on the earliest date it was played.
    const played = await db
      .select({ unitId: schema.listUnits.unitId, playedOn: schema.games.playedOn })
      .from(schema.listUnits)
      .innerJoin(schema.gamePlayers, eq(schema.gamePlayers.listId, schema.listUnits.listId))
      .innerJoin(schema.games, eq(schema.gamePlayers.gameId, schema.games.id))
      .where(and(eq(schema.games.status, "confirmed"), isNotNull(schema.listUnits.unitId)));
    const earliest = new Map<number, string>();
    for (const row of played) {
      const current = earliest.get(row.unitId!);
      if (!current || row.playedOn < current) earliest.set(row.unitId!, row.playedOn);
    }
    expect(perUnit.size).toBe(earliest.size);
    for (const row of rows) expect(row.playedOn).toBe(earliest.get(row.unitId!));
  });

  it("merges a spelling that differs only by case and spacing, and flags a typo for review", async () => {
    const mancrusher = await unitId("Mancrusher Gargant");
    await db.insert(schema.listUnits).values([
      { listId: list, position: 900, regimentIndex: 1, regimentName: "Regiment 1", name: "mancrusher   GARGANT" },
      { listId: list, position: 901, regimentIndex: 1, regimentName: "Regiment 1", name: "Mancrusher Gargnat" },
    ]);
    const summary = await db.transaction((tx) => syncUnits(tx));
    expect(summary.newUnits).toEqual([]);
    expect(summary.flagged).toEqual([{ name: "Mancrusher Gargnat", closest: "Mancrusher Gargant" }]);
    const added = await db
      .select({ name: schema.listUnits.name, unitId: schema.listUnits.unitId })
      .from(schema.listUnits)
      .where(and(eq(schema.listUnits.listId, list), isNotNull(schema.listUnits.unitId)));
    // The original text stays on the entry.
    expect(added.find((row) => row.name === "mancrusher   GARGANT")?.unitId).toBe(mancrusher);
    expect(added.find((row) => row.name === "Mancrusher Gargnat")?.unitId).toBe(mancrusher);

    const report = await buildNormalisationReport(db);
    expect(report.merged.find((row) => row.unit === "Mancrusher Gargant")?.spellings).toContain("mancrusher GARGANT");
    expect(report.review).toEqual([
      expect.objectContaining({ name: "Mancrusher Gargnat", unit: "Mancrusher Gargant" }),
    ]);
    expect(report.ambiguous.length).toBeGreaterThan(0);
  });

  it("lets an admin confirm, separate, move, rename and merge names, with an audit entry for each", async () => {
    const [typo] = await db.select().from(schema.unitNameAliases).where(eq(schema.unitNameAliases.status, "review"));
    await confirmUnitAlias(db, typo.id, "test");
    expect((await buildNormalisationReport(db)).review).toEqual([]);

    await splitUnitAlias(db, typo.id, "test");
    const separate = await unitId("Mancrusher Gargnat");
    expect(separate).toBeDefined();
    const [entry] = await db.select().from(schema.listUnits).where(eq(schema.listUnits.name, "Mancrusher Gargnat"));
    expect(entry.unitId).toBe(separate);

    const mancrusher = (await unitId("Mancrusher Gargant"))!;
    await moveUnitAlias(db, typo.id, mancrusher, "test");
    expect(await unitId("Mancrusher Gargnat")).toBeUndefined();

    await renameUnit(db, mancrusher, "Mancrusher Gargant (renamed)", "test");
    await expect(renameUnit(db, mancrusher, "King Brodd", "test")).rejects.toThrow(/already another unit/);
    const brodd = (await unitId("King Brodd"))!;
    await mergeUnits(db, brodd, mancrusher, "test");
    expect(await unitId("King Brodd")).toBeUndefined();
    const merged = await db.select().from(schema.listUnits).where(eq(schema.listUnits.name, "King Brodd"));
    expect(merged.every((row) => row.unitId === mancrusher)).toBe(true);

    const log = await db.select({ action: schema.auditLog.action }).from(schema.auditLog);
    for (const action of ["confirm_unit_name", "split_unit_name", "move_unit_name", "rename_unit", "merge_units"]) {
      expect(log.map((row) => row.action)).toContain(action);
    }
  });

  it("takes hero flags from unit data, keeps manual flags and never guesses", async () => {
    const liberators = (await unitId("Liberators"))!;
    const vindictors = (await unitId("Vindictors"))!;
    expect((await db.select().from(schema.units).where(eq(schema.units.id, liberators)))[0].isHero).toBeNull();

    const source: UnitDataSource = {
      latest: async () => ({ commitHash: "c".repeat(40), commitDate: "2026-11-03T00:00:00Z", url: "https://example.test", licence: NO_LICENCE }),
      load: async () =>
        ["Liberators", "Knight-Arcanum"].map((name) => ({
          sourceId: name,
          name,
          faction: "Stormcast Eternals",
          points: 100,
          pointsByCatalogue: { "Stormcast Eternals": 100 },
          stats: { move: null, health: null, save: null, control: null, banishment: null },
          weapons: [],
          abilities: [],
          keywords: name === "Knight-Arcanum" ? ["HERO", "INFANTRY"] : ["INFANTRY"],
        })),
    };
    await refreshUnitData(db, source);
    const flags = async () =>
      new Map(
        (await db.select().from(schema.units)).map((unit) => [unit.name, [unit.isHero, unit.heroSource] as const]),
      );
    let now = await flags();
    expect(now.get("Liberators")).toEqual([false, "unit_data"]);
    expect(now.get("Knight-Arcanum")).toEqual([true, "unit_data"]);
    expect(now.get("Vindictors")).toEqual([null, null]);

    expect(await setUnitHeroes(db, new Map([[vindictors, false], [liberators, false]]), "test")).toBe(1);
    await setUnitHeroes(db, new Map([[liberators, true]]), "test");
    await db.transaction((tx) => syncUnits(tx));
    now = await flags();
    expect(now.get("Vindictors")).toEqual([false, "manual"]);
    // A manual flag wins over unit data, even after another sync.
    expect(now.get("Liberators")).toEqual([true, "manual"]);
  });
});
