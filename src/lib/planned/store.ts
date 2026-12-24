import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { POINTS_LEVELS, emptyRounds, isRealDate, type GameInput, type RoundInput, type ScoringMode } from "../admin/game-input";
import { AdminInputError, saveGame } from "../admin/game-store";
import { parseList } from "../list-parser";
import { fetchReferenceOptions } from "../reference/queries";
import { defaultHandbookYear } from "../reference/resolve";
import { battleRound, cleanTrackers, describeRound, mergeProgress, roundNumber, roundStartTrackers, sameScores, type PlannedProgress } from "./progress";
import { checkSeatList, type SeatCheck } from "./seat-check";
import { gameTrackers } from "./trackers";
import {
  hashToken,
  isActive,
  isLockToken,
  isRevealed,
  newLockToken,
  seatTrackers,
  tokenMatches,
  type PlannedGameRow,
  type PlannedStatus,
} from "./view";

const { auditLog, battleplans, factions, gamePlayers, games, plannedGameSeats, plannedGames, players } = schema;

export const DEFAULT_POINTS = 2000;
export const MAX_PLAYER_NAME = 40;

/** A reason a planned-game change can't happen, worded for the person trying it. */
export class PlannedError extends Error {}

/** Another device saved different scores since this one last loaded them. */
export class PlannedConflictError extends PlannedError {}

const SCORING_CHANGED = "Another phone changed how this game is scored. Reload the page, then enter your scores again.";

type Tx = Parameters<Parameters<AppDb["transaction"]>[0]>[0];

const audit = (tx: Tx | AppDb, who: string, action: string, id: number, after: unknown = null, before: unknown = null) =>
  tx.insert(auditLog).values({ who, action, entity: `planned_game:${id}`, before, after });

async function loadRow(db: Tx | AppDb, id: number, lock = false): Promise<PlannedGameRow | null> {
  const query = db
    .select({
      id: plannedGames.id,
      scheduledOn: plannedGames.scheduledOn,
      pointsLevel: plannedGames.pointsLevel,
      handbookYear: plannedGames.handbookYear,
      battleplanId: plannedGames.battleplanId,
      battleplan: battleplans.name,
      status: plannedGames.status,
      gameId: plannedGames.gameId,
      draftId: plannedGames.draftId,
      scoring: plannedGames.scoring,
      firstPlayerId: plannedGames.firstPlayerId,
      highestRound: plannedGames.highestRound,
    })
    .from(plannedGames)
    .leftJoin(battleplans, eq(plannedGames.battleplanId, battleplans.id))
    .where(eq(plannedGames.id, id));
  const [game] = lock ? await query.for("update", { of: plannedGames }) : await query;
  if (!game) return null;
  const seats = await db
    .select({
      id: plannedGameSeats.id,
      seat: plannedGameSeats.seat,
      playerId: plannedGameSeats.playerId,
      player: players.name,
      factionId: plannedGameSeats.factionId,
      faction: factions.name,
      listText: plannedGameSeats.listText,
      tacticCard1Id: plannedGameSeats.tacticCard1Id,
      tacticCard2Id: plannedGameSeats.tacticCard2Id,
      lockTokenHash: plannedGameSeats.lockTokenHash,
      lockedAt: plannedGameSeats.lockedAt,
      rounds: plannedGameSeats.rounds,
      tacticsScored: plannedGameSeats.tacticsScored,
      trackers: plannedGameSeats.trackers,
    })
    .from(plannedGameSeats)
    .leftJoin(players, eq(plannedGameSeats.playerId, players.id))
    .leftJoin(factions, eq(plannedGameSeats.factionId, factions.id))
    .where(eq(plannedGameSeats.plannedGameId, id))
    .orderBy(asc(plannedGameSeats.seat));
  return { ...game, status: game.status as PlannedStatus, scoring: game.scoring as ScoringMode, seats };
}

/** The whole row, list text included. Pages must pass it through `plannedGameView`. */
export const fetchPlannedGame = (db: AppDb, id: number) => loadRow(db, id);

