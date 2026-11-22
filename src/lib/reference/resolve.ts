/** Pure helpers for the handbook reference data, safe to use in the browser. */

export interface ReferenceAliases {
  battleplans: Record<string, string>;
  battle_tactic_cards: Record<string, string>;
}

export interface ReferenceHandbook {
  season: string;
  name: string;
  legalFrom: string;
}

export interface ReferencePlan {
  id: number;
  handbookYear: string;
  name: string;
  tableNumber: number;
  d6: number;
}

export interface ReferenceCard {
  id: number;
  handbookYear: string;
  name: string;
}

export interface ReferenceOptions {
  handbooks: ReferenceHandbook[];
  battleplans: ReferencePlan[];
  cards: ReferenceCard[];
  aliases: ReferenceAliases;
}

/**
 * The canonical name, or null when it isn't one of the valid names. Only an
 * exact name or an entry in the aliases block counts as a match.
 */
export function resolveName(
  raw: string,
  aliases: Record<string, string>,
  valid: Iterable<string>,
): string | null {
  const name = raw.trim();
  const canonical = Object.prototype.hasOwnProperty.call(aliases, name) ? aliases[name] : name;
  return new Set(valid).has(canonical) ? canonical : null;
}

/** The newest handbook legal on this date, or the oldest if it predates them all. */
export function defaultHandbookYear(
  isoDate: string,
  handbooks: Pick<ReferenceHandbook, "season" | "legalFrom">[],
): string | null {
  const ordered = [...handbooks].sort((a, b) => a.legalFrom.localeCompare(b.legalFrom));
  if (ordered.length === 0) return null;
  const legal = ordered.filter((handbook) => handbook.legalFrom <= isoDate);
  return (legal[legal.length - 1] ?? ordered[0]).season;
}

export interface PastedListNames {
  /** Cards recognised in this handbook, in list order. */
  recognisedCardIds: number[];
  /** Tactic names that match no card in this handbook. */
  unrecognisedCards: string[];
  /** The battleplan named in the list, if any. */
  battleplan: string | null;
  battleplanId: number | null;
  battleplanUnrecognised: boolean;
}

/** Matches the names in a pasted list against the game's handbook. */
export function matchPastedNames(
  parsed: { tactics: string[]; battleplan: string | null },
  handbookYear: string | null,
  reference: ReferenceOptions,
): PastedListNames {
  const cards = reference.cards.filter((card) => card.handbookYear === handbookYear);
  const plans = reference.battleplans.filter((plan) => plan.handbookYear === handbookYear);
  const recognisedCardIds: number[] = [];
  const unrecognisedCards: string[] = [];
  for (const raw of parsed.tactics) {
    const name = resolveName(raw, reference.aliases.battle_tactic_cards, cards.map((c) => c.name));
    const card = cards.find((c) => c.name === name);
    if (!card) unrecognisedCards.push(raw);
    else if (!recognisedCardIds.includes(card.id)) recognisedCardIds.push(card.id);
  }
  const planName = parsed.battleplan
    ? resolveName(parsed.battleplan, reference.aliases.battleplans, plans.map((p) => p.name))
    : null;
  const planId = plans.find((plan) => plan.name === planName)?.id ?? null;
  return {
    recognisedCardIds,
    unrecognisedCards,
    battleplan: parsed.battleplan,
    battleplanId: planId,
    battleplanUnrecognised: !!parsed.battleplan && planId === null,
  };
}

/** Every reason a list's tactic cards are invalid for this handbook. */
export function cardProblems(
  who: string,
  cardIds: number[],
  handbookYear: string | null,
  reference: Pick<ReferenceOptions, "cards">,
  allowNone: boolean,
): string[] {
  if (cardIds.length === 0 && allowNone) return [];
  if (cardIds.length !== 2) {
    return [`${who} must have exactly two tactic cards (${cardIds.length} chosen).`];
  }
  if (cardIds[0] === cardIds[1]) return [`${who}'s two tactic cards must be different.`];
  const problems: string[] = [];
  for (const id of cardIds) {
    const card = reference.cards.find((c) => c.id === id);
    if (!card) problems.push(`${who} has a tactic card that doesn't exist.`);
    else if (card.handbookYear !== handbookYear) {
      problems.push(`${who}'s card ${card.name} is from the ${card.handbookYear} handbook, not ${handbookYear}.`);
    }
  }
  return problems;
}

export function planProblem(
  battleplanId: number | null,
  handbookYear: string | null,
  reference: Pick<ReferenceOptions, "battleplans">,
): string | null {
  if (battleplanId === null) return null;
  const plan = reference.battleplans.find((p) => p.id === battleplanId);
  if (!plan) return "That battleplan doesn't exist.";
  return plan.handbookYear === handbookYear
    ? null
    : `${plan.name} is from the ${plan.handbookYear} handbook, not ${handbookYear}.`;
}
