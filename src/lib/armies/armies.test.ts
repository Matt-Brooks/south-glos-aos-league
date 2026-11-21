import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, describe, expect, it } from "vitest";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { loadImport } from "../../import/load";
import { readImportSources } from "../../import/read-sources";
import { buildImport } from "../../import/transform";
import { fetchGames, type GameView, type SeatView } from "../games";
import {
  choiceChart,
  diffLists,
  enhancementsOf,
  formationOf,
  heatLevel,
  heroKeys,
  numberSummary,
  pointsBreakdown,
  relatedLists,
  tacticsPairOf,
  unitCooccurrence,
  unitFrequency,
  unitWinRates,
} from "./analysis";
import { fetchArmyLists } from "./data";
import { displayNames, nameKey, parseCopies } from "./names";
import type { ArmyList, ArmyListUnit } from "./types";

const unit = (name: string, over: Partial<ArmyListUnit> = {}): ArmyListUnit => ({
  name,
  points: 100,
  regimentIndex: 1,
  regimentName: "Regiment 1",
  isGeneral: false,
  isReinforced: false,
  kind: "unit",
  enhancements: [],
  ...over,
});

let nextId = 1;
const list = (units: ArmyListUnit[], over: Partial<ArmyList> = {}): ArmyList => ({
  id: nextId++,
  name: "List",
  points: units.reduce((sum, u) => sum + (u.points ?? 0), 0),
  faction: "Sons of Behemat",
  player: "Kurt",
  postedAt: "2026-01-01 10:00",
  battleFormation: null,
  battleFormationPoints: null,
  armyOfRenown: null,
  spellLore: null,
  prayerLore: null,
  manifestationLore: null,
  manifestationLorePoints: null,
  factionTerrain: null,
  factionTerrainPoints: null,
  drops: 2,
  wounds: 50,
  tactics: [],
  units,
  ...over,
});

describe("name normalisation", () => {
  it("ignores spacing, case, apostrophes and plurals", () => {
    expect(nameKey("  Blood   Knights ")).toBe(nameKey("blood knight"));
    expect(nameKey("Extra-Calloused Feet")).toBe(nameKey("Extra-calloused Feet"));
    expect(nameKey("Drakerider’s Warblade")).toBe(nameKey("Drakerider's Warblade"));
    expect(nameKey("Liberators")).toBe(nameKey("Liberator"));
  });

  it("keeps different units apart", () => {
    expect(nameKey("Vampire Lord")).not.toBe(nameKey("Vampire Lord on Nightmare Steed"));
    expect(nameKey("Vengorian Lord")).not.toBe(nameKey("Vengorian Lord (Scourge of Aqshy)"));
    expect(nameKey("Lord of Plagues")).toBe(nameKey("Lord of Plague"));
  });

  it("does not strip the end of words that are not plurals", () => {
    expect(nameKey("Darkness")).toBe("darkness");
    expect(nameKey("Brodd's")).toBe("brodd's");
  });

  it("parses copies", () => {
    expect(parseCopies("2x Grandhammer")).toEqual({ name: "Grandhammer", copies: 2 });
    expect(parseCopies("Grandhammer")).toEqual({ name: "Grandhammer", copies: 1 });
  });

  it("displays the most common spelling", () => {
    const names = displayNames(["Extra-Calloused Feet", "Extra-calloused Feet", "Extra-Calloused Feet"]);
    expect(names.get(nameKey("extra-calloused feet"))).toBe("Extra-Calloused Feet");
  });
});

describe("unit frequency", () => {
  it("counts a unit once per list but keeps the copies", () => {
    const rows = unitFrequency([
      list([unit("Mancrusher Gargant"), unit("Mancrusher Gargant"), unit("King Brodd")]),
      list([unit("Mancrusher Gargants")]),
      list([unit("King Brodd")]),
      list([unit("Warstomper")]),
    ]);
    const mancrusher = rows.find((row) => row.key === nameKey("Mancrusher Gargant"))!;
    expect(mancrusher).toMatchObject({ listsWith: 2, frequency: 0.5, counts: [2, 1, 0, 0] });
    expect(rows[rows.length - 1].listsWith).toBe(1);
  });

  it("counts Regiment of Renown members but not the regiment header", () => {
    const rows = unitFrequency([
      list([
        unit("One-eyed Grunnock", { kind: "renown_regiment", points: 410 }),
        unit("Warstomper Mega-Gargant", { kind: "renown_unit", points: null }),
      ]),
    ]);
    expect(rows.map((row) => row.name)).toEqual(["Warstomper Mega-Gargant"]);
  });

  it.each([
    [0, 0],
    [0.25, 1],
    [0.26, 2],
    [0.5, 2],
    [0.75, 3],
    [0.76, 4],
    [1, 4],
  ])("maps a share of %s to heat level %s", (share, level) => {
    expect(heatLevel(share)).toBe(level);
  });
});