export interface PlannedSummary {
  id: number;
  scheduledOn: string;
  pointsLevel: number;
  status: PlannedStatus;
  players: (string | null)[];
  lockedCount: number;
}

/** Open and confirmed planned games, soonest first, without any list. For the home banner. */
export async function fetchActivePlannedGames(db: AppDb): Promise<PlannedSummary[]> {
  const rows = await db
    .select({
      id: plannedGames.id,
      scheduledOn: plannedGames.scheduledOn,
      pointsLevel: plannedGames.pointsLevel,
      status: plannedGames.status,
      seat: plannedGameSeats.seat,
      player: players.name,
      lockedAt: plannedGameSeats.lockedAt,
    })
    .from(plannedGames)
    .innerJoin(plannedGameSeats, eq(plannedGameSeats.plannedGameId, plannedGames.id))
    .leftJoin(players, eq(plannedGameSeats.playerId, players.id))
    .where(inArray(plannedGames.status, ["open", "confirmed"]))
    .orderBy(asc(plannedGames.scheduledOn), asc(plannedGames.id), asc(plannedGameSeats.seat));
  const byId = new Map<number, PlannedSummary>();
  for (const row of rows) {
    const summary = byId.get(row.id) ?? {
      id: row.id,
      scheduledOn: row.scheduledOn,
      pointsLevel: row.pointsLevel,
      status: row.status as PlannedStatus,
      players: [],
      lockedCount: 0,
    };
    summary.players.push(row.player);
    if (row.lockedAt) summary.lockedCount++;
    byId.set(row.id, summary);
  }
  return [...byId.values()];
}

/** Every planned game for the admin, newest date first. */
export async function fetchPlannedGamesForAdmin(db: AppDb): Promise<PlannedSummary[]> {
  const ids = await db.select({ id: plannedGames.id }).from(plannedGames).orderBy(sql`${plannedGames.scheduledOn} desc`);
  const rows = await Promise.all(ids.map(({ id }) => loadRow(db, id)));
  return rows.flatMap((row) =>
    row
      ? [{
          id: row.id,
          scheduledOn: row.scheduledOn,
          pointsLevel: row.pointsLevel,
          status: row.status,
          players: row.seats.map((seat) => seat.player),
          lockedCount: row.seats.filter((seat) => seat.lockedAt).length,
        }]
      : [],
  );
}

/** League members, then anyone else with an Age of Sigmar or planned game, by name. */
export async function fetchPlannerPlayers(db: AppDb): Promise<{ id: number; name: string }[]> {
  const played = db
    .selectDistinct({ id: gamePlayers.playerId })
    .from(gamePlayers)
    .innerJoin(games, eq(gamePlayers.gameId, games.id))
    .where(eq(games.mode, "standard"));
  const planned = db.selectDistinct({ id: plannedGameSeats.playerId }).from(plannedGameSeats);
  const rows = await db
    .select({ id: players.id, name: players.name, member: players.isLeagueMember })
    .from(players)
    .where(
      and(
        eq(players.isStandIn, false),
        or(eq(players.isLeagueMember, true), inArray(players.id, played), inArray(players.id, planned)),
      ),
    );
  return rows
    .sort((a, b) => Number(b.member) - Number(a.member) || a.name.localeCompare(b.name))
    .map(({ id, name }) => ({ id, name }));
}

function checkDetails(scheduledOn: string, pointsLevel: number) {
  if (!isRealDate(scheduledOn)) throw new PlannedError("Choose a valid date.");
  if (!POINTS_LEVELS.includes(pointsLevel as 2000)) throw new PlannedError("Choose a valid points level.");
}

async function handbookFor(tx: Tx, scheduledOn: string): Promise<string> {
  const reference = await fetchReferenceOptions(tx);
  const year = defaultHandbookYear(scheduledOn, reference.handbooks);
  if (!year) throw new PlannedError("No General's Handbook is loaded yet.");
  return year;
}

