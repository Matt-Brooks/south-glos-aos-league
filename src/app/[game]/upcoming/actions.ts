"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { withDb } from "@/db";
import { ROUND_NUMBERS, type RoundInput, type ScoringMode } from "@/lib/admin/game-input";
import { MAX_GUESSES, MAX_QUESTION_LENGTH, answerer, type AskAnswer } from "@/lib/ask";
import { loadLiveTable } from "@/lib/ask/context";
import { LeagueAccessError, enterLeagueCode, requireLeagueAccess, requireLeagueAsk, requireLeagueTrack, leagueAccess } from "@/lib/league-access";
import type { SeatCheck } from "@/lib/planned/seat-check";
import {
  PlannedConflictError,
  PlannedError,
  addPlannerPlayer,
  cancelPlannedGame,
  checkPlannedList,
  completePlannedGame,
  confirmPlannedGame,
  createPlannedGame,
  fetchPlannedGame,
  fetchSeatId,
  lockSeat,
  savePlannedProgress,
  setPlannedTrackers,
  setSeatPlayer,
  unlockSeat,
  updatePlannedDetails,
  type PlannedScores,
} from "@/lib/planned/store";
import type { PlannedProgress } from "@/lib/planned/progress";
import { isLockToken, newLockToken, plannedGameView, seatCookie, type PlannedProgressView } from "@/lib/planned/view";
import { refreshPublicData } from "@/lib/public-data";

export type PlannedResult<T = object> = ({ ok: true } & T) | {
  ok: false;
  error: string;
  needsCode?: boolean;
  /** Another device saved different scores, so load them before trying again. */
  conflict?: boolean;
};

const WHO = "league";
const SEAT_COOKIE_DAYS = 120;

const positive = (value: unknown) => (typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null);
const text = (value: unknown, max: number) => (typeof value === "string" && value.length <= max ? value : null);
const cardIds = (value: unknown) =>
  Array.isArray(value) && value.length <= 2 && value.every((id) => positive(id) !== null) ? (value as number[]) : null;

/** Runs a change with the league code, turning expected failures into a message. */
async function guarded<T extends object>(work: () => Promise<T>, plannedId?: number): Promise<PlannedResult<T>> {
  try {
    await requireLeagueAccess();
    const result = await work();
    refreshPublicData();
    if (plannedId) revalidatePath(`/aos/upcoming/${plannedId}`);
    return { ok: true, ...result };
  } catch (error) {
    if (error instanceof LeagueAccessError) {
      const access = await leagueAccess();
      return { ok: false, error: error.message, needsCode: access === "none" };
    }
    if (error instanceof PlannedConflictError) return { ok: false, error: error.message, conflict: true };
    if (error instanceof PlannedError) return { ok: false, error: error.message };
    console.error(error instanceof Error ? error.message : "Planned game change failed");
    return { ok: false, error: "That didn't save. Try again." };
  }
}

export async function enterLeagueCodeAction(code: unknown): Promise<PlannedResult> {
  const value = text(code, 200);
  if (value === null) return { ok: false, error: "Enter the code." };
  return enterLeagueCode(value);
}

const playerOrNull = (value: unknown) => (value === null ? null : positive(value));

export async function createPlannedGameAction(
  scheduledOn: unknown,
  pointsLevel: unknown,
  playerIds: unknown,
): Promise<PlannedResult<{ id: number }>> {
  const date = text(scheduledOn, 10);
  const points = positive(pointsLevel);
  if (!date || !points) return { ok: false, error: "Choose a date and points level." };
  const chosen = Array.isArray(playerIds) && playerIds.length === 2 ? playerIds.map(playerOrNull) : null;
  if (!chosen || chosen.some((id, index) => id === null && (playerIds as unknown[])[index] !== null)) {
    return { ok: false, error: "Choose the players from the list." };
  }
  return guarded(async () => ({
    id: await withDb((db) => createPlannedGame(db, { scheduledOn: date, pointsLevel: points, playerIds: chosen }, WHO)),
  }));
}

