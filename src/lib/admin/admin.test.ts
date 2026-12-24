import { fetchBothGames } from "../../test/games";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seededDb } from "../../test/db";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { loadImport } from "../../import/load";
import { readImportSources } from "../../import/read-sources";
import { buildImport } from "../../import/transform";
import { fetchArmyLists } from "../armies/data";
import { fetchAllRounds, fetchGameById } from "../games";
import { getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { EXPORT_TABLES, UNEXPORTED_TABLES, exportAllJson, exportTableCsv, toCsv } from "./export";
import {
  emptyGameInput,
  finalScore,
  isBlobScreenshotUrl,
  parseGameInput,
  runningTotals,
  validateGame,
  type GameInput,
} from "./game-input";
import { AdminInputError, fetchGameInput, fetchListForEdit, saveGame, saveList, setGameDeleted } from "./game-store";
import { LOGIN_WINDOW_MS, MAX_ATTEMPTS_PER_CLIENT, allowLoginAttempt, clearLoginAttempts, clientKey } from "./rate-limit";

const LIST = `Admin Test 960/1000 pts
Soulblight Gravelords
Bacchanal of Blood
General's Handbook 2025-26
Drops: 2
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

Faction Terrain
Cursed Sepulchre`;

const pg = seededDb();
const db = pg as unknown as AppDb;
let matt: number;
let kurt: number;
let soulblight: number;
let skaven: number;
let roots: number;
let paths: number;
let intercept: number;
let counter = 0;

function fullGame(over: Partial<GameInput> = {}): GameInput {
  const game = emptyGameInput(`test-${++counter}`, "2026-11-20", "2025-26");
  game.battleplanId = roots;
  game.firstPlayerId = matt;
  game.seats[0] = {
    ...game.seats[0],
    playerId: matt,
    factionId: soulblight,
    rounds: game.seats[0].rounds.map(() => ({ objectives: 8, tactics: 5, total: null })),
  };
  game.seats[1] = {
    ...game.seats[1],
    playerId: kurt,
    factionId: skaven,
    rounds: game.seats[1].rounds.map(() => ({ objectives: 6, tactics: 5, total: null })),
  };
  return { ...game, ...over };
}

const seatsOf = (gameId: number) =>
  db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
const gameRow = async (gameId: number) =>
  (await db.select().from(schema.games).where(eq(schema.games.id, gameId)))[0];
const byNumber = async (n: number) =>
  (await db.select().from(schema.games).where(eq(schema.games.gameNumber, n)))[0];

beforeAll(async () => {
  const players = await db.select().from(schema.players);
  const factions = await db.select().from(schema.factions);
  matt = players.find((p) => p.name === "Matt")!.id;
  kurt = players.find((p) => p.name === "Kurt")!.id;
  soulblight = factions.find((f) => f.name === "Soulblight Gravelords")!.id;
  skaven = factions.find((f) => f.name === "Skaven")!.id;
  const plans = await db.select().from(schema.battleplans);
  const cards = await db.select().from(schema.battleTacticCards);
  roots = plans.find((p) => p.name === "Roiling Roots")!.id;
  paths = cards.find((c) => c.name === "Master the Paths")!.id;
  intercept = cards.find((c) => c.name === "Intercept and Recover")!.id;
});

describe("score calculations", () => {
  it("computes running totals and the final score from rounds", () => {
    const game = fullGame();
    expect(runningTotals(game.seats[0], "split")).toEqual([13, 26, 39, 52, 65]);
    expect(finalScore(game.seats[0], "split")).toBe(65);
    expect(finalScore(game.seats[1], "split")).toBe(55);
  });

  it("ignores a half-entered round", () => {
    const game = fullGame();
    game.seats[0].rounds[4] = { objectives: 8, tactics: null, total: null };
    expect(finalScore(game.seats[0], "split")).toBe(52);
  });

  it("uses round totals or the manual score in those modes", () => {
    const game = fullGame();
    game.seats[0].rounds = game.seats[0].rounds.map(() => ({ objectives: null, tactics: null, total: 10 }));
    game.seats[0].manualScore = 77;
    expect(finalScore(game.seats[0], "totals")).toBe(50);
    expect(finalScore(game.seats[0], "manual")).toBe(77);
  });
});

describe("validateGame", () => {
  it("accepts a complete game", () => {
    expect(validateGame(fullGame(), "confirmed")).toEqual([]);
  });

  it("requires different players and a first player from the game", () => {
    const same = fullGame();
    same.seats[1].playerId = matt;
    expect(validateGame(same, "draft").join()).toContain("different");
    expect(validateGame(fullGame({ firstPlayerId: 99999 }), "draft").join()).toContain("first player");
  });

  it("blocks a list whose points do not add up unless overridden", () => {
    const game = fullGame();
    game.seats[0].listMode = "text";
    game.seats[0].listText = LIST.replace("Vargheists (120)", "Vargheists (130)");
    expect(validateGame(game, "draft").join()).toContain("adds up to 970");
    game.seats[0].pointsOverride = true;
    expect(validateGame(game, "draft")).toEqual([]);
  });

  it("lets a draft be incomplete but not a confirmed game", () => {
    const game = fullGame();
    game.seats[0].rounds[2] = { objectives: null, tactics: null, total: null };
    expect(validateGame(game, "draft")).toEqual([]);
    expect(validateGame(game, "confirmed").join()).toContain("all five rounds");
  });

  it("checks ticked tactics against tactic VP", () => {
    const game = fullGame();
    game.seats[0].tacticsScored = [{ tactic: "Master the Paths", round: 1 }];
    expect(validateGame(game, "draft").join()).toContain("round 2");
  });

  it("refuses screenshot links outside the Blob store", () => {
    expect(isBlobScreenshotUrl("https://abc.public.blob.vercel-storage.com/screenshots/a.png")).toBe(true);
    expect(isBlobScreenshotUrl("https://evil.example/screenshots/a.png")).toBe(false);
    expect(isBlobScreenshotUrl("http://abc.public.blob.vercel-storage.com/screenshots/a.png")).toBe(false);
    const game = fullGame({ screenshots: [{ kind: "plan", url: "https://evil.example/a.png" }] });
    expect(validateGame(game, "draft").join()).toContain("screenshot");
  });

  it("rejects malformed input from the client", () => {
    expect(() => parseGameInput(null)).toThrow();
    expect(() => parseGameInput({ ...fullGame(), mode: "other" })).toThrow();
    expect(() => parseGameInput({ ...fullGame(), seats: [] })).toThrow();
    const injected = parseGameInput({ ...fullGame(), status: "confirmed", extra: 1 });
    expect(injected).not.toHaveProperty("extra");
    expect(injected).not.toHaveProperty("status");
  });
});

describe("saving games", () => {
  it("keeps a draft off the public site, then publishes it when confirmed", async () => {
    const publicCount = (await fetchBothGames(db)).length;
    const input = fullGame();
    input.seats[0].listMode = "text";
    input.seats[0].listText = LIST;
    input.seats[0].tacticCardIds = [intercept, paths];
    const id = await saveGame(db, { input, status: "draft", who: "admin" });

    expect((await gameRow(id)).gameNumber).toBeNull();
    expect(await fetchBothGames(db)).toHaveLength(publicCount);
    expect(await fetchGameById(db, id)).toBeNull();
    expect((await fetchAllRounds(db, "aos")).has(id)).toBe(false);
    expect((await fetchArmyLists(db, "aos")).some((l) => l.name === "Admin Test")).toBe(false);

    const saved = await fetchGameInput(db, id);
    await saveGame(db, { gameId: id, input: saved!.input, status: "confirmed", who: "admin" });
    const game = (await fetchGameById(db, id))!;
    expect(game.gameNumber).toBe(21);
    expect(game.seats.find((s) => s.playerId === matt)).toMatchObject({ score: 65, isWinner: true, isFirst: true, listMatchConfidence: "High", rulesSource: "battletome" });
    expect((await fetchAllRounds(db, "aos")).get(id)).toHaveLength(10);
    expect((await fetchArmyLists(db, "aos")).some((l) => l.name === "Admin Test")).toBe(true);

    const entries = await db.select().from(schema.auditLog).where(eq(schema.auditLog.entity, `game:${id}`));
    expect(entries.map((e) => e.action).sort()).toEqual(["create_game", "update_game"]);
  });

  it("does not create a second game when a submit is repeated", async () => {
    const input = fullGame();
    const first = await saveGame(db, { input, status: "draft", who: "admin" });
    expect(await saveGame(db, { input, status: "draft", who: "admin" })).toBe(first);
  });

  it("records a tie with no winner", async () => {
    const input = fullGame({ scoring: "manual" });
    input.seats[0].manualScore = 50;
    input.seats[1].manualScore = 50;
    const id = await saveGame(db, { input, status: "confirmed", who: "admin" });
    expect((await seatsOf(id)).every((s) => !s.isWinner)).toBe(true);
    expect(await db.select().from(schema.rounds).where(eq(schema.rounds.gameId, id))).toHaveLength(0);
  });

  it("refuses a list for a different faction and rolls back", async () => {
    const before = (await db.select().from(schema.lists)).length;
    const input = fullGame();
    input.seats[1].listMode = "text";
    input.seats[1].listText = LIST;
    input.seats[1].tacticCardIds = [intercept, paths];
    await expect(saveGame(db, { input, status: "draft", who: "admin" })).rejects.toBeInstanceOf(AdminInputError);
    expect(await db.select().from(schema.lists)).toHaveLength(before);
  });

});

describe("editing imported games", () => {
  it("changes nothing when any imported game is saved unedited", async () => {
    const imported = (await db.select().from(schema.games)).filter((g) => g.source !== "Admin");
    expect(imported).toHaveLength(99);
    for (const game of imported) {
      const n = game.gameNumber ?? game.sourceKey;
      const beforeGame = await gameRow(game.id);
      const beforeSeats = await seatsOf(game.id);
      const beforeRounds = await db.select().from(schema.rounds).where(eq(schema.rounds.gameId, game.id));
      const loaded = await fetchGameInput(db, game.id);
      await saveGame(db, { gameId: game.id, input: loaded!.input, status: game.status, who: "admin" });
      expect(await gameRow(game.id), `game ${n}`).toEqual(beforeGame);
      const sort = <T extends { playerId: number }>(rows: T[]) => [...rows].sort((a, b) => a.playerId - b.playerId);
      expect(sort(await seatsOf(game.id)), `game ${n}`).toEqual(sort(beforeSeats));
      const key = (r: { playerId: number; round: number }) => r.playerId * 10 + r.round;
      expect(
        [...(await db.select().from(schema.rounds).where(eq(schema.rounds.gameId, game.id)))].sort((a, b) => key(a) - key(b)),
      ).toEqual([...beforeRounds].sort((a, b) => key(a) - key(b)));
    }
    // Saves all 99 imported games, which can pass 5 seconds on a CI runner.
  }, 30_000);

  it("keeps game 16's totals-only rounds", async () => {
    const game = await byNumber(16);
    const loaded = await fetchGameInput(db, game.id);
    expect(loaded!.input.scoring).toBe("totals");
    await saveGame(db, { gameId: game.id, input: loaded!.input, status: "confirmed", who: "admin" });
    const rows = await db.select().from(schema.rounds).where(eq(schema.rounds.gameId, game.id));
    expect(rows.every((r) => r.objectives === null && r.tactics === null)).toBe(true);
  });

  it("keeps game 18's manual rules source when other fields change", async () => {
    const game = await byNumber(18);
    const loaded = await fetchGameInput(db, game.id);
    await saveGame(db, { gameId: game.id, input: { ...loaded!.input, notes: "Edited" }, status: "confirmed", who: "admin" });
    const manual = (await seatsOf(game.id)).filter((s) => s.rulesSourceBasis === "manual");
    expect(manual.length).toBeGreaterThan(0);
    expect(manual.every((s) => s.rulesSource === "battletome")).toBe(true);
  });

  it("does not raise a Medium or None match to High on an unrelated edit", async () => {
    const weak = (await db.select().from(schema.games)).find(
      (g) => g.gameNumber !== null && (g.battleplanMatchConfidence === "Medium" || g.battleplanMatchConfidence === "None"),
    )!;
    const loaded = await fetchGameInput(db, weak.id);
    await saveGame(db, { gameId: weak.id, input: { ...loaded!.input, notes: "Tidied" }, status: "confirmed", who: "admin" });
    expect((await gameRow(weak.id)).battleplanMatchConfidence).toBe(weak.battleplanMatchConfidence);
  });

  it("keeps a recorded winner on a Spearhead game with no scores", async () => {
    const rows = await db
      .select({ gameId: schema.gamePlayers.gameId })
      .from(schema.gamePlayers)
      .innerJoin(schema.games, eq(schema.games.id, schema.gamePlayers.gameId))
      .where(and(eq(schema.games.mode, "spearhead"), eq(schema.gamePlayers.isWinner, true)));
    for (const { gameId } of rows) {
      const seats = await seatsOf(gameId);
      if (!seats.some((s) => s.score === null)) continue;
      const loaded = await fetchGameInput(db, gameId);
      await saveGame(db, { gameId, input: loaded!.input, status: "confirmed", who: "admin" });
      expect((await seatsOf(gameId)).filter((s) => s.isWinner)).toHaveLength(1);
      return;
    }
  });
});

describe("soft delete", () => {
  it("hides a game everywhere and restores it", async () => {
    const game = await byNumber(3);
    const count = (await fetchBothGames(db)).length;
    await setGameDeleted(db, { gameId: game.id, deleted: true, who: "admin" });
    expect(await fetchBothGames(db)).toHaveLength(count - 1);
    expect((await fetchAllRounds(db, "aos")).has(game.id)).toBe(false);
    expect(await seatsOf(game.id)).toHaveLength(2);
    const loaded = await fetchGameInput(db, game.id);
    await expect(
      saveGame(db, { gameId: game.id, input: loaded!.input, status: "confirmed", who: "admin" }),
    ).rejects.toThrow("Restore");

    await setGameDeleted(db, { gameId: game.id, deleted: false, who: "admin" });
    expect(await fetchBothGames(db)).toHaveLength(count);
    const log = await db.select().from(schema.auditLog).where(eq(schema.auditLog.entity, `game:${game.id}`));
    expect(log.map((e) => e.action)).toEqual(expect.arrayContaining(["delete_game", "restore_game"]));
  });

  it("survives a re-import, forced or not", async () => {
    const game = await byNumber(4);
    await setGameDeleted(db, { gameId: game.id, deleted: true, who: "admin" });
    await loadImport(pg, buildImport(readImportSources()));
    expect((await gameRow(game.id)).deletedAt).not.toBeNull();
    await loadImport(pg, buildImport(readImportSources()), { force: true });
    expect((await gameRow(game.id)).deletedAt).not.toBeNull();
    await setGameDeleted(db, { gameId: game.id, deleted: false, who: "admin" });
  });
});

describe("editing lists", () => {
  it("rebuilds an imported list's text and saves it without changing it", async () => {
    const [seat] = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, (await byNumber(5)).id));
    const listId = seat.listId!;
    const before = await db.select().from(schema.listUnits).where(eq(schema.listUnits.listId, listId));
    const loaded = await fetchListForEdit(db, listId);
    await saveList(db, { listId, text: loaded!.text, pointsOverride: false, tacticCardIds: loaded!.tacticCardIds, who: "admin" });
    const after = await db.select().from(schema.listUnits).where(eq(schema.listUnits.listId, listId));
    const shape = (rows: typeof before) => rows.map(({ id: _id, ...unit }) => unit).sort((a, b) => a.position - b.position);
    expect(shape(after)).toEqual(shape(before));
  });

  it("blocks a points mismatch and a faction change", async () => {
    const seats = await db.select().from(schema.gamePlayers);
    const earlier = await db.select().from(schema.lists).where(eq(schema.lists.handbookYear, "2025-26"));
    const seat = seats.find(
      (s) => s.factionId !== soulblight && earlier.some((l) => l.id === s.listId && l.tacticCard1Id !== null),
    )!;
    const listId = seat.listId!;
    const { text, tacticCardIds } = (await fetchListForEdit(db, listId))!;
    const wrong = text.replace(/\((\d+)\)/, (_m, n) => `(${Number(n) + 5})`);
    await expect(saveList(db, { listId, text: wrong, pointsOverride: false, tacticCardIds, who: "admin" })).rejects.toThrow("adds up");
    await expect(saveList(db, { listId, text: LIST, pointsOverride: true, tacticCardIds, who: "admin" })).rejects.toThrow("different faction");
  });
});