/** The planned game still to be played or scored, if there is one. Only one can exist. */
export async function fetchActivePlannedId(db: Tx | AppDb): Promise<number | null> {
  const [row] = await db
    .select({ id: plannedGames.id })
    .from(plannedGames)
    .where(inArray(plannedGames.status, ["open", "confirmed"]));
  return row?.id ?? null;
}

async function checkPlayers(tx: Tx, playerIds: (number | null)[]) {
  const chosen = playerIds.filter((id): id is number => id !== null);
  if (chosen.length === 2 && chosen[0] === chosen[1]) throw new PlannedError("The two players must be different.");
  if (chosen.length === 0) return;
  const found = await tx.select({ id: players.id }).from(players).where(inArray(players.id, chosen));
  if (found.length !== new Set(chosen).size) throw new PlannedError("Choose a player from the list.");
}

export async function createPlannedGame(
  db: AppDb,
  details: { scheduledOn: string; pointsLevel: number; playerIds?: (number | null)[] },
  who: string,
): Promise<number> {
  const { scheduledOn, pointsLevel } = details;
  const playerIds = [details.playerIds?.[0] ?? null, details.playerIds?.[1] ?? null];
  checkDetails(scheduledOn, pointsLevel);
  return db.transaction(async (tx) => {
    // The unique index enforces this too; this gives a clear message.
    if ((await fetchActivePlannedId(tx)) !== null) {
      throw new PlannedError("A game is already planned. Play or cancel it before planning another.");
    }
    await checkPlayers(tx, playerIds);
    const handbookYear = await handbookFor(tx, scheduledOn);
    const [created] = await tx
      .insert(plannedGames)
      .values({ scheduledOn, pointsLevel, handbookYear, draftId: randomUUID() })
      .returning({ id: plannedGames.id });
    await tx
      .insert(plannedGameSeats)
      .values([1, 2].map((seat) => ({ plannedGameId: created.id, seat, playerId: playerIds[seat - 1] })));
    await audit(tx, who, "plan_game", created.id, { scheduledOn, pointsLevel, handbookYear, playerIds });
    return created.id;
  });
}

/** Saves who sits in a seat, without a list. Only while that seat's list isn't locked. */
export async function setSeatPlayer(db: AppDb, id: number, seatNumber: number, playerId: number | null, who: string): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await forChange(tx, id, ["open"]);
    const seat = row.seats.find((s) => s.seat === seatNumber);
    if (!seat) throw new PlannedError("That seat doesn't exist.");
    if (seat.lockedAt) throw new PlannedError("Unlock the list before changing the player.");
    const other = row.seats.find((s) => s.seat !== seatNumber);
    await checkPlayers(tx, [playerId, other?.playerId ?? null]);
    await tx.update(plannedGameSeats).set({ playerId }).where(eq(plannedGameSeats.id, seat.id));
    await tx.update(plannedGames).set({ updatedAt: new Date() }).where(eq(plannedGames.id, id));
    await audit(tx, who, "set_planned_player", id, { seat: seatNumber, playerId }, { playerId: seat.playerId });
  });
}

/** Loads and locks a planned game for a change, or explains why it can't change. */
async function forChange(tx: Tx, id: number, allowed: PlannedStatus[]): Promise<PlannedGameRow> {
  const row = await loadRow(tx, id, true);
  if (!row) throw new PlannedError("That planned game doesn't exist.");
  if (!allowed.includes(row.status)) {
    throw new PlannedError(
      row.status === "completed"
        ? "This game has already been scored."
        : row.status === "cancelled"
          ? "This game was cancelled."
          : "This game can't be changed at this stage.",
    );
  }
  return row;
}

