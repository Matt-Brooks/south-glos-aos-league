import { eq, inArray, like } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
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
  PlannedConflictError,
  PlannedError,
  addPlannerPlayer,
  cancelPlannedGame,
  checkPlannedList,
  clearPlannedLists,
  completePlannedGame,
  confirmPlannedGame,
  createPlannedGame,
  fetchActivePlannedGames,
  fetchActivePlannedId,
  fetchUncheckedPlannedGames,
  setSeatPlayer,
  fetchPlannedGame,
  fetchPlannerPlayers,
  lockSeat,
  savePlannedProgress,
  setPlannedTrackers,
  unlockSeat,
  updatePlannedDetails,
  type PlannedScores,
} from "./store";
import { battleRound, emptySeatProgress, type PlannedProgress } from "./progress";
import { plannedShareText, whatsAppHref } from "./share";
import { hashToken, newLockToken, plannedGameView, plannedProgress, tokenMatches } from "./view";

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
const SPACED = `${LIST}\n`;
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

/** Locks both seats of a game whose players are already chosen. */
const lockBoth = async (id: number) => {
  const a = await lockSeat(db, id, 1, { listText: LIST, cardIds: [] }, "league");
  const b = await lockSeat(db, id, 2, { listText: LIST, cardIds: [] }, "league");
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

const noScores = (): PlannedProgress => ({ scoring: "split", firstPlayerId: null, seats: [emptySeatProgress(), emptySeatProgress()] });

/** Objectives per round for each player, null for unscored. */
const progress = (a: (number | null)[], b: (number | null)[]): PlannedProgress => {
  const seat = (values: (number | null)[]) => ({
    rounds: emptyRounds().map((round, i) => ({ ...round, objectives: values[i] ?? null, tactics: values[i] == null ? null : 0 })),
    tacticsScored: [],
  });
  return { scoring: "split", firstPlayerId: null, seats: [seat(a), seat(b)] };
};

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
  // Only one game can be planned at a time, so each test starts with none.
  beforeEach(async () => {
    await db
      .update(schema.plannedGames)
      .set({ status: "cancelled" })
      .where(inArray(schema.plannedGames.status, ["open", "confirmed"]));
  });

  const plan2 = (pointsLevel = 1000, playerIds: (number | null)[] = [matt, kurt]) =>
    createPlannedGame(db, { scheduledOn: DATE, pointsLevel, playerIds }, "league");

  it("creates a game at 2000 points with two seats, out of the stats", async () => {
    const before = (await fetchGames(db, "aos")).length;
    const id = await createPlannedGame(db, { scheduledOn: DATE, pointsLevel: DEFAULT_POINTS }, "league");
    const row = (await fetchPlannedGame(db, id))!;
    expect(row).toMatchObject({ pointsLevel: 2000, handbookYear: "2025-26", status: "open" });
    expect(row.seats.map((s) => [s.seat, s.playerId])).toEqual([[1, null], [2, null]]);
    expect((await fetchGames(db, "aos")).length).toBe(before);
    expect(await fetchActivePlannedId(db)).toBe(id);
  });

  it("refuses bad details and the same player twice", async () => {
    await expect(createPlannedGame(db, { scheduledOn: "2026-02-30", pointsLevel: 2000 }, "league")).rejects.toThrow(PlannedError);
    await expect(createPlannedGame(db, { scheduledOn: DATE, pointsLevel: 1750 }, "league")).rejects.toThrow(PlannedError);
    await expect(plan2(1000, [matt, matt])).rejects.toThrow(/different/);
    await expect(plan2(1000, [matt, 999999])).rejects.toThrow(/from the list/);
    expect(await fetchActivePlannedId(db)).toBeNull();
  });

  it("allows only one planned game at a time, in the database too", async () => {
    const id = await plan2();
    await expect(plan2()).rejects.toThrow(/already planned/);
    await expect(
      db.insert(schema.plannedGames).values({ scheduledOn: DATE, handbookYear: "2025-26", draftId: "second" }),
    ).rejects.toThrow();
    await cancelPlannedGame(db, id, "league");
    expect(await plan2()).toBeGreaterThan(id);
  });

  it("saves players separately from lists, and shows them before any list", async () => {
    const id = await createPlannedGame(db, { scheduledOn: DATE, pointsLevel: 1000 }, "league");
    await expect(lockSeat(db, id, 1, { listText: LIST, cardIds: [] }, "league")).rejects.toThrow(/player first/);
    await setSeatPlayer(db, id, 1, matt, "league");
    await expect(setSeatPlayer(db, id, 2, matt, "league")).rejects.toThrow(/different/);
    await setSeatPlayer(db, id, 2, kurt, "league");
    const [summary] = (await fetchActivePlannedGames(db)).filter((g) => g.id === id);
    expect(summary).toMatchObject({ players: ["Matt", "Kurt"], lockedCount: 0 });
    await setSeatPlayer(db, id, 2, null, "league");
    expect((await fetchPlannedGame(db, id))!.seats[1].playerId).toBeNull();
  });

  it("hides every list until both are locked, then shows both", async () => {
    const id = await plan2();
    const { seatId, token } = await lockSeat(db, id, 1, { listText: LIST, cardIds: [] }, "league");
    const stored = (await fetchPlannedGame(db, id))!;
    expect(stored.seats[0].lockTokenHash).toBe(hashToken(token));
    expect(stored.seats[0].lockTokenHash).not.toBe(token);

    const half = plannedGameView(stored, new Map([[seatId, token]]));
    expect(half).toMatchObject({ revealed: false, lockedCount: 1 });
    expect(half.seats[0]).toMatchObject({ player: "Matt", locked: true, mine: true, revealed: null });
    expect(JSON.stringify(half)).not.toContain("Radukar");
    expect(JSON.stringify(half)).not.toContain("Soulblight");
    expect(plannedGameView(stored, new Map()).seats[0].mine).toBe(false);

    await lockSeat(db, id, 2, { listText: LIST, cardIds: [] }, "league");
    const full = plannedGameView((await fetchPlannedGame(db, id))!, new Map());
    expect(full.revealed).toBe(true);
    expect(full.seats.every((s) => s.revealed?.listText.includes("Radukar"))).toBe(true);
    expect(full.seats[0].revealed!.cardIds).toEqual([card("Intercept and Recover"), card("Master the Paths")]);
  });

  it("lets one phone lock both lists, holding a token for each", async () => {
    const id = await plan2();
    const first = await lockSeat(db, id, 1, { listText: LIST, cardIds: [] }, "league");
    const second = await lockSeat(db, id, 2, { listText: LIST, cardIds: [] }, "league");
    const view = plannedGameView(
      (await fetchPlannedGame(db, id))!,
      new Map([[first.seatId, first.token], [second.seatId, second.token]]),
    );
    expect(view.revealed).toBe(true);
    expect(view.seats.every((seat) => seat.mine)).toBe(true);
  });

  it("never writes a list to the audit log", async () => {
    const id = await plan2();
    await lockSeat(db, id, 1, { listText: LIST, cardIds: [] }, "league");
    const log = await db.select().from(schema.auditLog).where(eq(schema.auditLog.entity, `planned_game:${id}`));
    expect(log.map((r) => r.action)).toEqual(["plan_game", "lock_list"]);
    expect(JSON.stringify(log)).not.toContain("Radukar");
  });

  it("lets only the locking phone unlock, keeping the player, and only before the reveal", async () => {
    const id = await plan2();
    const { token } = await lockSeat(db, id, 1, { listText: LIST, cardIds: [] }, "league");
    await expect(unlockSeat(db, id, 1, "someone-else", "league")).rejects.toThrow(/Only the phone/);
    await expect(unlockSeat(db, id, 1, undefined, "league")).rejects.toThrow(/Only the phone/);
    await expect(setSeatPlayer(db, id, 1, kurt, "league")).rejects.toThrow(/Unlock/);
    await unlockSeat(db, id, 1, token, "league");
    expect((await fetchPlannedGame(db, id))!.seats[0]).toMatchObject({ lockedAt: null, listText: null, playerId: matt });

    const a = await lockSeat(db, id, 1, { listText: LIST, cardIds: [] }, "league");
    await lockSeat(db, id, 2, { listText: LIST, cardIds: [] }, "league");
    await expect(unlockSeat(db, id, 1, a.token, "league")).rejects.toThrow(/only an admin/);
    expect(tokenMatches(a.token, (await fetchPlannedGame(db, id))!.seats[0].lockTokenHash)).toBe(true);
  });

  it("refuses a bad list and a second lock", async () => {
    const id = await plan2();
    await lockSeat(db, id, 1, { listText: LIST, cardIds: [] }, "league");
    await expect(lockSeat(db, id, 2, { listText: NO_CARDS, cardIds: [] }, "league")).rejects.toThrow(/Pick them/);
    await expect(lockSeat(db, id, 1, { listText: LIST, cardIds: [] }, "league")).rejects.toThrow(/already locked/);
    expect((await checkPlannedList(db, id, NO_CARDS, [])).needsCards).toBe(true);
  });

  it("changes date and points only while no list is locked", async () => {
    const id = await plan2(2000);
    await updatePlannedDetails(db, id, { scheduledOn: "2026-08-01", pointsLevel: 1000 }, "league");
    expect((await fetchPlannedGame(db, id))!).toMatchObject({ scheduledOn: "2026-08-01", pointsLevel: 1000, handbookYear: "2026-27" });
    await updatePlannedDetails(db, id, { scheduledOn: DATE, pointsLevel: 1000 }, "league");
    await lockSeat(db, id, 1, { listText: LIST, cardIds: [] }, "league");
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
    const id = await plan2();
    await expect(confirmPlannedGame(db, id, plan("Roiling Roots"), "league")).rejects.toThrow(/Both lists/);
    await lockBoth(id);
    await expect(confirmPlannedGame(db, id, plan("Seize the Embers"), "league")).rejects.toThrow(/2025-26 handbook/);
    await confirmPlannedGame(db, id, plan("Roiling Roots"), "league");
    expect((await fetchPlannedGame(db, id))!).toMatchObject({ status: "confirmed", battleplan: "Roiling Roots" });
  });

  it("records a scored game in the stats, once, with lists and units", async () => {
    const id = await plan2();
    await lockBoth(id);
    await expect(completePlannedGame(db, id, scores(60, 40), noScores(), "league")).rejects.toThrow(/Confirm the game/);
    await confirmPlannedGame(db, id, plan("Roiling Roots"), "league");
    const before = (await fetchGames(db, "aos")).length;
    const gameId = await completePlannedGame(db, id, scores(60, 40), noScores(), "league");
    expect(await completePlannedGame(db, id, scores(60, 40), noScores(), "league")).toBe(gameId);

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
    expect(await fetchActivePlannedId(db)).toBeNull();
    expect((await fetchUncheckedPlannedGames(db)).map((g) => g.id)).toContain(gameId);
  });

  it("saves scores during the game once confirmed, putting Command Points back to 4 when the round moves on", async () => {
    const id = await plan2();
    await lockBoth(id);
    await expect(savePlannedProgress(db, id, progress([6], []), noScores(), "league")).rejects.toThrow(/can't be changed/);
    await confirmPlannedGame(db, id, plan("Roiling Roots"), "league");

    await setPlannedTrackers(db, id, 1, { command_points: 1 }, "league");
    await setPlannedTrackers(db, id, 2, { command_points: 3 }, "league");
    await savePlannedProgress(db, id, progress([6], []), noScores(), "league");
    let row = (await fetchPlannedGame(db, id))!;
    expect(battleRound(plannedProgress(row))).toEqual({ complete: false, round: 1, half: "bottom" });
    expect(row.seats.map((s) => s.trackers.command_points)).toEqual([1, 3]);

    // Kurt scores 0, which completes the round.
    await savePlannedProgress(db, id, progress([6], [0]), progress([6], []), "league");
    row = (await fetchPlannedGame(db, id))!;
    expect(row.seats[1].rounds[0].objectives).toBe(0);
    expect(battleRound(plannedProgress(row))).toEqual({ complete: false, round: 2, half: "top" });
    expect(row.seats.map((s) => s.trackers.command_points)).toEqual([4, 4]);

    await expect(savePlannedProgress(db, id, { ...progress([6], [0]), firstPlayerId: 999999 }, progress([6], [0]), "league")).rejects.toThrow(/first player/);
    const audits = await db.select().from(schema.auditLog).where(eq(schema.auditLog.entity, `planned_game:${id}`));
    const saves = audits.filter((a) => a.action === "save_planned_progress");
    expect(saves.map((a) => (a.after as { round: string }).round)).toEqual(["Battle round 1 · Bottom", "Battle round 2 · Top"]);
    expect(JSON.stringify(audits)).not.toContain("Radukar");
  });

  const confirmed = async () => {
    const id = await plan2();
    await lockBoth(id);
    await confirmPlannedGame(db, id, plan("Roiling Roots"), "league");
    return id;
  };

  it("keeps both players' scores when two phones save from the same starting point", async () => {
    const id = await confirmed();
    await savePlannedProgress(db, id, progress([6], []), noScores(), "league");
    // This phone opened its scores before Matt's were saved.
    const saved = await savePlannedProgress(db, id, progress([], [4]), noScores(), "league");
    const row = (await fetchPlannedGame(db, id))!;
    expect(row.seats.map((s) => s.rounds[0].objectives)).toEqual([6, 4]);
    expect(saved.seats.map((s) => s.rounds[0].objectives)).toEqual([6, 4]);
    expect(battleRound(plannedProgress(row))).toMatchObject({ round: 2, half: "top" });
  });

  it("refuses scores from a phone still using the old way of scoring", async () => {
    const id = await confirmed();
    await savePlannedProgress(db, id, { ...noScores(), scoring: "totals" }, noScores(), "league");
    await expect(savePlannedProgress(db, id, progress([6], []), noScores(), "league")).rejects.toThrow(/how this game is scored/);
  });

  it("starts a round's counters once, not again when an old round is corrected", async () => {
    const id = await confirmed();
    const command = async () => (await fetchPlannedGame(db, id))!.seats.map((s) => s.trackers.command_points);
    await savePlannedProgress(db, id, progress([6], [4]), noScores(), "league");
    expect(await command()).toEqual([4, 4]);
    await setPlannedTrackers(db, id, 1, { command_points: 1 }, "league");
    await setPlannedTrackers(db, id, 2, { command_points: 2 }, "league");
    await savePlannedProgress(db, id, progress([], [4]), progress([6], [4]), "league");
    await savePlannedProgress(db, id, progress([7], [4]), progress([], [4]), "league");
    expect(await command()).toEqual([1, 2]);
    // The next round still starts them.
    await savePlannedProgress(db, id, progress([7, 1], [4, 1]), progress([7], [4]), "league");
    expect(await command()).toEqual([4, 4]);
    expect((await fetchPlannedGame(db, id))!.highestRound).toBe(3);
    await clearPlannedLists(db, id, "admin");
    expect((await fetchPlannedGame(db, id))!.highestRound).toBe(1);
  });

  it("doesn't restart counters for a game under way before the highest round was stored", async () => {
    const id = await confirmed();
    await savePlannedProgress(db, id, progress([6, 1], [4, 1]), noScores(), "league");
    await db.update(schema.plannedGames).set({ highestRound: 1 }).where(eq(schema.plannedGames.id, id));
    await setPlannedTrackers(db, id, 1, { command_points: 0 }, "league");
    await savePlannedProgress(db, id, progress([6, 2], [4, 1]), progress([6, 1], [4, 1]), "league");
    expect((await fetchPlannedGame(db, id))!.seats[0].trackers.command_points).toBe(0);
  });

  it("won't record a game while another phone's scores haven't been seen", async () => {
    const id = await confirmed();
    await savePlannedProgress(db, id, progress([6], []), noScores(), "league");
    await expect(completePlannedGame(db, id, scores(60, 40), noScores(), "league")).rejects.toThrow(PlannedConflictError);
    expect((await fetchPlannedGame(db, id))!.status).toBe("confirmed");
    expect(await completePlannedGame(db, id, scores(60, 40), progress([6], []), "league")).toBeGreaterThan(0);
  });

  it("locks with the phone's own token, and a retry of the same lock succeeds", async () => {
    const id = await plan2();
    const token = newLockToken();
    const entry = { listText: LIST, cardIds: [], token };
    const first = await lockSeat(db, id, 1, entry, "league");
    expect(first.token).toBe(token);
    expect(await lockSeat(db, id, 1, entry, "league")).toEqual(first);
    // Another phone, another list, or no token is still refused.
    await expect(lockSeat(db, id, 1, { ...entry, token: newLockToken() }, "league")).rejects.toThrow(/already locked/);
    await expect(lockSeat(db, id, 1, { ...entry, listText: SPACED }, "league")).rejects.toThrow(/already locked/);
    await expect(lockSeat(db, id, 1, { listText: LIST, cardIds: [] }, "league")).rejects.toThrow(/already locked/);
    await unlockSeat(db, id, 1, token, "league");
    // A value that isn't one of our tokens is replaced.
    expect((await lockSeat(db, id, 1, { ...entry, token: "x" }, "league")).token).not.toBe("x");
  });

  it("keeps counters within their limits, only for the game's handbook, from the reveal", async () => {
    const id = await plan2();
    await expect(setPlannedTrackers(db, id, 1, { command_points: 2 }, "league")).rejects.toThrow(/locked first/);
    await lockBoth(id);
    // A 960-point list in a 1000-point game has 40 spare, so it starts on 4.
    const start = plannedGameView((await fetchPlannedGame(db, id))!, new Map());
    expect(start.progress?.seats.map((s) => s.trackers)).toEqual([{ command_points: 4 }, { command_points: 4 }]);
    expect(await setPlannedTrackers(db, id, 1, { fury_level: 3 }, "league")).toEqual({ command_points: 4 });
    expect(await setPlannedTrackers(db, id, 1, { command_points: 9, fury_level: 3 }, "league")).toEqual({ command_points: 5 });
    expect(await setPlannedTrackers(db, id, 2, { command_points: -2 }, "league")).toEqual({ command_points: 0 });
    // Before the reveal nothing is shown, after it the counters are.
    const view = plannedGameView((await fetchPlannedGame(db, id))!, new Map());
    expect(view.progress?.seats.map((s) => s.trackers)).toEqual([{ command_points: 5 }, { command_points: 0 }]);
    await clearPlannedLists(db, id, "admin");
    const cleared = (await fetchPlannedGame(db, id))!;
    expect(cleared.seats.every((s) => Object.keys(s.trackers).length === 0 && s.rounds.every((r) => r.objectives === null))).toBe(true);
    expect(plannedGameView(cleared, new Map()).progress).toBeNull();
  });

  it("starts Command Points at 5 when a list leaves 50 points or more spare", async () => {
    const id = await plan2(2000);
    await lockSeat(db, id, 1, { listText: LIST.replace("960/1000", "960/2000"), cardIds: [] }, "league");
    await lockSeat(db, id, 2, { listText: LIST.replace("960/1000", "1960/2000").replace("Vengorian Lord (220)", "Vengorian Lord (1220)"), cardIds: [] }, "league");
    const view = plannedGameView((await fetchPlannedGame(db, id))!, new Map());
    expect(view.progress?.seats.map((s) => s.trackers.command_points)).toEqual([5, 4]);
  });

  it("cancels, and an admin can clear the lists and players keeping only the date", async () => {
    const cancelled = await plan2();
    await cancelPlannedGame(db, cancelled, "league");
    await expect(lockSeat(db, cancelled, 1, { listText: LIST, cardIds: [] }, "league")).rejects.toThrow(/cancelled/);

    const id = await plan2();
    await lockBoth(id);
    await confirmPlannedGame(db, id, plan("Roiling Roots"), "league");
    await clearPlannedLists(db, id, "admin");
    const row = (await fetchPlannedGame(db, id))!;
    expect(row).toMatchObject({ scheduledOn: DATE, pointsLevel: 2000, status: "open", battleplanId: null });
    expect(row.seats.every((s) => s.lockedAt === null && s.playerId === null && s.listText === null && s.lockTokenHash === null)).toBe(true);
    await setSeatPlayer(db, id, 1, kurt, "league");
    const relocked = await lockSeat(db, id, 1, { listText: LIST.replace("960/1000", "960/2000"), cardIds: [] }, "league");
    expect(relocked.token).toBeTruthy();
  });

  it("never stores a list in the lists table before the game is scored", async () => {
    const id = await plan2();
    const before = (await db.select().from(schema.lists)).length;
    await lockBoth(id);
    expect(await db.select().from(schema.lists)).toHaveLength(before);
    expect(await db.select().from(schema.games).where(like(schema.games.sourceKey, `planned:${id}`))).toHaveLength(0);
  });
});

