import type { UnitCardData } from "../unit-data/queries";

/**
 * In-game questions go through one `Answerer`, so the rule-based answerer can be
 * swapped for another (such as an AI model) without changing the page or action.
 */

/** One unit on the table, as written in a revealed list. */
export interface TableUnit {
  /** Unique on the table, used to highlight the unit's tile. */
  key: string;
  seat: 1 | 2;
  player: string | null;
  faction: string | null;
  /** The name as the list wrote it. */
  listName: string;
  reinforced: boolean;
  /** Current unit data, or null when the name has no safe match. */
  card: UnitCardData | null;
}

export interface TableContext {
  units: TableUnit[];
}

export interface AskAnswer {
  kind: "answer" | "ambiguous" | "not_found";
  text: string;
  /** Keys of the units the answer is about. */
  unitKeys: string[];
}

export interface Answerer {
  /** `questions` are the speech recogniser's guesses at one question, best first. */
  answer(questions: string[], table: TableContext): Promise<AskAnswer>;
}

/** The most guesses at one question an answerer is given. */
export const MAX_GUESSES = 5;

/** The longest question accepted. */
export const MAX_QUESTION_LENGTH = 200;