/** Saves who plays in a seat, separately from their list. */
export async function setSeatPlayerAction(id: unknown, seat: unknown, playerId: unknown): Promise<PlannedResult> {
  const plannedId = positive(id);
  const seatNumber = seat === 1 || seat === 2 ? seat : null;
  const player = playerOrNull(playerId);
  if (!plannedId || !seatNumber || (player === null && playerId !== null)) return { ok: false, error: "Choose a player." };
  return guarded(async () => {
    await withDb((db) => setSeatPlayer(db, plannedId, seatNumber, player, WHO));
    return {};
  }, plannedId);
}

export async function updatePlannedDetailsAction(id: unknown, scheduledOn: unknown, pointsLevel: unknown): Promise<PlannedResult> {
  const plannedId = positive(id);
  const date = text(scheduledOn, 10);
  const points = positive(pointsLevel);
  if (!plannedId || !date || !points) return { ok: false, error: "Choose a date and points level." };
  return guarded(async () => {
    await withDb((db) => updatePlannedDetails(db, plannedId, { scheduledOn: date, pointsLevel: points }, WHO));
    return {};
  }, plannedId);
}

export async function addPlayerAction(name: unknown): Promise<PlannedResult<{ player: { id: number; name: string } }>> {
  const value = text(name, 200);
  if (value === null) return { ok: false, error: "Enter a name." };
  return guarded(async () => {
    const { id, name: saved } = await withDb((db) => addPlannerPlayer(db, value, WHO));
    return { player: { id, name: saved } };
  });
}

/** Only this phone holds the token, so only it can unlock the list. */
async function setSeatToken(seatId: number, token: string): Promise<void> {
  (await cookies()).set(seatCookie(seatId), token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SEAT_COOKIE_DAYS * 24 * 60 * 60,
  });
}

/** This phone's token for a seat, if it has one. */
async function seatToken(seatId: number | null): Promise<string | undefined> {
  const token = seatId === null ? undefined : (await cookies()).get(seatCookie(seatId))?.value;
  return token && isLockToken(token) ? token : undefined;
}

/**
 * Checks a list without saving it. Needs the code, like locking. A list that
 * passes gives the phone its unlock token now, so if the reply to the lock is
 * lost on the way, the phone can still unlock.
 */
