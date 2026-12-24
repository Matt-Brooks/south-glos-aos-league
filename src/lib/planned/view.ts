import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { RoundInput, ScoringMode } from "../admin/game-input";
import { parseList } from "../list-parser";
import { COMMAND_POINTS, startingCommandPoints } from "./progress";

export type PlannedStatus = "open" | "confirmed" | "completed" | "cancelled";

/** A seat as stored. `listText` is secret until both seats are locked. */
export interface PlannedSeatRow {
  id: number;
  seat: number;
  playerId: number | null;
  player: string | null;
  factionId: number | null;
  faction: string | null;
  listText: string | null;
  tacticCard1Id: number | null;
  tacticCard2Id: number | null;
  lockTokenHash: string | null;
  lockedAt: Date | null;
  rounds: RoundInput[];
  tacticsScored: { tactic: string; round: number }[];
  trackers: Record<string, number>;
}

export interface PlannedGameRow {
  id: number;
  scheduledOn: string;
  pointsLevel: number;
  handbookYear: string;
  battleplanId: number | null;
  battleplan: string | null;
  status: PlannedStatus;
  gameId: number | null;
  draftId: string;
  scoring: ScoringMode;
  firstPlayerId: number | null;
  highestRound: number;
  seats: PlannedSeatRow[];
}

/** Scores and counters saved during the game. Shown only once both lists are revealed. */
export interface PlannedProgressView {
  scoring: ScoringMode;
  firstPlayerId: number | null;
  seats: { rounds: RoundInput[]; tacticsScored: { tactic: string; round: number }[]; trackers: Record<string, number> }[];
}

/** What a page may see of a seat. */
export interface PlannedSeatView {
  id: number;
  seat: number;
  playerId: number | null;
  player: string | null;
  locked: boolean;
  /** This phone locked it, so it may unlock it. */
  mine: boolean;
  /** Only set once both seats are locked. */
  revealed: {
    faction: string | null;
    listText: string;
    cardIds: number[];
  } | null;
}

export interface PlannedGameView {
  id: number;
  scheduledOn: string;
  pointsLevel: number;
  handbookYear: string;
  battleplanId: number | null;
  battleplan: string | null;
  status: PlannedStatus;
  gameId: number | null;
  /** Both lists are locked, so both are shown. */
  revealed: boolean;
  lockedCount: number;
  seats: PlannedSeatView[];
  /** Null until both lists are revealed. */
  progress: PlannedProgressView | null;
}

export const seatCookie = (seatId: number) => `planned_seat_${seatId}`;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const newLockToken = () => randomBytes(32).toString("base64url");

/** Whether a cookie value has the shape of a token from `newLockToken`. */
export const isLockToken = (token: string) => /^[\w-]{43}$/.test(token);

export function tokenMatches(token: string | undefined, hash: string | null): boolean {
  if (!token || !hash) return false;
  const a = Buffer.from(hashToken(token));
  const b = Buffer.from(hash);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const isRevealed = (row: Pick<PlannedGameRow, "seats">) =>
  row.seats.length === 2 && row.seats.every((seat) => seat.lockedAt !== null);

/**
 * The only way a planned game reaches a page. Lists, factions and cards stay
 * out until both seats are locked, so a half-locked game never sends a list
 * to the browser. `tokens` are this phone's seat cookies by seat id.
 */
export function plannedGameView(row: PlannedGameRow, tokens: Map<number, string | undefined>): PlannedGameView {
  const revealed = isRevealed(row);
  return {
    id: row.id,
    scheduledOn: row.scheduledOn,
    pointsLevel: row.pointsLevel,
    handbookYear: row.handbookYear,
    battleplanId: row.battleplanId,
    battleplan: row.battleplan,
    status: row.status,
    gameId: row.gameId,
    revealed,
    lockedCount: row.seats.filter((seat) => seat.lockedAt !== null).length,
    seats: [...row.seats]
      .sort((a, b) => a.seat - b.seat)
      .map((seat) => ({
        id: seat.id,
        seat: seat.seat,
        playerId: seat.playerId,
        player: seat.player,
        locked: seat.lockedAt !== null,
        mine: seat.lockedAt !== null && tokenMatches(tokens.get(seat.id), seat.lockTokenHash),
        revealed:
          revealed && seat.listText
            ? {
                faction: seat.faction,
                listText: seat.listText,
                cardIds: [seat.tacticCard1Id, seat.tacticCard2Id].filter((id): id is number => id !== null),
              }
            : null,
      })),
    progress: revealed ? plannedProgress(row) : null,
  };
}

export function plannedProgress(row: PlannedGameRow): PlannedProgressView {
  return {
    scoring: row.scoring,
    firstPlayerId: row.firstPlayerId,
    seats: [...row.seats]
      .sort((a, b) => a.seat - b.seat)
      .map((seat) => ({ rounds: seat.rounds, tacticsScored: seat.tacticsScored, trackers: seatTrackers(row, seat) })),
  };
}

/**
 * A seat's saved counters, with Command Points at their starting value until
 * someone changes them: 4, or 5 when the list leaves at least 50 points spare.
 */
export function seatTrackers(row: Pick<PlannedGameRow, "pointsLevel">, seat: Pick<PlannedSeatRow, "listText" | "trackers">) {
  if (seat.trackers[COMMAND_POINTS.key] !== undefined) return seat.trackers;
  const parsed = seat.listText ? parseList(seat.listText) : null;
  const listPoints = parsed?.ok ? parsed.list.points : null;
  return { [COMMAND_POINTS.key]: startingCommandPoints(listPoints, row.pointsLevel), ...seat.trackers };
}

/** Planned games still to be played or scored, for the home banner. */
export const isActive = (status: PlannedStatus) => status === "open" || status === "confirmed";
