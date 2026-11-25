import { eq, like } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { seededDb } from "../../test/db";
import { emptyRounds } from "../admin/game-input";
import { fetchGames } from "../games";
import { parseList } from "../list-parser";
import { fetchReferenceOptions } from "../reference/queries";
import type { ReferenceOptions } from "../reference/resolve";
import { unitKey } from "../units/normalise";
import { checkSeatList, parsedListToArmy } from "./seat-check";
import {
  DEFAULT_POINTS,
  PlannedError,
  addPlannerPlayer,
  cancelPlannedGame,
  checkPlannedList,
  clearPlannedLists,
  completePlannedGame,
  confirmPlannedGame,
  createPlannedGame,
  fetchActivePlannedGames,
  fetchPlannedGame,
  fetchPlannerPlayers,
  lockSeat,
  unlockSeat,
  updatePlannedDetails,
  type PlannedScores,
} from "./store";
import { hashToken, plannedGameView, tokenMatches } from "./view";

const LIST = `Planned Test 960/1000 pts
Soulblight Gravelords
Bacchanal of Blood
General's Handbook 2025-26
Drops: 2
Battle Tactic Cards: Intercept and Recover, Master The Paths

General's Regiment
Radukar the Beast (250)
• General
Askurgan Trueblades (130)
Dire Wolves (150)
Vargheists (120)
Deathrattle Skeletons (90)

Regiment 1
Vengorian Lord (220)`;

const NO_CARDS = LIST.replace("Battle Tactic Cards: Intercept and Recover, Master The Paths\n", "");
const DATE = "2026-01-15";

const db = seededDb() as unknown as AppDb;
let reference: ReferenceOptions;
let matt: number;
let kurt: number;
const card = (name: string) => reference.cards.find((c) => c.name === name)!.id;
const plan = (name: string) => reference.battleplans.find((p) => p.name === name)!.id;

beforeAll(async () => {
  reference = await fetchReferenceOptions(db);
  const people = await db.select().from(schema.players);
  matt = people.find((p) => p.name === "Matt")!.id;
  kurt = people.find((p) => p.name === "Kurt")!.id;
});

const lockBoth = async (id: number) => {
  const a = await lockSeat(db, id, 1, { playerId: matt, listText: LIST, cardIds: [] }, "league");
  const b = await lockSeat(db, id, 2, { playerId: kurt, listText: LIST, cardIds: [] }, "league");
  return { a, b };
};

const scores = (a: number, b: number): PlannedScores => ({
  firstPlayerId: null,
  scoring: "manual",
  seats: [
    { rounds: emptyRounds(), tacticsScored: [], manualScore: a },
    { rounds: emptyRounds(), tacticsScored: [], manualScore: b },
  ],
});

