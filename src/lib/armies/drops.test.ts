import { describe, expect, it } from "vitest";
import type { GameView, SeatView } from "../games";
import { fewerDrops, fewerDropsCard, listAverages, victoryTypes } from "../insight-cards/summary";
import { dropRecord, dropsOf } from "./analysis";
import type { ArmyList, ArmyListUnit } from "./types";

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
const armyList = (id: number, units: ArmyListUnit[], over: Partial<ArmyList> = {}): ArmyList => ({
  id, name: `List ${id}`, points: 2000, faction: "Sons of Behemat", player: "Kurt", pointsLevels: [2000], postedAt: null,
  battleFormation: null, battleFormationPoints: null, armyOfRenown: null, spellLore: null, prayerLore: null,
  manifestationLore: null, manifestationLorePoints: null, factionTerrain: null, factionTerrainPoints: null,
  drops: null, wounds: null, tactics: [], units, ...over,
});
const seat = (player: string, listId: number | null, over: Partial<SeatView> = {}): SeatView => ({
  playerId: player.length, player, faction: "Sons of Behemat", score: 50, isWinner: false, isFirst: false,
  listId, listName: null, listPoints: null, battleFormation: null, listMatchConfidence: listId === null ? null : "High",
  listMatchNotes: null, rulesSource: null, rulesSourceBasis: null, release: null, ...over,
});
const game = (id: number, pointsLevel: number, a: SeatView, b: SeatView, over: Partial<GameView> = {}): GameView => ({
  id, gameNumber: id, playedOn: `2026-0${id}-01`, recordedOn: null, mode: "standard", pointsLevel, handbookYear: "2025-26",
  battleplan: null, battleplanMatchConfidence: null, battleplanMatchNotes: null, firstPlayer: null,
  firstPlayerSource: null, notes: null, roundScoresSource: null, roundScoresNotes: null, hasRounds: false,
  hasRoundSplit: false, seats: [a, b], ...over,
});
const regiment = (index: number, count: number) =>
  Array.from({ length: count }, (_, i) =>
    listUnit(`Unit ${index}-${i}`, { regimentIndex: index, regimentName: index === 0 ? "General's Regiment" : `Regiment ${index}` }),
  );

describe("dropsOf", () => {
  it("uses the drops the list states", () => {
    expect(dropsOf(armyList(1, regiment(0, 3), { drops: 4 }))).toBe(4);
  });

  it("counts one drop a regiment otherwise", () => {
    expect(dropsOf(armyList(1, [...regiment(0, 3), ...regiment(1, 2), ...regiment(2, 1)]))).toBe(3);
  });

  it("adds one drop for each auxiliary unit and each Regiment of Renown", () => {
    const units = [
      ...regiment(0, 3),
      listUnit("Gryph-hounds", { regimentIndex: 1, regimentName: "Auxiliary Units" }),
      listUnit("Kurnoth Hunters", { regimentIndex: 1, regimentName: "Auxiliary Units" }),
      listUnit("Big Name's Band", { kind: "renown_regiment", unitId: null, unitName: null, regimentIndex: 2, regimentName: "Regiments of Renown" }),
      listUnit("Band member", { kind: "renown_unit", regimentIndex: 2, regimentName: "Regiments of Renown" }),
    ];
    expect(dropsOf(armyList(1, units))).toBe(4);
  });

  it("is unknown for a list with no units", () => {
    expect(dropsOf(armyList(1, []))).toBeNull();
  });
});

describe("drop stats", () => {
  const lists = [
    armyList(1, [...regiment(0, 3), ...regiment(1, 3)]), // 2 drops
    armyList(2, [...regiment(0, 2), ...regiment(1, 2), ...regiment(2, 2)], { player: "Matt" }), // 3 drops
    armyList(3, regiment(0, 4), { player: "Thom", pointsLevels: [1000] }), // 1 drop
  ];
  const games = [
    game(1, 2000, seat("Kurt", 1, { isWinner: true, score: 60 }), seat("Matt", 2, { score: 40 }), { firstPlayer: "Kurt" }),
    game(2, 2000, seat("Kurt", 1, { score: 30 }), seat("Matt", 2, { isWinner: true, score: 70 }), { firstPlayer: "Matt" }),
    game(3, 1000, seat("Thom", 3, { isWinner: true, score: 52 }), seat("Matt", 2, { score: 50 })),
    game(4, 2000, seat("Kurt", 1), seat("Matt", 2, { listMatchConfidence: "Low" })),
  ];
  const input = { games, lists, cardsByList: new Map<number, string[]>() };

  it("records results by drops from High-confidence matches, fewest drops first", () => {
    const all = dropRecord("aos", "all", lists, games);
    expect(all.rows.map((row) => [row.drops, row.tally.n, row.tally.wins])).toEqual([
      [1, 1, 1],
      [2, 3, 1],
      [3, 3, 1],
    ]);
    expect(all).toMatchObject({ gamesUsed: 7, gamesExcluded: 1 });
    expect(dropRecord("aos", "2000", lists, games).rows.map((row) => row.drops)).toEqual([2, 3]);
    expect(dropRecord("spearhead", "all", lists, games).rows).toEqual([]);
  });

  it("follows the army with fewer drops where the drops differ", () => {
    expect(fewerDrops("aos", "all", input)).toEqual({
      games: 3, wins: 2, ties: 0, losses: 1, wentFirst: 1, firstKnown: 2,
    });
    expect(fewerDrops("aos", "2000", input)).toMatchObject({ games: 2, wins: 1, losses: 1 });
    expect(fewerDropsCard("aos", "all", input)).toMatchObject({ id: "fewer-drops", headline: "Won 2 of 3" });
    expect(fewerDrops("spearhead", "all", input)).toBeNull();
  });

  it("averages drops the same way", () => {
    expect(listAverages("aos", "2000", input)?.subtitle).toContain("2.4 drops");
  });
});

describe("victory types card", () => {
  const scored = (id: number, a: number, b: number, pointsLevel = 2000) =>
    game(id, pointsLevel, seat("Kurt", null, { score: a, isWinner: a > b }), seat("Matt", null, { score: b, isWinner: b > a }));
  const input = (games: GameView[]) => ({ games, lists: [], cardsByList: new Map<number, string[]>() });

  it("counts major victories among wins, in the points scope", () => {
    const games = [scored(1, 60, 50), scored(2, 52, 50), scored(3, 40, 40), scored(4, 70, 20, 1000)];
    expect(victoryTypes("aos", "all", input(games))).toMatchObject({
      headline: "2 of 3 wins",
      subtitle: "Won by 5 VP or more. The other 1 was a minor victory",
      href: "/aos/games?victory=major",
    });
    expect(victoryTypes("aos", "2000", input(games))?.headline).toBe("1 of 2 wins");
  });

  it("is Age of Sigmar only and needs a decided game", () => {
    expect(victoryTypes("spearhead", "all", input([scored(1, 60, 50)]))).toBeNull();
    expect(victoryTypes("aos", "all", input([scored(1, 40, 40)]))).toBeNull();
  });
});
