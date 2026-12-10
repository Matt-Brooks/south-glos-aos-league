import { ROUND_NUMBERS, emptyRounds, type RoundInput, type ScoringMode } from "../admin/game-input";

/**
 * A planned game's scores as it's played, and the battle round they imply.
 * Pure, so the server, the in-game view and the score page agree.
 */

export interface SeatProgress {
  rounds: RoundInput[];
  tacticsScored: { tactic: string; round: number }[];
}

export interface PlannedProgress {
  scoring: ScoringMode;
  firstPlayerId: number | null;
  /** In seat order. */
  seats: [SeatProgress, SeatProgress];
}

export type BattleRound = { complete: false; round: number; half: "top" | "bottom" } | { complete: true };

export const emptySeatProgress = (): SeatProgress => ({ rounds: emptyRounds(), tacticsScored: [] });

/**
 * Whether a player has scored a round. Blank means not yet, and 0 is a scored
 * round. Split scoring counts the objectives, round totals the total.
 */
export function roundScored(round: RoundInput | undefined, scoring: ScoringMode): boolean {
  if (!round) return false;
  return scoring === "totals" ? round.total !== null : round.objectives !== null;
}

/**
 * The round being played: the first one both players haven't scored. Neither
 * has scored it yet at the top of the round, one has at the bottom. A game
 * scored as a final score only has no rounds, so it's complete or round 1.
 */
export function battleRound(progress: { scoring: ScoringMode; seats: readonly SeatProgress[] }): BattleRound {
  if (progress.scoring === "manual") return { complete: false, round: 1, half: "top" };
  for (const round of ROUND_NUMBERS) {
    const scored = progress.seats.filter((seat) => roundScored(seat.rounds[round - 1], progress.scoring)).length;
    if (scored < 2) return { complete: false, round, half: scored === 0 ? "top" : "bottom" };
  }
  return { complete: true };
}

const roundNumber = (round: BattleRound) => (round.complete ? ROUND_NUMBERS.length + 1 : round.round);

/** True when a save moves the game into a later battle round. */
export const roundAdvanced = (before: BattleRound, after: BattleRound) => roundNumber(after) > roundNumber(before);

export function describeRound(round: BattleRound): string {
  return round.complete ? "All five rounds scored" : `Battle round ${round.round} · ${round.half === "top" ? "Top" : "Bottom"}`;
}

/** A per-player counter shown in game, such as Command Points or Fury Level. */
export interface TrackerDef {
  key: string;
  name: string;
  min: number;
  /** Null when the rules set no maximum. */
  max: number | null;
}

export const COMMAND_POINTS: TrackerDef = { key: "command_points", name: "Command Points", min: 0, max: 5 };

/** Command Points each player has at the start of every battle round. */
export const ROUND_COMMAND_POINTS = 4;
/** A list this many points or more under the game's points starts the game with one extra Command Point. */
export const SPARE_POINTS_FOR_EXTRA_COMMAND_POINT = 50;

/**
 * Command Points at the start of the game: 4, or 5 when the list leaves at
 * least 50 points spare (1950 or less in a 2000-point game). A list whose
 * points can't be read starts at 4.
 */
export function startingCommandPoints(listPoints: number | null, pointsLevel: number): number {
  const spare = listPoints === null ? 0 : pointsLevel - listPoints;
  return spare >= SPARE_POINTS_FOR_EXTRA_COMMAND_POINT ? ROUND_COMMAND_POINTS + 1 : ROUND_COMMAND_POINTS;
}

/** A ceiling for counters with no maximum, so a stuck button can't run away. */
export const TRACKER_SAFETY_MAX = 99;

export type TrackerValues = Record<string, number>;

export function clampTracker(def: TrackerDef, value: number): number {
  const whole = Number.isFinite(value) ? Math.trunc(value) : def.min;
  return Math.min(Math.max(whole, def.min), def.max ?? TRACKER_SAFETY_MAX);
}

/** Only the game's counters, each within its limits. Missing ones start at their minimum. */
export function cleanTrackers(defs: TrackerDef[], values: Record<string, unknown>): TrackerValues {
  return Object.fromEntries(
    defs.map((def) => {
      const value = values[def.key];
      return [def.key, typeof value === "number" ? clampTracker(def, value) : def.min];
    }),
  );
}

/** A player's running score: every round entered so far. Unscored rounds add nothing. */
export function seatScore(seat: SeatProgress, scoring: ScoringMode): number {
  return seat.rounds.reduce(
    (sum, round) => sum + (scoring === "totals" ? (round.total ?? 0) : (round.objectives ?? 0) + (round.tactics ?? 0)),
    0,
  );
}