describe("checking a list", () => {
  const context = () => ({ handbookYear: "2025-26", pointsLevel: 1000, reference });

  it("reads the faction, points and the two named cards", () => {
    const check = checkSeatList(LIST, [], context());
    expect(check).toMatchObject({ ok: true, faction: "Soulblight Gravelords", points: 960, needsCards: false });
    expect(check.cardIds).toEqual([card("Intercept and Recover"), card("Master the Paths")]);
  });

  it("asks for two cards when the list names none, and accepts dropdown picks", () => {
    const missing = checkSeatList(NO_CARDS, [], context());
    expect(missing).toMatchObject({ ok: false, needsCards: true });
    expect(missing.problems.join()).toMatch(/Pick them below/);
    const picked = checkSeatList(NO_CARDS, [card("Master the Paths"), card("Restless Energy")], context());
    expect(picked.ok).toBe(true);
    expect(checkSeatList(NO_CARDS, [card("Master the Paths"), card("Master the Paths")], context()).ok).toBe(false);
    expect(checkSeatList(NO_CARDS, [card("Master the Paths"), card("Smokescreen")], context()).problems.join()).toMatch(/2026-27/);
  });

  it("refuses a list over the game's points, from another handbook, or unparseable", () => {
    expect(checkSeatList(LIST, [], { ...context(), pointsLevel: 750 }).problems.join()).toMatch(/over this game's 750/);
    expect(checkSeatList(LIST, [], { ...context(), handbookYear: "2026-27" }).ok).toBe(false);
    expect(checkSeatList("", [], context()).ok).toBe(false);
    expect(checkSeatList("not a list", [], context()).ok).toBe(false);
  });

  it("warns but allows a stated total that doesn't add up", () => {
    const check = checkSeatList(LIST.replace("Vargheists (120)", "Vargheists (130)"), [], context());
    expect(check.ok).toBe(true);
    expect(check.pointsMismatch).toBe(true);
    expect(check.warnings.join()).toMatch(/add up/);
  });

  it("marks units no confirmed game has fielded as new to the league", () => {
    const parsed = parseList(LIST);
    if (!parsed.ok) throw new Error(parsed.error);
    const army = parsedListToArmy(parsed.list, new Set([unitKey("vargheists"), unitKey("Dire Wolves")]));
    const units = army.regiments.flatMap((r) => r.units);
    expect(units.find((u) => u.name === "Vargheists")!.newToLeague).toBe(false);
    expect(units.find((u) => u.name === "Radukar the Beast")!.newToLeague).toBe(true);
    expect(army.regiments.map((r) => r.index)).toEqual([0, 1]);
  });
});

describe("planned games", () => {
  it("creates a game at 2000 points with two empty seats, out of the stats", async () => {
    const before = (await fetchGames(db, "aos")).length;
    const id = await createPlannedGame(db, { scheduledOn: DATE, pointsLevel: DEFAULT_POINTS }, "league");
    const row = (await fetchPlannedGame(db, id))!;
    expect(row).toMatchObject({ pointsLevel: 2000, handbookYear: "2025-26", status: "open" });
    expect(row.seats.map((s) => s.seat)).toEqual([1, 2]);
    expect((await fetchGames(db, "aos")).length).toBe(before);
    expect((await fetchActivePlannedGames(db)).some((g) => g.id === id)).toBe(true);
    await expect(createPlannedGame(db, { scheduledOn: "2026-02-30", pointsLevel: 2000 }, "league")).rejects.toThrow(PlannedError);
    await expect(createPlannedGame(db, { scheduledOn: DATE, pointsLevel: 1750 }, "league")).rejects.toThrow(PlannedError);
  });

  it("hides every list until both are locked, then shows both", async () => {
    const id = await createPlannedGame(db, { scheduledOn: DATE, pointsLevel: 1000 }, "league");
    const { seatId, token } = await lockSeat(db, id, 1, { playerId: matt, listText: LIST, cardIds: [] }, "league");
    const stored = (await fetchPlannedGame(db, id))!;
    expect(stored.seats[0].lockTokenHash).toBe(hashToken(token));
    expect(stored.seats[0].lockTokenHash).not.toBe(token);

    const half = plannedGameView(stored, new Map([[seatId, token]]));
    expect(half).toMatchObject({ revealed: false, lockedCount: 1 });
    expect(half.seats[0]).toMatchObject({ player: "Matt", locked: true, mine: true, revealed: null });
    expect(JSON.stringify(half)).not.toContain("Radukar");
    expect(JSON.stringify(half)).not.toContain("Soulblight");
    expect(plannedGameView(stored, new Map()).seats[0].mine).toBe(false);

    await lockSeat(db, id, 2, { playerId: kurt, listText: LIST, cardIds: [] }, "league");
    const full = plannedGameView((await fetchPlannedGame(db, id))!, new Map());
    expect(full.revealed).toBe(true);
    expect(full.seats.every((s) => s.revealed?.listText.includes("Radukar"))).toBe(true);
    expect(full.seats[0].revealed!.cardIds).toEqual([card("Intercept and Recover"), card("Master the Paths")]);
  });

  it("never writes a list to the audit log", async () => {
    const id = await createPlannedGame(db, { scheduledOn: DATE, pointsLevel: 1000 }, "league");
    await lockSeat(db, id, 1, { playerId: matt, listText: LIST, cardIds: [] }, "league");
    const log = await db.select().from(schema.auditLog).where(eq(schema.auditLog.entity, `planned_game:${id}`));
    expect(log.map((r) => r.action)).toEqual(["plan_game", "lock_list"]);
    expect(JSON.stringify(log)).not.toContain("Radukar");
  });

  it("lets only the locking phone unlock, and only before the reveal", async () => {
    const id = await createPlannedGame(db, { scheduledOn: DATE, pointsLevel: 1000 }, "league");
    const { token } = await lockSeat(db, id, 1, { playerId: matt, listText: LIST, cardIds: [] }, "league");
    await expect(unlockSeat(db, id, 1, "someone-else", "league")).rejects.toThrow(/Only the phone/);
    await expect(unlockSeat(db, id, 1, undefined, "league")).rejects.toThrow(/Only the phone/);
    await unlockSeat(db, id, 1, token, "league");
    expect((await fetchPlannedGame(db, id))!.seats[0]).toMatchObject({ lockedAt: null, listText: null, playerId: null });

    const both = await lockBoth(id);
    await expect(unlockSeat(db, id, 1, both.a.token, "league")).rejects.toThrow(/only an admin/);
    expect(tokenMatches(both.a.token, (await fetchPlannedGame(db, id))!.seats[0].lockTokenHash)).toBe(true);
  });

  it("refuses the same player twice, a missing player and a bad list", async () => {
    const id = await createPlannedGame(db, { scheduledOn: DATE, pointsLevel: 1000 }, "league");
    await lockSeat(db, id, 1, { playerId: matt, listText: LIST, cardIds: [] }, "league");
    await expect(lockSeat(db, id, 2, { playerId: matt, listText: LIST, cardIds: [] }, "league")).rejects.toThrow(/different/);
    await expect(lockSeat(db, id, 2, { playerId: 999999, listText: LIST, cardIds: [] }, "league")).rejects.toThrow(/Choose a player/);
    await expect(lockSeat(db, id, 2, { playerId: kurt, listText: NO_CARDS, cardIds: [] }, "league")).rejects.toThrow(/Pick them/);
    await expect(lockSeat(db, id, 1, { playerId: kurt, listText: LIST, cardIds: [] }, "league")).rejects.toThrow(/already locked/);
    expect((await checkPlannedList(db, id, NO_CARDS, [])).needsCards).toBe(true);
  });

  it("changes date and points only while no list is locked", async () => {
    const id = await createPlannedGame(db, { scheduledOn: DATE, pointsLevel: 2000 }, "league");
    await updatePlannedDetails(db, id, { scheduledOn: "2026-08-01", pointsLevel: 1000 }, "league");
    expect((await fetchPlannedGame(db, id))!).toMatchObject({ scheduledOn: "2026-08-01", pointsLevel: 1000, handbookYear: "2026-27" });
    await updatePlannedDetails(db, id, { scheduledOn: DATE, pointsLevel: 1000 }, "league");
    await lockSeat(db, id, 1, { playerId: matt, listText: LIST, cardIds: [] }, "league");
    await expect(updatePlannedDetails(db, id, { scheduledOn: DATE, pointsLevel: 2000 }, "league")).rejects.toThrow(/once a list is locked/);
  });

  it("adds a player once, matching names in any case", async () => {
    const added = await addPlannerPlayer(db, "  Zed   Newman ", "league");
    expect(added).toMatchObject({ name: "Zed Newman", existing: false });
    expect(await addPlannerPlayer(db, "zed newman", "league")).toMatchObject({ id: added.id, existing: true });
    expect(await addPlannerPlayer(db, "MATT", "league")).toMatchObject({ id: matt, existing: true });
    await expect(addPlannerPlayer(db, "   ", "league")).rejects.toThrow(PlannedError);
    await expect(addPlannerPlayer(db, "x".repeat(41), "league")).rejects.toThrow(PlannedError);
    const [row] = await db.select().from(schema.players).where(eq(schema.players.id, added.id));
    expect(row.isLeagueMember).toBe(false);
  });

  it("offers league members first, then other Age of Sigmar players", async () => {
    const names = (await fetchPlannerPlayers(db)).map((p) => p.name);
    const members = (await db.select().from(schema.players).where(eq(schema.players.isLeagueMember, true))).map((p) => p.name).sort();
    expect(names.slice(0, members.length)).toEqual(members);
    expect(names).not.toContain("Matt (Thom)");
  });

  it("confirms with a plan from the game's handbook only, after the reveal", async () => {
    const id = await createPlannedGame(db, { scheduledOn: DATE, pointsLevel: 1000 }, "league");
    await expect(confirmPlannedGame(db, id, plan("Roiling Roots"), "league")).rejects.toThrow(/Both lists/);
    await lockBoth(id);
    await expect(confirmPlannedGame(db, id, plan("Seize the Embers"), "league")).rejects.toThrow(/2025-26 handbook/);
    await confirmPlannedGame(db, id, plan("Roiling Roots"), "league");
    expect((await fetchPlannedGame(db, id))!).toMatchObject({ status: "confirmed", battleplan: "Roiling Roots" });
  });

  it("records a scored game in the stats, once, with lists and units", async () => {
    const id = await createPlannedGame(db, { scheduledOn: DATE, pointsLevel: 1000 }, "league");
    await lockBoth(id);
    await expect(completePlannedGame(db, id, scores(60, 40), "league")).rejects.toThrow(/Confirm the game/);
    await confirmPlannedGame(db, id, plan("Roiling Roots"), "league");
    const before = (await fetchGames(db, "aos")).length;
    const gameId = await completePlannedGame(db, id, scores(60, 40), "league");
    expect(await completePlannedGame(db, id, scores(60, 40), "league")).toBe(gameId);

    const all = await fetchGames(db, "aos");
    expect(all).toHaveLength(before + 1);
    const recorded = all.find((g) => g.id === gameId)!;
    expect(recorded).toMatchObject({ playedOn: DATE, pointsLevel: 1000, handbookYear: "2025-26", battleplan: "Roiling Roots" });
    expect(recorded.seats.find((s) => s.player === "Matt")).toMatchObject({ score: 60, isWinner: true, faction: "Soulblight Gravelords" });
    expect(recorded.seats.every((s) => s.listId !== null)).toBe(true);
    const [row] = await db.select().from(schema.games).where(eq(schema.games.id, gameId));
    expect(row.sourceKey).toBe(`planned:${id}`);
    const units = await db.select().from(schema.listUnits).where(eq(schema.listUnits.listId, recorded.seats[0].listId!));
    expect(units.filter((u) => u.kind === "unit").every((u) => u.unitId !== null)).toBe(true);
    expect((await fetchPlannedGame(db, id))!).toMatchObject({ status: "completed", gameId });
    expect((await fetchActivePlannedGames(db)).some((g) => g.id === id)).toBe(false);
  });

  it("cancels, and an admin can clear the lists keeping only the date", async () => {
    const cancelled = await createPlannedGame(db, { scheduledOn: DATE, pointsLevel: 1000 }, "league");
    await cancelPlannedGame(db, cancelled, "league");
    await expect(lockSeat(db, cancelled, 1, { playerId: matt, listText: LIST, cardIds: [] }, "league")).rejects.toThrow(/cancelled/);

    const id = await createPlannedGame(db, { scheduledOn: DATE, pointsLevel: 1000 }, "league");
    await lockBoth(id);
    await confirmPlannedGame(db, id, plan("Roiling Roots"), "league");
    await clearPlannedLists(db, id, "admin");
    const row = (await fetchPlannedGame(db, id))!;
    expect(row).toMatchObject({ scheduledOn: DATE, pointsLevel: 2000, status: "open", battleplanId: null });
    expect(row.seats.every((s) => s.lockedAt === null && s.playerId === null && s.listText === null && s.lockTokenHash === null)).toBe(true);
    const lockedAgain = await lockSeat(db, id, 1, { playerId: kurt, listText: LIST, cardIds: [] }, "league");
    expect(lockedAgain.token).toBeTruthy();
  });

  it("never stores a list in the lists table before the game is scored", async () => {
    const id = await createPlannedGame(db, { scheduledOn: DATE, pointsLevel: 1000 }, "league");
    const before = (await db.select().from(schema.lists)).length;
    await lockBoth(id);
    expect(await db.select().from(schema.lists)).toHaveLength(before);
    expect(await db.select().from(schema.games).where(like(schema.games.sourceKey, `planned:${id}`))).toHaveLength(0);
  });
});