describe("co-occurrence", () => {
  const lists = [
    list([unit("A"), unit("A"), unit("B")]),
    list([unit("A"), unit("B"), unit("C")]),
    list([unit("C")]),
    list([unit("A")]),
  ];

  it("counts lists containing both units, once each", () => {
    const result = unitCooccurrence(lists);
    const a = result.labels.indexOf("A");
    const b = result.labels.indexOf("B");
    expect(result.counts[a][b]).toBe(2);
    expect(result.counts[b][a]).toBe(2);
    expect(result.counts[a][a]).toBe(3);
  });

  it("ranks pairs with their share of lists", () => {
    const { pairs } = unitCooccurrence(lists);
    expect(pairs[0]).toEqual({ a: "A", b: "B", count: 2, share: 0.5 });
    expect(pairs).toHaveLength(3);
  });
});

describe("choice charts", () => {
  it("counts each value once per list and groups spellings", () => {
    const chart = choiceChart(
      [
        list([unit("X", { enhancements: [{ name: "2x Grandhammer", points: null, includedInUnitPoints: false }, { name: "Grandhammer", points: null, includedInUnitPoints: false }] })]),
        list([unit("X", { enhancements: [{ name: "grandhammer", points: null, includedInUnitPoints: false }] })]),
        list([unit("X")]),
      ],
      enhancementsOf,
    );
    expect(chart).toMatchObject({ n: 2, missing: 1 });
    expect(chart.rows).toEqual([{ name: "Grandhammer", count: 2, share: 1 }]);
  });

  it("labels Armies of Renown alongside formations", () => {
    const chart = choiceChart(
      [list([], { armyOfRenown: "Big Waaagh!" }), list([], { battleFormation: "Taker Tribe" })],
      formationOf,
    );
    expect(chart.rows.map((row) => row.name)).toEqual(["Army of Renown: Big Waaagh!", "Taker Tribe"]);
  });

  it("treats tactic pairs the same in either order", () => {
    const chart = choiceChart(
      [list([], { tactics: ["B", "A"] }), list([], { tactics: ["A", "B"] }), list([], { tactics: [] })],
      tacticsPairOf,
    );
    expect(chart.rows).toEqual([{ name: "A + B", count: 2, share: 1 }]);
    expect(chart.missing).toBe(1);
  });

  it("summarises numbers and ignores missing values", () => {
    expect(
      numberSummary([list([], { wounds: 40 }), list([], { wounds: 60 }), list([], { wounds: null })], (l) => l.wounds),
    ).toEqual({ n: 2, missing: 1, average: 50, min: 40, max: 60 });
  });
});

describe("points breakdown", () => {
  it("splits regiments and heroes, and adds costs only once", () => {
    const army = list(
      [
        unit("Boss", { regimentIndex: 0, regimentName: "General's Regiment", isGeneral: true, points: 200, enhancements: [{ name: "E", points: 20, includedInUnitPoints: false }, { name: "F", points: 10, includedInUnitPoints: true }] }),
        unit("Grunts", { regimentIndex: 0, regimentName: "General's Regiment", points: 100 }),
        unit("Captain", { points: 150 }),
        unit("Archers", { points: 120 }),
        unit("Renown", { kind: "renown_regiment", points: 300, regimentIndex: 2 }),
        unit("Member", { kind: "renown_unit", points: null, regimentIndex: 2 }),
      ],
      { points: 960, factionTerrainPoints: 20, battleFormationPoints: 10, manifestationLorePoints: 40 },
    );
    const result = pointsBreakdown(army, heroKeys([army]));
    expect(result).toEqual({
      total: 960,
      generalsRegiment: 320,
      otherRegiments: 270,
      heroes: 370,
      units: 220,
      other: 370,
    });
  });

  it("treats regiment leaders and named heroes as heroes", () => {
    const keys = heroKeys([list([unit("Leader"), unit("Wight King"), unit("Skeletons")])]);
    expect(keys.has(nameKey("Leader"))).toBe(true);
    expect(keys.has(nameKey("Wight King"))).toBe(true);
    expect(keys.has(nameKey("Skeletons"))).toBe(false);
  });
});