export async function checkListAction(
  id: unknown,
  seat: unknown,
  listText: unknown,
  cards: unknown,
): Promise<PlannedResult<{ check: SeatCheck }>> {
  const plannedId = positive(id);
  const seatNumber = seat === 1 || seat === 2 ? seat : null;
  const value = text(listText, 20_000);
  const chosen = cardIds(cards);
  if (!plannedId || !seatNumber || value === null || !chosen) return { ok: false, error: "That list couldn't be checked." };
  try {
    await requireLeagueAccess();
    const check = await withDb((db) => checkPlannedList(db, plannedId, value, chosen));
    if (check.ok) {
      const seatId = await withDb((db) => fetchSeatId(db, plannedId, seatNumber));
      if (seatId !== null && !(await seatToken(seatId))) await setSeatToken(seatId, newLockToken());
    }
    return { ok: true, check };
  } catch (error) {
    if (error instanceof LeagueAccessError) return { ok: false, error: error.message, needsCode: (await leagueAccess()) === "none" };
    if (error instanceof PlannedError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function lockSeatAction(id: unknown, seat: unknown, listText: unknown, cards: unknown): Promise<PlannedResult> {
  const plannedId = positive(id);
  const seatNumber = seat === 1 || seat === 2 ? seat : null;
  const value = text(listText, 20_000);
  const chosen = cardIds(cards);
  if (!plannedId || !seatNumber || value === null || !chosen) return { ok: false, error: "That list couldn't be locked." };
  return guarded(async () => {
    const held = await seatToken(await withDb((db) => fetchSeatId(db, plannedId, seatNumber)));
    const { seatId, token } = await withDb((db) =>
      lockSeat(db, plannedId, seatNumber, { listText: value, cardIds: chosen, token: held }, WHO),
    );
    await setSeatToken(seatId, token);
    return {};
  }, plannedId);
}

export async function unlockSeatAction(id: unknown, seat: unknown, seatId: unknown): Promise<PlannedResult> {
  const plannedId = positive(id);
  const seatNumber = seat === 1 || seat === 2 ? seat : null;
  const cookieSeat = positive(seatId);
  if (!plannedId || !seatNumber || !cookieSeat) return { ok: false, error: "That list couldn't be unlocked." };
  return guarded(async () => {
    const store = await cookies();
    await withDb((db) => unlockSeat(db, plannedId, seatNumber, store.get(seatCookie(cookieSeat))?.value, WHO));
    store.delete(seatCookie(cookieSeat));
    return {};
  }, plannedId);
}

export async function confirmPlannedAction(id: unknown, battleplanId: unknown): Promise<PlannedResult> {
  const plannedId = positive(id);
  const plan = positive(battleplanId);
  if (!plannedId) return { ok: false, error: "That game couldn't be confirmed." };
  if (!plan) return { ok: false, error: "Choose a battleplan." };
  return guarded(async () => {
    await withDb((db) => confirmPlannedGame(db, plannedId, plan, WHO));
    return {};
  }, plannedId);
}

export async function cancelPlannedAction(id: unknown): Promise<PlannedResult> {
  const plannedId = positive(id);
  if (!plannedId) return { ok: false, error: "That game couldn't be cancelled." };
  return guarded(async () => {
    await withDb((db) => cancelPlannedGame(db, plannedId, WHO));
    return {};
  }, plannedId);
}

const SCORING: ScoringMode[] = ["split", "totals", "manual"];
const vp = (value: unknown) => (value === null ? null : typeof value === "number" && Number.isInteger(value) ? value : undefined);

/** Rebuilds untrusted scores, keeping only known fields. */
function parseScores(raw: unknown): PlannedScores | null {
  const input = raw as Record<string, unknown>;
  if (!input || typeof input !== "object" || !Array.isArray(input.seats) || input.seats.length !== 2) return null;
  if (!SCORING.includes(input.scoring as ScoringMode)) return null;
  const first = input.firstPlayerId === null ? null : positive(input.firstPlayerId);
  if (first === null && input.firstPlayerId !== null) return null;
  const seats: PlannedScores["seats"] = [];
  for (const value of input.seats) {
    const seat = value as Record<string, unknown>;
    if (!seat || !Array.isArray(seat.rounds) || seat.rounds.length !== ROUND_NUMBERS.length) return null;
    const rounds: RoundInput[] = [];
    for (const cell of seat.rounds as Record<string, unknown>[]) {
      const [objectives, tactics, total] = [vp(cell?.objectives), vp(cell?.tactics), vp(cell?.total)];
      if (objectives === undefined || tactics === undefined || total === undefined) return null;
      rounds.push({ objectives, tactics, total });
    }
    if (!Array.isArray(seat.tacticsScored) || seat.tacticsScored.length > 25) return null;
    const tacticsScored = (seat.tacticsScored as Record<string, unknown>[]).map((t) => ({
      tactic: text(t?.tactic, 200),
      round: positive(t?.round),
    }));
    if (tacticsScored.some((t) => t.tactic === null || t.round === null || t.round > 5)) return null;
    const manualScore = vp(seat.manualScore);
    if (manualScore === undefined) return null;
    seats.push({ rounds, tacticsScored: tacticsScored as { tactic: string; round: number }[], manualScore });
  }
  return { firstPlayerId: first, scoring: input.scoring as ScoringMode, seats };
}

/** Scores a device can save during the game. Final scores only are entered at the end. */
function parseProgress(raw: unknown): PlannedProgress | null {
  const parsed = parseScores(raw);
  if (!parsed || parsed.scoring === "manual") return null;
  return {
    scoring: parsed.scoring,
    firstPlayerId: parsed.firstPlayerId,
    seats: parsed.seats.map((seat) => ({ rounds: seat.rounds, tacticsScored: seat.tacticsScored })) as PlannedProgress["seats"],
  };
}

/** Records the game. `base` is the saved scores this device last loaded. */
export async function completePlannedAction(id: unknown, scores: unknown, base: unknown): Promise<PlannedResult<{ gameId: number }>> {
  const plannedId = positive(id);
  const parsed = parseScores(scores);
  const from = parseProgress(base);
  if (!plannedId || !parsed || !from) return { ok: false, error: "Those scores couldn't be read." };
  const result = await guarded(async () => ({ gameId: await withDb((db) => completePlannedGame(db, plannedId, parsed, from, WHO)) }), plannedId);
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/**
 * Saves the scores entered so far, from in-game mode or the score page. `base`
 * is what the device started from, so only the rounds it changed are saved.
 */
export async function saveProgressAction(
  id: unknown,
  progress: unknown,
  base: unknown,
): Promise<PlannedResult<{ progress: PlannedProgress }>> {
  const plannedId = positive(id);
  const next = parseProgress(progress);
  const from = parseProgress(base);
  if (!plannedId || !next || !from) return { ok: false, error: "Those scores couldn't be read." };
  return guarded(
    async () => ({ progress: await withDb((db) => savePlannedProgress(db, plannedId, next, from, WHO)) }),
    plannedId,
  );
}

/** Sets one player's in-game counters. Values are absolute, so repeating a save is harmless. */
export async function setTrackersAction(
  id: unknown,
  seat: unknown,
  values: unknown,
): Promise<PlannedResult<{ trackers: Record<string, number> }>> {
  const plannedId = positive(id);
  const seatNumber = seat === 1 || seat === 2 ? seat : null;
  const raw = values && typeof values === "object" && !Array.isArray(values) ? (values as Record<string, unknown>) : null;
  if (!plannedId || !seatNumber || !raw || Object.keys(raw).length > 10) return { ok: false, error: "That change couldn't be read." };
  const clean = Object.fromEntries(Object.entries(raw).filter(([, value]) => typeof value === "number" && Number.isFinite(value)));
  try {
    await requireLeagueTrack();
    const trackers = await withDb((db) => setPlannedTrackers(db, plannedId, seatNumber, clean, WHO));
    refreshPublicData();
    return { ok: true, trackers };
  } catch (error) {
    if (error instanceof LeagueAccessError) {
      const access = await leagueAccess();
      return { ok: false, error: error.message, needsCode: access === "none" };
    }
    if (error instanceof PlannedError) return { ok: false, error: error.message };
    console.error("Counter change failed");
    return { ok: false, error: "That didn't save. Try again." };
  }
}

/**
 * The scores and counters saved so far, for in-game mode to stay in step with
 * other devices. Read-only, open like the page, and empty until the reveal.
 */
export async function liveProgressAction(id: unknown): Promise<PlannedResult<{ progress: PlannedProgressView; status: string }>> {
  const plannedId = positive(id);
  if (!plannedId) return { ok: false, error: "That game couldn't be found." };
  const row = await withDb((db) => fetchPlannedGame(db, plannedId));
  const view = row ? plannedGameView(row, new Map()) : null;
  if (!view?.progress) return { ok: false, error: "Both lists need to be locked first." };
  return { ok: true, progress: view.progress, status: view.status };
}

/**
 * Answers an in-game question from the units on a revealed table. It changes
 * nothing, so there's no audit row, and neither the question nor a list is logged.
 */
/** `question` is one question, or the speech recogniser's guesses at one (best first, up to `MAX_GUESSES`). */
export async function askTableAction(id: unknown, question: unknown): Promise<PlannedResult<{ answer: AskAnswer }>> {
  const plannedId = positive(id);
  const raw = typeof question === "string" ? [question] : Array.isArray(question) ? question : null;
  if (!plannedId || !raw || raw.length === 0 || raw.length > MAX_GUESSES || raw.some((item) => typeof item !== "string")) {
    return { ok: false, error: "That question couldn't be read." };
  }
  const guesses = [...new Set((raw as string[]).map((item) => item.trim()))];
  if (guesses.some((item) => item.length > MAX_QUESTION_LENGTH)) return { ok: false, error: "That question is too long." };
  const asked = guesses.filter(Boolean);
  try {
    await requireLeagueAsk();
    const live = await loadLiveTable(plannedId);
    if (!live) return { ok: false, error: "Both lists need to be locked first." };
    return { ok: true, answer: await answerer().answer(asked.length > 0 ? asked : [""], live.table) };
  } catch (error) {
    if (error instanceof LeagueAccessError) {
      const access = await leagueAccess();
      return { ok: false, error: error.message, needsCode: access === "none" };
    }
    console.error("In-game question failed");
    return { ok: false, error: "That didn't work. Try again." };
  }
}