/** The date and points, only while no list is locked. */
export async function updatePlannedDetails(
  db: AppDb,
  id: number,
  details: { scheduledOn: string; pointsLevel: number },
  who: string,
): Promise<void> {
  checkDetails(details.scheduledOn, details.pointsLevel);
  await db.transaction(async (tx) => {
    const row = await forChange(tx, id, ["open"]);
    if (row.seats.some((seat) => seat.lockedAt)) {
      throw new PlannedError("The date and points can't change once a list is locked.");
    }
    const handbookYear = await handbookFor(tx, details.scheduledOn);
    await tx
      .update(plannedGames)
      .set({ ...details, handbookYear, updatedAt: new Date() })
      .where(eq(plannedGames.id, id));
    await audit(tx, who, "update_planned_game", id, { ...details, handbookYear }, {
      scheduledOn: row.scheduledOn,
      pointsLevel: row.pointsLevel,
    });
  });
}

/** Adds a player by name, or returns the existing one if the name is already taken in any case. */
export async function addPlannerPlayer(db: AppDb, rawName: string, who: string): Promise<{ id: number; name: string; existing: boolean }> {
  const name = rawName.trim().replace(/\s+/g, " ");
  if (!name) throw new PlannedError("Enter a name.");
  if (name.length > MAX_PLAYER_NAME) throw new PlannedError(`Names can be up to ${MAX_PLAYER_NAME} characters.`);
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: players.id, name: players.name })
      .from(players)
      .where(sql`lower(${players.name}) = lower(${name})`);
    if (existing) return { ...existing, existing: true };
    const [created] = await tx.insert(players).values({ name }).returning({ id: players.id, name: players.name });
    await tx.insert(auditLog).values({ who, action: "add_player", entity: `player:${created.id}`, before: null, after: { name } });
    return { ...created, existing: false };
  });
}

/** Checks a list against a planned game without saving anything. */
export async function checkPlannedList(db: AppDb, id: number, text: string, chosenCards: number[]): Promise<SeatCheck> {
  const row = await loadRow(db, id);
  if (!row) throw new PlannedError("That planned game doesn't exist.");
  const reference = await fetchReferenceOptions(db);
  return checkSeatList(text, chosenCards, { handbookYear: row.handbookYear, pointsLevel: row.pointsLevel, reference });
}

/** A seat's id, for its cookie name. Null when there's no such seat. */
export async function fetchSeatId(db: AppDb, id: number, seatNumber: number): Promise<number | null> {
  const [row] = await db
    .select({ id: plannedGameSeats.id })
    .from(plannedGameSeats)
    .where(and(eq(plannedGameSeats.plannedGameId, id), eq(plannedGameSeats.seat, seatNumber)));
  return row?.id ?? null;
}

/**
 * Locks a list into a seat and returns the token for this phone's cookie. Only
 * a hash of the token is stored. `token` is the one the phone was given when it
 * checked the list, so it can still unlock if the reply to the lock is lost.
 * Locking the same list again with the same token succeeds, so a retry is safe.
 */
export async function lockSeat(
  db: AppDb,
  id: number,
  seatNumber: number,
  entry: { listText: string; cardIds: number[]; token?: string },
  who: string,
): Promise<{ seatId: number; token: string }> {
  return db.transaction(async (tx) => {
    const row = await forChange(tx, id, ["open"]);
    const seat = row.seats.find((s) => s.seat === seatNumber);
    if (!seat) throw new PlannedError("That seat doesn't exist.");
    if (seat.lockedAt) {
      if (entry.token && tokenMatches(entry.token, seat.lockTokenHash) && seat.listText === entry.listText) {
        return { seatId: seat.id, token: entry.token };
      }
      throw new PlannedError("That list is already locked.");
    }
    if (seat.playerId === null) throw new PlannedError("Choose the player first.");
    const player = { id: seat.playerId, name: seat.player };

    const reference = await fetchReferenceOptions(tx);
    const check = checkSeatList(entry.listText, entry.cardIds, {
      handbookYear: row.handbookYear,
      pointsLevel: row.pointsLevel,
      reference,
    });
    if (!check.ok) throw new PlannedError(check.problems.join(" "));
    const [faction] = await tx.select({ id: factions.id }).from(factions).where(eq(factions.name, check.faction!));
    if (!faction) throw new PlannedError(`The faction "${check.faction}" isn't recognised.`);

    const token = entry.token && isLockToken(entry.token) ? entry.token : newLockToken();
    await tx
      .update(plannedGameSeats)
      .set({
        factionId: faction.id,
        listText: entry.listText,
        tacticCard1Id: check.cardIds[0],
        tacticCard2Id: check.cardIds[1],
        lockTokenHash: hashToken(token),
        lockedAt: new Date(),
      })
      .where(eq(plannedGameSeats.id, seat.id));
    await tx.update(plannedGames).set({ updatedAt: new Date() }).where(eq(plannedGames.id, id));
    // The list itself is never written to the audit log, so it can't leak from there.
    await audit(tx, who, "lock_list", id, { seat: seatNumber, player: player.name });
    return { seatId: seat.id, token };
  });
}

