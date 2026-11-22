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
import { addBattleplans, normalisePlanName, parsePlanLines, removeBattleplan } from "../admin/battleplans";
import { fetchArmyLists } from "../armies/data";
import type { ArmyList } from "../armies/types";
import { fetchAllRounds, fetchGames, type GameView, type RoundRow, type SeatView } from "../games";
import type { RoundGame } from "../insight-cards/underdog";
import {
  AWARDS,
  biggestComeback,
  biggestWin,
  computeAwards,
  longestWinStreak,
  mostFactions,
  mostGamesFirst,
  mostObjectivePoints,
  tacticMaster,
} from "./awards";
import { suggestFactionPairings, suggestPairings } from "./matchups";
import { pickIndex, rollPlan, rollPool, yearPlanStatus } from "./plan-roller";
import { buildRecap, chartPoints, recapPlanLabel } from "./recap";
import { leadChanges, pickBestGame, seasonRatings, seasonRecap } from "./season";

let nextId = 1;
const seat = (player: string, faction: string | null, score: number | null, over: Partial<SeatView> = {}): SeatView => ({
  playerId: player.length,
  player,
  faction,
  score,
  isWinner: false,
  isFirst: false,
  listId: null,
  listName: null,
  listPoints: null,
  battleFormation: null,
  listMatchConfidence: null,
  listMatchNotes: null,
  rulesSource: null,
  rulesSourceBasis: null,
  release: null,
  ...over,
});

function game(
  a: [string, number | null, string?],
  b: [string, number | null, string?],
  over: Partial<GameView> = {},
): GameView {
  const aWins = a[1] !== null && b[1] !== null && a[1] > b[1];
  const bWins = a[1] !== null && b[1] !== null && b[1] > a[1];
  const id = nextId++;
  return {
    id,
    gameNumber: id,
    playedOn: `2026-01-${String(id % 28 + 1).padStart(2, "0")}`,
    recordedOn: null,
    mode: "standard",
    pointsLevel: 1000,
    handbookYear: "2025-26",
    battleplan: null,
    battleplanMatchConfidence: null,
    battleplanMatchNotes: null,
    firstPlayer: null,
    firstPlayerSource: null,
    notes: null,
    roundScoresSource: null,
    roundScoresNotes: null,
    hasRounds: false,
    hasRoundSplit: false,
    seats: [
      seat(a[0], a[2] ?? "Skaven", a[1], { isWinner: aWins }),
      seat(b[0], b[2] ?? "Seraphon", b[1], { isWinner: bWins }),
    ],
    ...over,
  };
}

const rows = (player: string, values: [number | null, number | null, number][]): RoundRow[] =>
  values.map(([objectives, tactics, total], i) => ({ player, round: i + 1, objectives, tactics, total }));

const fiveRounds = (objectives: number, tactics: number): [number, number, number][] =>
  [1, 2, 3, 4, 5].map(() => [objectives, tactics, objectives + tactics]);

describe("plan roller", () => {
  const games = [
    game(["Matt", 50], ["Kurt", 40], { battleplan: "Confirmed", battleplanMatchConfidence: "High" }),
    game(["Matt", 50], ["Kurt", 40], { battleplan: "Maybe", battleplanMatchConfidence: "Medium" }),
    game(["Matt", 50], ["Kurt", 40], { battleplan: "Doubtful", battleplanMatchConfidence: "Low" }),
    game(["Matt", 50], ["Kurt", 40]),
    game(["Matt", 50], ["Kurt", 40], { handbookYear: "2026-27", battleplan: "Fresh", battleplanMatchConfidence: "High" }),
  ];
  const names = ["Confirmed", "Maybe", "Doubtful", "Fresh"];

  it("never treats a Medium or Low match as played for certain", () => {
    const { plans } = yearPlanStatus("2025-26", names, games);
    const of = (name: string) => plans.find((plan) => plan.name === name)!;
    expect(of("Confirmed")).toMatchObject({ status: "played", confirmedGames: 1 });
    expect(of("Maybe")).toMatchObject({ status: "possibly", possibleConfidence: "Medium" });
    expect(of("Doubtful")).toMatchObject({ status: "possibly", possibleConfidence: "Low" });
  });

  it("keeps years apart and counts games with no known plan", () => {
    const year = yearPlanStatus("2025-26", names, games);
    expect(year.plans.find((p) => p.name === "Fresh")!.status).toBe("unplayed");
    expect(year).toMatchObject({ games: 4, unknownPlanGames: 1 });
  });

  it("ignores Spearhead games", () => {
    const spearhead = game(["Matt", 5], ["Kurt", 4], { mode: "spearhead", handbookYear: null });
    expect(yearPlanStatus("2025-26", [], [spearhead]).games).toBe(0);
  });

  it("skips played and possibly played plans only when asked", () => {
    const { plans } = yearPlanStatus("2025-26", names, games);
    expect(rollPool(plans, true).map((p) => p.name)).toEqual(["Fresh"]);
    expect(rollPool(plans, false)).toHaveLength(4);
  });

  it("picks every index evenly and rejects the biased top of the range", () => {
    expect(pickIndex(3, () => 7)).toBe(1);
    const values = [2 ** 32 - 1, 5];
    expect(pickIndex(3, () => values.shift()!)).toBe(2);
    const seen = [0, 0, 0, 0];
    for (let i = 0; i < 400; i++) seen[pickIndex(4, () => i)]++;
    expect(seen).toEqual([100, 100, 100, 100]);
    expect(() => pickIndex(0, () => 0)).toThrow();
  });

  it("returns null with nothing to roll", () => {
    expect(rollPlan([], () => 0)).toBeNull();
    expect(rollPlan(["only"], () => 12345)).toBe("only");
  });
});

