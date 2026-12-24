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

/** The round as a number, with 6 once all five are scored. */
export const roundNumber = (round: BattleRound) => (round.complete ? ROUND_NUMBERS.length + 1 : round.round);

const roundTactics = (seat: SeatProgress, round: number) =>
  seat.tacticsScored.filter((t) => t.round === round).map((t) => t.tactic).sort();

/** Whether two versions of a player's scores hold the same thing for one round. */
function sameRound(a: SeatProgress, b: SeatProgress, round: number): boolean {
  const [x, y] = [a.rounds[round - 1], b.rounds[round - 1]];
  return (
    x.objectives === y.objectives &&
    x.tactics === y.tactics &&
    x.total === y.total &&
    JSON.stringify(roundTactics(a, round)) === JSON.stringify(roundTactics(b, round))
  );
}

type Scores = { scoring: ScoringMode; seats: readonly SeatProgress[] };

/** Whether two versions of a game hold the same scores, recorded the same way. */
export const sameScores = (a: Scores, b: Scores) =>
  a.scoring === b.scoring && a.seats.every((seat, index) => ROUND_NUMBERS.every((round) => sameRound(seat, b.seats[index], round)));

/**
 * Adds one device's changes to the saved scores. `base` is what the device
 * started from and `next` is what it has now, so only the rounds it changed are
 * written, and rounds another device saved meanwhile are kept. If both changed
 * the same player's round, `next` wins. Null when another device changed how
 * the game is scored, because the two can't be combined.
 */
export function mergeProgress(
  saved: Scores & { firstPlayerId: number | null },
  base: PlannedProgress,
  next: PlannedProgress,
): PlannedProgress | null {
  if (saved.scoring !== base.scoring && saved.scoring !== next.scoring) return null;
  return {
    scoring: next.scoring,
    firstPlayerId: next.firstPlayerId === base.firstPlayerId ? saved.firstPlayerId : next.firstPlayerId,
    seats: next.seats.map((seat, index) => {
      const from = (round: number) => (sameRound(base.seats[index], seat, round) ? saved.seats[index] : seat);
      return {
        rounds: ROUND_NUMBERS.map((round) => from(round).rounds[round - 1]),
        tacticsScored: ROUND_NUMBERS.flatMap((round) => from(round).tacticsScored.filter((t) => t.round === round)),
      };
    }) as PlannedProgress["seats"],
  };
}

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
  /** At the start of each battle round this counter is set to that counter's value, such as Rage Dice from Fury Level. */
  roundStartFrom?: string;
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

/**
 * A player's counters at the start of a new battle round: Command Points back
 * to 4, counters with `roundStartFrom` set from that counter (Rage Dice to the
 * Fury Level), and every other counter, such as Fury Level, kept.
 */
export function roundStartTrackers(defs: TrackerDef[], values: TrackerValues): TrackerValues {
  const next: TrackerValues = { ...values, [COMMAND_POINTS.key]: ROUND_COMMAND_POINTS };
  for (const def of defs) {
    if (!def.roundStartFrom) continue;
    const from = defs.find((d) => d.key === def.roundStartFrom);
    next[def.key] = clampTracker(def, values[def.roundStartFrom] ?? from?.min ?? def.min);
  }
  return next;
}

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