/** Unlocks a seat for the phone that locked it, only before both lists are revealed. */
export async function unlockSeat(db: AppDb, id: number, seatNumber: number, token: string | undefined, who: string): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await forChange(tx, id, ["open"]);
    const seat = row.seats.find((s) => s.seat === seatNumber);
    if (!seat?.lockedAt) throw new PlannedError("That list isn't locked.");
    if (isRevealed(row)) throw new PlannedError("Both lists are revealed, so only an admin can change them now.");
    if (!tokenMatches(token, seat.lockTokenHash)) {
      throw new PlannedError("Only the phone that locked this list can unlock it.");
    }
    await clearSeat(tx, seat.id, false);
    await audit(tx, who, "unlock_list", id, { seat: seatNumber, player: seat.player });
  });
}

/** Empties a seat's list. Clearing for a fresh start also removes the player. */
const clearSeat = (tx: Tx, seatId: number, withPlayer = true) =>
  tx
    .update(plannedGameSeats)
    .set({
      ...(withPlayer ? { playerId: null } : {}),
      factionId: null,
      listText: null,
      tacticCard1Id: null,
      tacticCard2Id: null,
      lockTokenHash: null,
      lockedAt: null,
      ...emptySeatScores(),
    })
    .where(eq(plannedGameSeats.id, seatId));

/** A seat's saved scores and counters, emptied. */
const emptySeatScores = () => ({ rounds: emptyRounds(), tacticsScored: [], trackers: {} });

/** Chooses the battleplan and confirms the game, once both lists are revealed. */
export async function confirmPlannedGame(db: AppDb, id: number, battleplanId: number, who: string): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await forChange(tx, id, ["open", "confirmed"]);
    if (!isRevealed(row)) throw new PlannedError("Both lists need to be locked first.");
    const [plan] = await tx
      .select({ name: battleplans.name, handbookYear: battleplans.handbookYear })
      .from(battleplans)
      .where(eq(battleplans.id, battleplanId));
    if (!plan || plan.handbookYear !== row.handbookYear) {
      throw new PlannedError(`Choose a battleplan from the ${row.handbookYear} handbook.`);
    }
    await tx
      .update(plannedGames)
      .set({ battleplanId, status: "confirmed", updatedAt: new Date() })
      .where(eq(plannedGames.id, id));
    await audit(tx, who, "confirm_planned_game", id, { battleplan: plan.name }, row.battleplan ? { battleplan: row.battleplan } : null);
  });
}

export async function cancelPlannedGame(db: AppDb, id: number, who: string): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await forChange(tx, id, ["open", "confirmed"]);
    await tx.update(plannedGames).set({ status: "cancelled", updatedAt: new Date() }).where(eq(plannedGames.id, id));
    await audit(tx, who, "cancel_planned_game", id, { status: "cancelled" }, { status: row.status });
  });
}

/**
 * Admin only: empties both seats and the battleplan and resets points, keeping
 * the date, so the game can be planned again without cancelling it.
 */