describe("plan names", () => {
  it("normalises spacing and curly apostrophes", () => {
    expect(normalisePlanName("  What’s   Yours is Ours ")).toBe("What's Yours is Ours");
  });

  it("reads pasted lists, dropping bullets, blanks and repeats", () => {
    expect(parsePlanLines("1. Alpha\r\n\n- Beta\n• Gamma\nalpha\n")).toEqual(["Alpha", "Beta", "Gamma"]);
  });
});

describe("next matchup", () => {
  const games = [
    game(["Matt", 50, "Skaven"], ["Kurt", 40, "Seraphon"], { playedOn: "2026-01-01" }),
    game(["Matt", 50, "Skaven"], ["Kurt", 40, "Sylvaneth"], { playedOn: "2026-02-01" }),
    game(["Matt", 50, "Ironjawz"], ["Thom", 40, "Seraphon"], { playedOn: "2026-01-10" }),
    game(["Kurt", 50, "Seraphon"], ["Thom", 40, "Skaven"], { playedOn: "2026-03-01" }),
  ];

  it("puts unplayed pairs first, then least played, then longest ago", () => {
    const order = suggestPairings(games, ["Matt", "Kurt", "Thom", "Jonty"]).map((p) => `${p.a}-${p.b}:${p.n}`);
    expect(order).toEqual(["Jonty-Kurt:0", "Jonty-Matt:0", "Jonty-Thom:0", "Matt-Thom:1", "Kurt-Thom:1", "Kurt-Matt:2"]);
  });

  it("records the last date played", () => {
    const pair = suggestPairings(games, ["Matt", "Kurt"])[0];
    expect(pair).toMatchObject({ n: 2, lastPlayed: "2026-02-01" });
  });

  it("needs two players", () => {
    expect(suggestPairings(games, ["Matt"])).toEqual([]);
    expect(suggestPairings(games, ["Matt", "Matt"])).toEqual([]);
  });

  it("suggests the least-seen faction matchups and no mirrors", () => {
    const options = suggestFactionPairings(games, "Matt", "Kurt", 10);
    expect(options.some((o) => o.aFaction === o.bFaction)).toBe(false);
    expect(options[0]).toEqual({ aFaction: "Ironjawz", bFaction: "Sylvaneth", timesMet: 0 });
    const counts = options.map((o) => o.timesMet);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(suggestFactionPairings(games, "Matt", "Kurt")).toHaveLength(2);
  });
});