describe("sharing a revealed game", () => {
  const details = {
    scheduledOn: "2026-01-15",
    pointsLevel: 2000,
    handbookYear: "2025-26",
    battleplan: null,
    seats: [
      { player: "Matt", faction: "Soulblight Gravelords", cards: ["Intercept and Recover", "Master the Paths"], listText: LIST },
      { player: "Kurt", faction: "Skaven", cards: [], listText: "Kurt's list" },
    ],
  };

  it("includes the game, the battleplan or that it isn't chosen, and both lists with tactics", () => {
    const text = plannedShareText(details, "https://example.test/aos/upcoming/3");
    expect(text).toMatch(
      /^\*Matt v Kurt\*\n15 Jan 2026 · 2000 points · General's Handbook 2025-26\nBattleplan: not chosen yet\nhttps:\/\/example\.test\/aos\/upcoming\/3/,
    );
    expect(text).toContain("*Matt* (Soulblight Gravelords)\nBattle tactics: Intercept and Recover, Master the Paths");
    expect(text).toContain("Radukar the Beast (250)");
    expect(text).toContain("*Kurt* (Skaven)\nBattle tactics: not recorded\n\nKurt's list");
    expect(plannedShareText({ ...details, battleplan: "Roiling Roots" }, "u")).toContain("Battleplan: Roiling Roots");
  });

  it("links to WhatsApp with the message encoded", () => {
    expect(whatsAppHref("a b & c")).toBe("https://wa.me/?text=a%20b%20%26%20c");
  });
});
