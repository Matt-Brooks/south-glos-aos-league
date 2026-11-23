import type { LeagueGame } from "../game-scope";
import type { PointsScope } from "../points-scope";
import { statsGames } from "../stats/scope";
import type { Confidence } from "../../import/types";
import type { GameView } from "../games";

export type PlanPlayStatus = "played" | "possibly" | "unplayed";

export interface PlanStatus {
  name: string;
  status: PlanPlayStatus;
  /** Games where this plan is a High-confidence match. */
  confirmedGames: number;
  /** Games where it is only a Medium or Low match. */
  possibleGames: number;
  /** The strongest uncertain match, shown when the plan is only "possibly" played. */
  possibleConfidence: Confidence | null;
}

export interface YearPlans {
  year: string;
  plans: PlanStatus[];
  /** Standard games this year. */
  games: number;
  /** Games with no named plan, which could have used any "unplayed" plan. */
  unknownPlanGames: number;
}

/** How each plan in a handbook year has been used, by match confidence. */
export function yearPlanStatus(
  scope: LeagueGame,
  points: PointsScope,
  year: string,
  planNames: string[],
  games: GameView[],
): YearPlans {
  const season = statsGames(scope, points, games).filter((g) => g.handbookYear === year);
  const plans = [...new Set(planNames)]
    .sort((a, b) => a.localeCompare(b))
    .map((name): PlanStatus => {
      const matches = season.filter((g) => g.battleplan === name);
      const confirmedGames = matches.filter((g) => g.battleplanMatchConfidence === "High").length;
      const possible = matches.filter((g) => g.battleplanMatchConfidence !== "High");
      const confidences = possible.map((g) => g.battleplanMatchConfidence);
      return {
        name,
        status: confirmedGames > 0 ? "played" : possible.length > 0 ? "possibly" : "unplayed",
        confirmedGames,
        possibleGames: possible.length,
        possibleConfidence: confidences.includes("Medium")
          ? "Medium"
          : confidences.includes("Low")
            ? "Low"
            : possible.length > 0
              ? "None"
              : null,
      };
    });
  return {
    year,
    plans,
    games: season.length,
    unknownPlanGames: season.filter((g) => g.battleplan === null).length,
  };
}

/** The plans a roll can land on. Skipping also skips "possibly played" plans. */
export function rollPool(plans: PlanStatus[], skipPlayed: boolean): PlanStatus[] {
  return skipPlayed ? plans.filter((plan) => plan.status === "unplayed") : plans;
}

/** An unbiased index below `size`, by rejecting the uneven top of the range. */
export function pickIndex(size: number, nextUint32: () => number): number {
  if (!Number.isInteger(size) || size < 1) throw new Error("Nothing to pick from");
  const range = 2 ** 32;
  const limit = range - (range % size);
  let value = nextUint32();
  while (value >= limit) value = nextUint32();
  return value % size;
}

export function rollPlan<T>(pool: T[], nextUint32: () => number): T | null {
  return pool.length === 0 ? null : pool[pickIndex(pool.length, nextUint32)];
}
