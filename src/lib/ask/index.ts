import { rulesAnswerer } from "./rules";
import type { Answerer } from "./types";

/**
 * The answerer in-game mode uses. Today it's rule-based. Another answerer (such
 * as an AI model given the same `TableContext`) can be chosen here without
 * changing the page or the action.
 */
export function answerer(): Answerer {
  return rulesAnswerer;
}

export type { AskAnswer, TableContext, TableUnit } from "./types";
export { MAX_QUESTION_LENGTH } from "./types";