describe("awards", () => {
  const mk = () => {
    const games = [
      game(["Matt", 60], ["Kurt", 45], { firstPlayer: "Matt", firstPlayerSource: "BG Stats" }),
      game(["Matt", 55, "Ironjawz"], ["Kurt", 50], { firstPlayer: "Kurt", firstPlayerSource: "Chat (inferred)" }),
      game(["Thom", 50], ["Kurt", 30]),
    ];
    games[1].seats[1].isFirst = true;
    games[0].seats[0].isFirst = true;
    games.forEach((g, i) => { g.playedOn = `2026-03-0${i + 1}`; });
    const roundsByGame = new Map<number, RoundRow[]>([
      [games[0].id, [...rows("Matt", fiveRounds(7, 5)), ...rows("Kurt", fiveRounds(9, 0))]],
      [games[1].id, [
        ...rows("Matt", [[0, 0, 0], [5, 0, 5], [10, 5, 15], [10, 5, 15], [15, 5, 20]]),
        ...rows("Kurt", [[12, 5, 17], [10, 5, 15], [6, 0, 6], [6, 0, 6], [6, 0, 6]]),
      ]],
    ]);
    return { games, roundsByGame };
  };

  it("totals objective VP over split games only", () => {
    const input = mk();
    const r = mostObjectivePoints(input);
    expect(r.holders).toMatchObject([{ player: "Kurt", value: 85, n: 2 }]);
  });

  it("leaves a totals-only game out of split awards", () => {
    const input = mk();
    input.roundsByGame.set(input.games[0].id, [
      ...rows("Matt", [1, 2, 3, 4, 5].map(() => [null, null, 12])),
      ...rows("Kurt", [1, 2, 3, 4, 5].map(() => [null, null, 9])),
    ]);
    expect(mostObjectivePoints(input).holders[0]).toMatchObject({ player: "Kurt", value: 40, n: 1 });
  });

  it("needs the minimum games for Tactic Master", () => {
    const input = mk();
    expect(tacticMaster(input).holders).toEqual([]);
    const third = game(["Matt", 40], ["Kurt", 30]);
    input.games.push(third);
    input.roundsByGame.set(third.id, [...rows("Matt", fiveRounds(3, 5)), ...rows("Kurt", fiveRounds(6, 0))]);
    const fourth = game(["Matt", 40], ["Kurt", 30]);
    input.games.push(fourth);
    input.roundsByGame.set(fourth.id, [...rows("Matt", fiveRounds(3, 5)), ...rows("Kurt", fiveRounds(6, 0))]);
    expect(tacticMaster(input).holders[0]).toMatchObject({ player: "Matt", n: 4 });
  });

  it("finds the biggest comeback and its game", () => {
    const input = mk();
    expect(biggestComeback(input).holders).toMatchObject([
      { player: "Matt", value: 27, gameId: input.games[1].id },
    ]);
  });

  it("counts first player and says how many were inferred", () => {
    const r = mostGamesFirst(mk());
    expect(r.holders.map((h) => h.player)).toEqual(["Kurt", "Matt"]);
    expect(r.holders[0].note).toBe("1 of these inferred.");
    expect(r.holders[1].note).toBe("0 of these inferred.");
  });

  it("shares a tied award and finds the biggest win", () => {
    expect(biggestWin(mk()).holders).toMatchObject([{ player: "Thom", value: 20 }]);
  });

  it("needs two straight wins for a streak, and a tie ends it", () => {
    const input = mk();
    expect(longestWinStreak(input).holders).toMatchObject([{ player: "Matt", value: 2 }]);
    const tied = [game(["Matt", 50], ["Kurt", 40]), game(["Matt", 40], ["Kurt", 40]), game(["Matt", 50], ["Kurt", 40])];
    tied.forEach((g, i) => { g.playedOn = `2026-04-0${i + 1}`; });
    expect(longestWinStreak({ games: tied, roundsByGame: new Map() }).holders).toEqual([]);
  });

  it("counts distinct recorded factions", () => {
    const input = mk();
    expect(mostFactions(input).holders).toMatchObject([{ player: "Matt", value: 2 }]);
    const none = game(["Matt", 1], ["Kurt", 0]);
    none.seats.forEach((s) => { s.faction = null; });
    expect(mostFactions({ games: [none], roundsByGame: new Map() }).holders).toEqual([]);
  });

  it("gives every award a title, unique id and rule, and copes with no games", () => {
    const results = computeAwards({ games: [], roundsByGame: new Map() });
    expect(results).toHaveLength(AWARDS.length);
    expect(new Set(results.map((r) => r.id)).size).toBe(results.length);
    expect(results.every((r) => r.title && r.rule.length > 20 && r.holders.length === 0)).toBe(true);
  });
});