export async function clearPlannedLists(db: AppDb, id: number, who: string): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await forChange(tx, id, ["open", "confirmed"]);
    for (const seat of row.seats) await clearSeat(tx, seat.id);
    await tx
      .update(plannedGames)
      .set({ battleplanId: null, pointsLevel: DEFAULT_POINTS, status: "open", scoring: "split", firstPlayerId: null, highestRound: 1, updatedAt: new Date() })
      .where(eq(plannedGames.id, id));
    await audit(tx, who, "clear_planned_lists", id, { status: "open", pointsLevel: DEFAULT_POINTS }, {
      status: row.status,
      pointsLevel: row.pointsLevel,
      players: row.seats.map((seat) => seat.player),
      battleplan: row.battleplan,
    });
  });
}

/**
 * Saves the scores entered so far, once the battleplan is confirmed, and returns
 * what is now saved. Only the rounds changed since `base` are written, so two
 * devices can score at once (`mergeProgress`). The first time the game reaches a
 * battle round, both players' counters start it (`roundStartTrackers`): Command
 * Points back to 4, Rage Dice to the Fury Level.
 */
export async function savePlannedProgress(
  db: AppDb,
  id: number,
  next: PlannedProgress,
  base: PlannedProgress,
  who: string,
): Promise<PlannedProgress> {
  return db.transaction(async (tx) => {
    const row = await forChange(tx, id, ["confirmed"]);
    const playerIds = row.seats.map((seat) => seat.playerId);
    const progress = mergeProgress(row, base, next);
    if (!progress) throw new PlannedError(SCORING_CHANGED);
    if (progress.firstPlayerId !== null && !playerIds.includes(progress.firstPlayerId)) {
      throw new PlannedError("The first player must be one of this game's players.");
    }
    const before = battleRound({ scoring: row.scoring, seats: row.seats });
    const after = battleRound(progress);
    const reached = Math.max(row.highestRound, roundNumber(before));
    const resetCommand = roundNumber(after) > reached;
    await tx
      .update(plannedGames)
      .set({ scoring: progress.scoring, firstPlayerId: progress.firstPlayerId, highestRound: Math.max(reached, roundNumber(after)), updatedAt: new Date() })
      .where(eq(plannedGames.id, id));
    for (const [index, seat] of row.seats.entries()) {
      const saved = progress.seats[index];
      await tx
        .update(plannedGameSeats)
        .set({
          rounds: saved.rounds,
          tacticsScored: saved.tacticsScored,
          ...(resetCommand ? { trackers: roundStartTrackers(gameTrackers(row.handbookYear), seatTrackers(row, seat)) } : {}),
        })
        .where(eq(plannedGameSeats.id, seat.id));
    }
    await audit(tx, who, "save_planned_progress", id, {
      round: describeRound(after),
      scoring: progress.scoring,
      ...(resetCommand ? { commandPointsReset: true } : {}),
    }, { round: describeRound(before) });
    return progress;
  });
}

/**
 * Sets one player's in-game counters, such as Command Points, from the reveal
 * until the game is scored. Values are kept within each counter's limits, and
 * counters the game's handbook doesn't have are dropped.
 */
export async function setPlannedTrackers(
  db: AppDb,
  id: number,
  seatNumber: number,
  values: Record<string, unknown>,
  who: string,
): Promise<Record<string, number>> {
  return db.transaction(async (tx) => {
    const row = await forChange(tx, id, ["open", "confirmed"]);
    if (!isRevealed(row)) throw new PlannedError("Both lists need to be locked first.");
    const seat = row.seats.find((s) => s.seat === seatNumber);
    if (!seat) throw new PlannedError("That seat doesn't exist.");
    const trackers = cleanTrackers(gameTrackers(row.handbookYear), { ...seatTrackers(row, seat), ...values });
    await tx.update(plannedGameSeats).set({ trackers }).where(eq(plannedGameSeats.id, seat.id));
    await audit(tx, who, "set_planned_trackers", id, { seat: seatNumber, trackers }, { seat: seatNumber, trackers: seat.trackers });
    return trackers;
  });
}

export interface PlannedScores {
  firstPlayerId: number | null;
  scoring: ScoringMode;
  /** In seat order. */
  seats: {
    rounds: RoundInput[];
    tacticsScored: { tactic: string; round: number }[];
    manualScore: number | null;
  }[];
}

