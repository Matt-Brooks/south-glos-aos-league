import { claudeAnswerer, claudeUnitResolver } from "./claude";
import { rulesAnswerer } from "./rules";
import type { Answerer } from "./types";

/**
 * The answerer in-game mode uses. Rule-based matching always runs first. With
 * ANTHROPIC_API_KEY set, Claude picks the unit when the rules can't tell which
 * was meant, and the rules still build the answer from unit data. Without the
 * key (local runs, CI and browser tests), the rules answer alone.
 */
export function answerer(): Answerer {
  return process.env.ANTHROPIC_API_KEY ? claudeAnswerer(claudeUnitResolver) : rulesAnswerer;
}

export type { AskAnswer, TableContext, TableUnit } from "./types";
export { MAX_GUESSES, MAX_QUESTION_LENGTH } from "./types";