const seat = (over: Partial<SeatView>): SeatView => ({
  playerId: 1,
  player: "Kurt",
  faction: "Sons of Behemat",
  score: 50,
  isWinner: false,
  isFirst: false,
  listId: null,
  listName: null,
  listPoints: null,
  battleFormation: null,
  listMatchConfidence: "High",
  listMatchNotes: null,
  rulesSource: null,
  rulesSourceBasis: null,
  release: null,
  ...over,
});

const game = (id: number, seats: SeatView[]): GameView => ({
  id,
  gameNumber: id,
  playedOn: "2026-01-01",
  recordedOn: null,
  mode: "standard",
  pointsLevel: 2000,
  handbookYear: "2025-26",
  battleplan: null,
  battleplanMatchConfidence: "None",
  battleplanMatchNotes: null,
  firstPlayer: null,
  firstPlayerSource: null,
  notes: null,
  roundScoresSource: null,
  roundScoresNotes: null,
  hasRounds: false,
  hasRoundSplit: false,
  seats,
});

describe("unit win rates", () => {
  const withBoth = list([unit("A"), unit("A"), unit("B")]);
  const onlyB = list([unit("B")]);
  const opponent = (over: Partial<SeatView>) =>
    seat({ playerId: 2, player: "Matt", faction: "Seraphon", ...over });

  it("counts a game once even with two copies of a unit", () => {
    const { rows, gamesUsed } = unitWinRates([withBoth, onlyB], [
      game(1, [seat({ listId: withBoth.id, isWinner: true, score: 60 }), opponent({ score: 40 })]),
      game(2, [seat({ listId: onlyB.id, score: 40 }), opponent({ isWinner: true, score: 60 })]),
    ]);
    expect(gamesUsed).toBe(2);
    expect(rows.find((r) => r.name === "A")!.tally).toMatchObject({ n: 1, wins: 1 });
    expect(rows.find((r) => r.name === "B")!.tally).toMatchObject({ n: 2, wins: 1, losses: 1 });
  });

  it("leaves out matches below High and says how many", () => {
    const result = unitWinRates([withBoth], [
      game(1, [seat({ listId: withBoth.id, isWinner: true, listMatchConfidence: "Medium" }), opponent({})]),
    ]);
    expect(result).toMatchObject({ gamesUsed: 0, gamesExcluded: 1, rows: [] });
  });
});

describe("version history", () => {
  it("relates lists by name or by player within a faction, oldest first", () => {
    const first = list([], { name: "Big Lads", player: "Kurt", postedAt: "2026-01-01 10:00" });
    const samePlayer = list([], { name: "Other", player: "Kurt", postedAt: "2026-02-01 10:00" });
    const sameName = list([], { name: "big lads", player: "Thom", postedAt: "2026-03-01 10:00" });
    const otherFaction = list([], { name: "Big Lads", player: "Kurt", faction: "Skaven" });
    const unrelated = list([], { name: "Nope", player: "Matt" });
    expect(
      relatedLists(first, [sameName, unrelated, otherFaction, samePlayer, first]).map((l) => l.id),
    ).toEqual([first.id, samePlayer.id, sameName.id]);
  });

  it("finds units added, removed and changed", () => {
    const from = list([
      unit("Keep"),
      unit("Gone"),
      unit("More"),
      unit("Cost", { points: 100 }),
      unit("Kit", { enhancements: [{ name: "Old", points: null, includedInUnitPoints: false }] }),
      unit("Boss"),
    ], { battleFormation: "Taker Tribe" });
    const to = list([
      unit("Keep"),
      unit("New"),
      unit("More"),
      unit("More"),
      unit("Cost", { points: 120 }),
      unit("Kit", { enhancements: [{ name: "Fresh", points: null, includedInUnitPoints: false }] }),
      unit("Boss", { isGeneral: true }),
    ], { battleFormation: "Boss Tribe", points: from.points });
    const diff = diffLists(from, to);
    expect(diff.added).toEqual([{ name: "New", count: 1 }]);
    expect(diff.removed).toEqual([{ name: "Gone", count: 1 }]);
    expect(diff.changed).toEqual([
      { name: "Boss", changes: ["Now the general"] },
      { name: "Cost", changes: ["Points 100 to 120"] },
      { name: "Kit", changes: ["Added Fresh", "Removed Old"] },
      { name: "More", changes: ["Copies 1 to 2"] },
    ]);
    expect(diff.settings).toEqual([{ label: "Formation", from: "Taker Tribe", to: "Boss Tribe" }]);
    expect(diff.isSame).toBe(false);
  });

  it("reports identical lists as the same", () => {
    const units = [unit("A"), unit("B")];
    expect(diffLists(list(units), list(units)).isSame).toBe(true);
  });
});