describe("recap card", () => {
  it("never states an uncertain plan as fact", () => {
    const base = { mode: "standard" as const };
    expect(recapPlanLabel({ ...base, battleplan: "Roots", battleplanMatchConfidence: "High" })).toBe("Roots");
    expect(recapPlanLabel({ ...base, battleplan: "Roots", battleplanMatchConfidence: "Medium" })).toBe("Possibly Roots (Medium confidence)");
    expect(recapPlanLabel({ ...base, battleplan: "Roots", battleplanMatchConfidence: "Low" })).toContain("Possibly");
    expect(recapPlanLabel({ ...base, battleplan: null, battleplanMatchConfidence: "None" })).toBe("Battleplan unknown");
    expect(recapPlanLabel({ mode: "spearhead", battleplan: null, battleplanMatchConfidence: null })).toBe("Spearhead");
  });

  it("builds a chart only with five rounds for both players", () => {
    const g = game(["Matt", 60], ["Kurt", 45]);
    const full = [...rows("Matt", fiveRounds(7, 5)), ...rows("Kurt", fiveRounds(9, 0))];
    const recap = buildRecap(g, full);
    expect(recap.series).toHaveLength(2);
    expect(recap.chartMax).toBe(60);
    expect(recap.outcome).toBe("Matt won");
    expect(buildRecap(g, rows("Matt", fiveRounds(7, 5))).series).toBeNull();
    expect(buildRecap(g, []).series).toBeNull();
  });

  it("handles ties, missing scores and missing factions", () => {
    const g = game(["Matt", null], ["Kurt", null]);
    g.seats[0].faction = null;
    const recap = buildRecap(g, []);
    expect(recap.outcome).toBe("Tie");
    expect(recap.seats[0]).toMatchObject({ score: "–", faction: "Faction not recorded" });
  });

  it("maps running scores into the chart box", () => {
    const g = game(["Matt", 60], ["Kurt", 45]);
    const recap = buildRecap(g, [...rows("Matt", fiveRounds(7, 5)), ...rows("Kurt", fiveRounds(9, 0))]);
    const points = chartPoints(recap.series![0], 60, { left: 0, right: 400, top: 0, bottom: 300 });
    expect(points[0]).toEqual({ x: 0, y: 240 });
    expect(points[4]).toEqual({ x: 400, y: 0 });
  });
});

describe("season recap", () => {
  const line = (a: number, b: number) => ({ a, b, aObjectives: null, aTactics: null, bObjectives: null, bTactics: null });
  const roundGame = (id: number, pairs: [number, number][]): RoundGame => ({
    gameId: id, label: `Game ${id}`, playedOn: "2026-01-01", a: "A", b: "B",
    winner: "A",
    lines: pairs.map(([a, b], i) => ({ round: i + 1, ...line(a, b) })),
  });

  it("counts lead changes, passing through a level score", () => {
    expect(leadChanges(roundGame(1, [[10, 0], [0, 20], [20, 0], [0, 0], [0, 0]]))).toBe(2);
    expect(leadChanges(roundGame(2, [[10, 0], [0, 10], [10, 0], [0, 0], [0, 0]]))).toBe(0);
    expect(leadChanges(roundGame(3, [[10, 0], [10, 0], [10, 0], [10, 0], [10, 0]]))).toBe(0);
  });

  it("picks most lead changes, then the closest game", () => {
    const flat = roundGame(1, [[10, 0], [10, 0], [10, 0], [10, 8], [10, 40]]);
    const swingy = roundGame(2, [[10, 0], [0, 20], [30, 0], [0, 0], [0, 0]]);
    expect(pickBestGame([flat, swingy])!.gameId).toBe(2);
    const closeA = roundGame(3, [[10, 0], [10, 0], [10, 0], [10, 0], [10, 49]]);
    const closeB = roundGame(4, [[10, 0], [10, 0], [10, 0], [10, 0], [10, 30]]);
    expect(pickBestGame([closeB, closeA])!.gameId).toBe(3);
    expect(pickBestGame([])).toBeNull();
  });

  it("carries ratings across seasons", () => {
    const first = game(["Matt", 60], ["Kurt", 40], { playedOn: "2025-12-01", handbookYear: "2025-26" });
    const second = game(["Matt", 60], ["Kurt", 40], { playedOn: "2026-10-01", handbookYear: "2026-27" });
    const [matt, kurt] = seasonRatings([first, second], "2026-27");
    expect(matt.player).toBe("Matt");
    expect(matt.start).toBeCloseTo(1016);
    expect(matt.change).toBeGreaterThan(0);
    expect(matt.change).toBeLessThan(16);
    expect(kurt.change).toBeCloseTo(-matt.change);
    expect(seasonRatings([first], "2030-31")).toEqual([]);
  });

  it("counts only High-confidence lists and plans, and a doubled unit once", () => {
    const list = (id: number, names: string[]): ArmyList => ({
      id, name: "L", points: 1000, faction: "Skaven", player: "Matt", postedAt: null,
      battleFormation: null, battleFormationPoints: null, armyOfRenown: null, spellLore: null,
      prayerLore: null, manifestationLore: null, manifestationLorePoints: null, factionTerrain: null,
      factionTerrainPoints: null, drops: 2, wounds: null, tactics: [],
      units: names.map((name) => ({ name, points: 100, regimentIndex: 0, regimentName: "R", isGeneral: false, isReinforced: false, kind: "unit" as const, enhancements: [] })),
    });
    const g1 = game(["Matt", 50], ["Kurt", 40], { battleplan: "Sure", battleplanMatchConfidence: "High" });
    g1.seats[0] = { ...g1.seats[0], listId: 1, listMatchConfidence: "High" };
    g1.seats[1] = { ...g1.seats[1], listId: 2, listMatchConfidence: "Medium" };
    const recap = seasonRecap([g1, game(["Matt", 1], ["Kurt", 0], { battleplan: "Unsure", battleplanMatchConfidence: "Medium" })], new Map(), [list(1, ["Rats", "Rats", "Ogors"]), list(2, ["Secret"])], "2025-26");
    expect(recap.units).toEqual([{ name: "Ogors", n: 1 }, { name: "Rats", n: 1 }]);
    expect(recap).toMatchObject({ armiesCounted: 1, armiesExcluded: 3, plansCounted: 1, plansExcluded: 1 });
    expect(recap.plans).toEqual([{ name: "Sure", n: 1 }]);
    expect(recap.playerUnits).toEqual([{ player: "Matt", n: 1, units: ["Ogors", "Rats"] }]);
  });
});