describe("login rate limit", () => {
  const key = clientKey("203.0.113.9", "s".repeat(32));
  const start = new Date("2026-11-22T10:00:00Z");

  it("hashes the address", () => {
    expect(key).not.toContain("203.0.113.9");
  });

  it("blocks after the limit, then allows again after the window", async () => {
    for (let i = 0; i < MAX_ATTEMPTS_PER_CLIENT; i++) {
      expect(await allowLoginAttempt(pg, key, start)).toBe(true);
    }
    expect(await allowLoginAttempt(pg, key, start)).toBe(false);
    expect(await allowLoginAttempt(pg, key, new Date(start.getTime() + LOGIN_WINDOW_MS + 1000))).toBe(true);
  });

  it("clears after a successful login", async () => {
    const other = clientKey("203.0.113.10", "s".repeat(32));
    const later = new Date(start.getTime() + LOGIN_WINDOW_MS * 3);
    for (let i = 0; i < MAX_ATTEMPTS_PER_CLIENT; i++) await allowLoginAttempt(pg, other, later);
    await clearLoginAttempts(pg, other);
    expect(await allowLoginAttempt(pg, other, later)).toBe(true);
  });
});

describe("export", () => {
  it("escapes CSV and neutralises spreadsheet formulas", () => {
    const csv = toCsv(["a", "b", "c"], [{ a: 'say "hi", ok', b: "=HYPERLINK(1)", c: -5 }]);
    expect(csv).toBe(`a,b,c\r\n"say ""hi"", ok",'=HYPERLINK(1),-5\r\n`);
  });

  it("exports every league table and leaves out login counters", async () => {
    const all = await exportAllJson(db);
    expect(all.tables.games.length).toBeGreaterThanOrEqual(99);
    expect(all.tables.audit_log.length).toBeGreaterThan(0);
    expect(all.tables).not.toHaveProperty("login_attempts");
    const csv = await exportTableCsv(db, "games");
    expect(csv.split("\r\n")[0]).toContain("playedOn");
    expect(csv).toContain("deletedAt");
  });
});

describe("what exports and backups cover", () => {
  it("includes every table, or names it as left out on purpose", () => {
    const all = Object.values(schema).flatMap((value) => (is(value, PgTable) ? [getTableName(value)] : []));
    expect([...Object.keys(EXPORT_TABLES), ...UNEXPORTED_TABLES].sort()).toEqual(all.sort());
    for (const [name, table] of Object.entries(EXPORT_TABLES)) expect(getTableName(table)).toBe(name);
  });

  it("includes every unit and spelling that list entries point at", async () => {
    const { tables } = await exportAllJson(db);
    const ids = new Set((tables.units as { id: number }[]).map((unit) => unit.id));
    const entries = (tables.list_units as { unitId: number | null }[]).filter((entry) => entry.unitId !== null);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((entry) => ids.has(entry.unitId!))).toBe(true);
    expect((tables.unit_name_aliases as { unitId: number }[]).every((alias) => ids.has(alias.unitId))).toBe(true);
    expect(tables.planned_game_seats).toBeUndefined();
  });
});