/**
 * Records the scored game through the admin save path, so it gets lists, units
 * and first appearances like any other, and marks the planned game completed.
 * Scoring the same planned game twice returns the game it already created.
 * `base` is the saved scores the device last loaded. If another device has saved
 * different ones since, nothing is recorded until they've been checked.
 */
export async function completePlannedGame(
  db: AppDb,
  id: number,
  scores: PlannedScores,
  base: PlannedProgress,
  who: string,
): Promise<number> {
  return db.transaction(async (tx) => {
    const row = await loadRow(tx, id, true);
    if (!row) throw new PlannedError("That planned game doesn't exist.");
    if (row.status === "completed" && row.gameId !== null) return row.gameId;
    if (row.status !== "confirmed" || row.battleplanId === null) {
      throw new PlannedError("Confirm the game and its battleplan before entering scores.");
    }
    if (!sameScores(row, base)) {
      throw new PlannedConflictError("Another phone changed the scores. They're up to date here now, so check them and try again.");
    }
    if (scores.seats.length !== 2) throw new PlannedError("Enter scores for both players.");
    const input: GameInput = {
      draftId: row.draftId,
      playedOn: row.scheduledOn,
      mode: "standard",
      pointsLevel: row.pointsLevel,
      handbookYear: row.handbookYear,
      battleplanId: row.battleplanId,
      firstPlayerId: scores.firstPlayerId,
      scoring: scores.scoring,
      screenshots: [],
      notes: "",
      seats: row.seats.map((seat, index) => {
        const parsed = parseList(seat.listText ?? "");
        return {
          playerId: seat.playerId,
          factionId: seat.factionId,
          listMode: "text" as const,
          listId: null,
          listText: seat.listText ?? "",
          tacticCardIds: [seat.tacticCard1Id, seat.tacticCard2Id].filter((card): card is number => card !== null),
          // A mismatched total was shown as a warning when the list was locked.
          pointsOverride: parsed.ok && !parsed.pointsMatch,
          rounds: scores.seats[index].rounds,
          tacticsScored: scores.seats[index].tacticsScored,
          manualScore: scores.seats[index].manualScore,
        };
      }) as GameInput["seats"],
    };
    let gameId: number;
    try {
      gameId = await saveGame(tx as unknown as AppDb, { input, status: "confirmed", who, sourceKey: `planned:${id}` });
    } catch (error) {
      if (error instanceof AdminInputError) throw new PlannedError(error.messages.join(" "));
      throw error;
    }
    await tx.update(plannedGames).set({ status: "completed", gameId, updatedAt: new Date() }).where(eq(plannedGames.id, id));
    await audit(tx, who, "complete_planned_game", id, { gameId });
    return gameId;
  });
}

export { isActive };

export const CHECKED_ACTION = "check_planned_game";

/** Games recorded from a planned game that no admin has marked checked yet, newest first. */
export async function fetchUncheckedPlannedGames(db: AppDb): Promise<{ id: number; gameNumber: number | null; playedOn: string }[]> {
  const [recorded, checked] = await Promise.all([
    db
      .select({ id: games.id, gameNumber: games.gameNumber, playedOn: games.playedOn })
      .from(games)
      .where(and(sql`${games.sourceKey} like 'planned:%'`, sql`${games.deletedAt} is null`))
      .orderBy(sql`${games.playedOn} desc`, sql`${games.id} desc`),
    db.select({ entity: auditLog.entity }).from(auditLog).where(eq(auditLog.action, CHECKED_ACTION)),
  ]);
  const done = new Set(checked.map((row) => row.entity));
  return recorded.filter((game) => !done.has(`game:${game.id}`));
}

export async function markPlannedGameChecked(db: AppDb, gameId: number, who: string): Promise<void> {
  await db.insert(auditLog).values({ who, action: CHECKED_ACTION, entity: `game:${gameId}`, before: null, after: { checked: true } });
}
