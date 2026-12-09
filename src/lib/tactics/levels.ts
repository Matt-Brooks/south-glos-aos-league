/**
 * Battle tactic rules. Each card has three levels scored in order, at most
 * one level of a card a turn, and each level is worth 5 VP. Both cards can
 * score in the same turn, so a turn is worth at most 10 tactic VP. A game is
 * worth at most 80 VP: 50 from objectives and 30 from tactics.
 *
 * Because levels go in order and one a turn, the nth round a card scored in
 * is its level n. Levels are derived from that, never stored or guessed.
 * Safe to import from client components.
 */

export const VP_PER_TACTIC = 5;
export const TACTIC_LEVELS = 3;
export const MAX_TACTIC_VP_PER_ROUND = 10;
export const MAX_TACTIC_VP = 30;
export const MAX_OBJECTIVE_VP = 50;
export const MAX_GAME_VP = 80;

interface Scored {
  tactic: string;
  round: number;
  player?: string;
}

export type Leveled<T> = T & {
  /** 1, 2 or 3 in a valid game. Higher only when the record breaks the rules. */
  level: number;
};

/** Numbers each player's scorings of each card by round: the nth is level n. */
export function scoredLevels<T extends Scored>(scored: T[]): Leveled<T>[] {
  const seen = new Map<string, number>();
  const ordered = scored
    .map((row, index) => ({ row, index }))
    .sort((a, b) => a.row.round - b.row.round || a.index - b.index);
  const levels = new Map<number, number>();
  for (const { row, index } of ordered) {
    const key = `${row.player ?? ""}\u0000${row.tactic}`;
    const level = (seen.get(key) ?? 0) + 1;
    seen.set(key, level);
    levels.set(index, level);
  }
  return scored.map((row, index) => ({ ...row, level: levels.get(index)! }));
}

export interface ScoreSheet {
  /** Rounds 1 to 5 in order. Any value may be unknown. */
  rounds: { objectives: number | null; tactics: number | null; total: number | null }[];
  /** Which card scored in which round, when recorded. */
  tacticsScored: { tactic: string; round: number }[];
  final: number | null;
}

const sum = (values: (number | null)[]): number | null =>
  values.some((value) => value === null)
    ? null
    : values.reduce<number>((total, value) => total + value!, 0);

/**
 * Plain-English notes on anything one player's scores do that the rules
 * don't allow. Age of Sigmar only. These are warnings: nothing is blocked.
 */
export function tacticRuleProblems(sheet: ScoreSheet): string[] {
  const problems: string[] = [];

  const byCard = new Map<string, number[]>();
  for (const { tactic, round } of sheet.tacticsScored) {
    byCard.set(tactic, [...(byCard.get(tactic) ?? []), round]);
  }
  for (const [tactic, rounds] of byCard) {
    if (rounds.length > TACTIC_LEVELS) {
      problems.push(
        `${tactic} is ticked in ${rounds.length} rounds, but a tactic has only ${TACTIC_LEVELS} levels.`,
      );
    }
    const repeated = [...new Set(rounds.filter((round, i) => rounds.indexOf(round) !== i))];
    for (const round of repeated.sort((a, b) => a - b)) {
      problems.push(`${tactic} can score only one level in round ${round}.`);
    }
  }

  sheet.rounds.forEach((round, index) => {
    if (round.tactics !== null && round.tactics > MAX_TACTIC_VP_PER_ROUND) {
      problems.push(
        `Round ${index + 1} has ${round.tactics} tactic VP. The most a round can score is ${MAX_TACTIC_VP_PER_ROUND}.`,
      );
    }
  });

  const tactics = sum(sheet.rounds.map((round) => round.tactics));
  if (tactics !== null && tactics > MAX_TACTIC_VP) {
    problems.push(`Tactics add up to ${tactics} VP. The most a game can score is ${MAX_TACTIC_VP}.`);
  }
  const objectives = sum(sheet.rounds.map((round) => round.objectives));
  if (objectives !== null && objectives > MAX_OBJECTIVE_VP) {
    problems.push(
      `Objectives add up to ${objectives} VP. The most a game can score is ${MAX_OBJECTIVE_VP}.`,
    );
  }
  if (sheet.final !== null && sheet.final > MAX_GAME_VP) {
    problems.push(`The final score is ${sheet.final}. The most a game can score is ${MAX_GAME_VP}.`);
  }
  return problems;
}