describe("with the league data", () => {
  const pg = drizzle(new PGlite(), { schema });
  const db = pg as unknown as AppDb;
  let games: GameView[];
  let rounds: Map<number, RoundRow[]>;

  beforeAll(async () => {
    await migrate(pg, { migrationsFolder: join(process.cwd(), "drizzle") });
    await loadImport(pg, buildImport(readImportSources()));
    games = await fetchGames(db);
    rounds = await fetchAllRounds(db);
  });

  it("seeds every plan named in the data", async () => {
    const plans = await db.select().from(schema.battleplans);
    const of = (year: string) => plans.filter((p) => p.handbookYear === year).map((p) => p.name).sort();
    expect(of("2025-26")).toEqual([
      "Bountiful Equinox", "Creeping Corruption", "Cyclic Shifts", "Linked Ley Lines",
      "Passing Seasons", "Roiling Roots", "Surge of Slaughter", "The Liferoots",
    ]);
    expect(of("2026-27")).toEqual(["Seize the Embers", "What's Yours is Ours"]);
  });

  it("flags the games with no known plan in each year", () => {
    expect(yearPlanStatus("2025-26", [], games)).toMatchObject({ games: 17, unknownPlanGames: 4 });
    expect(yearPlanStatus("2026-27", [], games)).toMatchObject({ games: 3, unknownPlanGames: 1 });
  });

  it("adds plans once, audits them and protects used plans", async () => {
    const first = await addBattleplans(db, { year: "2026-27", text: "New Plan\nseize the embers\nWhat’s Yours is Ours", who: "admin" });
    expect(first).toEqual({ added: ["New Plan"], skipped: ["seize the embers", "What's Yours is Ours"] });
    const again = await addBattleplans(db, { year: "2026-27", text: "New Plan", who: "admin" });
    expect(again.added).toEqual([]);
    expect(await db.select().from(schema.auditLog).where(eq(schema.auditLog.action, "add_battleplans"))).toHaveLength(1);

    const plans = await db.select().from(schema.battleplans);
    await removeBattleplan(db, { id: plans.find((p) => p.name === "New Plan")!.id, who: "admin" });
    await expect(
      removeBattleplan(db, { id: plans.find((p) => p.name === "Seize the Embers")!.id, who: "admin" }),
    ).rejects.toThrow("used by");
    expect((await db.select().from(schema.battleplans)).some((p) => p.name === "Seize the Embers")).toBe(true);
  });

  it("computes every award from real data with a holder in standard games", () => {
    const standard = games.filter((g) => g.mode === "standard");
    for (const award of computeAwards({ games: standard, roundsByGame: rounds })) {
      expect(award.holders.length, award.id).toBeGreaterThan(0);
    }
  });

  it("gives no round-based awards to Spearhead games", () => {
    const spearhead = games.filter((g) => g.mode === "spearhead");
    const input = { games: spearhead, roundsByGame: rounds };
    expect(mostObjectivePoints(input).holders).toEqual([]);
    expect(biggestComeback(input).holders).toEqual([]);
  });

  it("builds a season recap whose ratings are zero-sum", async () => {
    const lists = await fetchArmyLists(db);
    for (const year of ["2025-26", "2026-27"]) {
      const recap = seasonRecap(games, rounds, lists, year);
      expect(recap.table.length).toBeGreaterThan(0);
      expect(recap.ratings.reduce((sum, r) => sum + r.change, 0)).toBeCloseTo(0);
      expect(recap.plansCounted + recap.plansExcluded).toBe(recap.games);
      expect(recap.armiesCounted + recap.armiesExcluded).toBe(recap.games * 2);
    }
  });
});