describe("armies on the real data", () => {
  const db = drizzle(new PGlite(), { schema });
  let lists: ArmyList[];
  let games: GameView[];

  beforeAll(async () => {
    await migrate(db, { migrationsFolder: join(process.cwd(), "drizzle") });
    await loadImport(db, buildImport(readImportSources()));
    lists = await fetchArmyLists(db as unknown as AppDb);
    games = await fetchGames(db as unknown as AppDb);
  });

  const faction = (name: string) => lists.filter((l) => l.faction === name);

  it("loads all 37 lists with a player", () => {
    expect(lists).toHaveLength(37);
    expect(lists.every((l) => l.player !== null && l.units.length > 0)).toBe(true);
  });

  it("has no two spellings of one unit within a faction", () => {
    for (const name of new Set(lists.map((l) => l.faction))) {
      const rows = unitFrequency(faction(name));
      expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
    }
  });

  it("finds Mancrusher Gargants as a repeated Sons of Behemat unit", () => {
    const sons = faction("Sons of Behemat");
    const row = unitFrequency(sons).find((r) => r.name === "Mancrusher Gargant")!;
    expect(row.counts.reduce((a, b) => a + b, 0)).toBe(21);
    expect(row.listsWith).toBeLessThanOrEqual(sons.length);
    expect(Math.max(...row.counts)).toBeGreaterThan(1);
  });

  it("groups enhancement spelling and 2x variants", () => {
    const sons = choiceChart(faction("Sons of Behemat"), enhancementsOf);
    expect(sons.rows.filter((r) => nameKey(r.name) === nameKey("Extra-calloused Feet"))).toHaveLength(1);
    const stormcast = choiceChart(faction("Stormcast Eternals"), enhancementsOf);
    expect(stormcast.rows.some((r) => r.name.startsWith("2x"))).toBe(false);
  });

  it("makes every points breakdown add up to the list total", () => {
    const heroes = heroKeys(lists);
    for (const army of lists) {
      const p = pointsBreakdown(army, heroes);
      expect(p.generalsRegiment + p.otherRegiments + p.other, army.name).toBe(army.points);
      expect(p.heroes + p.units + p.other, army.name).toBe(army.points);
    }
  });

  it("treats every general as a hero and keeps Mancrushers as units", () => {
    const heroes = heroKeys(lists);
    for (const army of lists) {
      for (const u of army.units.filter((x) => x.isGeneral)) {
        expect(heroes.has(nameKey(u.name)), u.name).toBe(true);
      }
    }
    expect(heroes.has(nameKey("Mancrusher Gargant"))).toBe(false);
    expect(heroes.has(nameKey("Liberators"))).toBe(false);
  });

  it("uses only High-confidence list matches for win rates", () => {
    const totals = [...new Set(lists.map((l) => l.faction))].map((name) =>
      unitWinRates(faction(name), games),
    );
    expect(totals.reduce((n, r) => n + r.gamesUsed, 0)).toBe(33);
    expect(totals.reduce((n, r) => n + r.gamesExcluded, 0)).toBe(6);
  });

  it("builds a version history with a real diff", () => {
    const enlightener = lists.filter((l) => l.name.startsWith("Enlightener"));
    expect(enlightener).toHaveLength(2);
    const history = relatedLists(enlightener[0], lists);
    expect(history.map((l) => l.id)).toContain(enlightener[1].id);
    expect(diffLists(enlightener[0], enlightener[1]).isSame).toBe(false);
  });
});
