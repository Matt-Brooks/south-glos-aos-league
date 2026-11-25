import type { Army } from "../games";
import { parseList, type ParsedList } from "../list-parser";
import { cardProblems, matchPastedNames, type ReferenceOptions } from "../reference/resolve";
import { unitKey } from "../units/normalise";

export interface SeatCheckContext {
  handbookYear: string;
  pointsLevel: number;
  reference: ReferenceOptions;
}

export interface SeatCheck {
  /** True when the list can be locked. */
  ok: boolean;
  /** Reasons it can't be locked. */
  problems: string[];
  /** Worth knowing, but they don't stop a lock. */
  warnings: string[];
  faction: string | null;
  listName: string | null;
  points: number | null;
  /** The two cards that will be locked: the ones chosen, or else the ones the list names. */
  cardIds: number[];
  /** True when the list doesn't name two valid cards, so the player picks them. */
  needsCards: boolean;
  /** Tactic names in the list that match no card in this handbook. */
  unrecognisedCards: string[];
  /** The stated total differs from the sum of its parts. Saved with the points override. */
  pointsMismatch: boolean;
}

const empty = (problem: string): SeatCheck => ({
  ok: false,
  problems: [problem],
  warnings: [],
  faction: null,
  listName: null,
  points: null,
  cardIds: [],
  needsCards: false,
  unrecognisedCards: [],
  pointsMismatch: false,
});

/**
 * Whether a pasted list can be locked into a planned game. Uses the same parser
 * and card rules as the admin wizard. `chosenCards` are the dropdown picks,
 * used when the list doesn't name two valid cards.
 */
export function checkSeatList(text: string, chosenCards: number[], context: SeatCheckContext): SeatCheck {
  if (!text.trim()) return empty("Paste a list first.");
  if (text.length > 20_000) return empty("That list is too long.");
  const parsed = parseList(text);
  if (!parsed.ok) return empty(parsed.error);
  const { list } = parsed;
  const problems: string[] = [];
  const warnings: string[] = [];

  if (!list.faction) problems.push(`The faction "${list.recordedFaction}" isn't recognised.`);
  if (list.points > context.pointsLevel) {
    problems.push(`The list is ${list.points} points, over this game's ${context.pointsLevel}.`);
  }
  if (list.handbookYear && list.handbookYear !== context.handbookYear) {
    problems.push(`The list is for handbook ${list.handbookYear}, but this game is ${context.handbookYear}.`);
  }
  if (!parsed.pointsMatch) {
    warnings.push(`The list says ${list.points} points but its parts add up to ${parsed.calculatedPoints}.`);
  }

  const names = matchPastedNames(list, context.handbookYear, context.reference);
  const named = names.recognisedCardIds.length === 2 ? names.recognisedCardIds : [];
  const needsCards = named.length !== 2;
  const cardIds = chosenCards.length > 0 ? chosenCards : named;
  if (needsCards && chosenCards.length === 0) {
    problems.push("The list doesn't name two tactic cards from this handbook. Pick them below.");
  } else {
    problems.push(...cardProblems("This list", cardIds, context.handbookYear, context.reference, false));
  }

  return {
    ok: problems.length === 0,
    problems,
    warnings,
    faction: list.faction,
    listName: list.name,
    points: list.points,
    cardIds,
    needsCards,
    unrecognisedCards: names.unrecognisedCards,
    pointsMismatch: !parsed.pointsMatch,
  };
}

/**
 * A parsed list in the shape the game page shows. Units no confirmed game has
 * fielded yet are marked new, by their canonical name where one is known.
 */
export function parsedListToArmy(list: ParsedList, fieldedKeys: Set<string>): Army {
  const regiments: Army["regiments"] = [];
  list.units.forEach((unit, position) => {
    let regiment = regiments.find((r) => r.index === unit.regimentIndex);
    if (!regiment) {
      regiment = { index: unit.regimentIndex, name: unit.regimentName, units: [] };
      regiments.push(regiment);
    }
    regiment.units.push({
      id: -(position + 1),
      name: unit.name,
      points: unit.points,
      isGeneral: unit.isGeneral,
      isReinforced: unit.isReinforced,
      kind: unit.kind,
      unitName: null,
      isHero: null,
      firstSeen: null,
      newToLeague: unit.kind !== "renown_regiment" && !fieldedKeys.has(unitKey(unit.name)),
      enhancements: unit.enhancements,
    });
  });
  return {
    listId: 0,
    postedAt: null,
    postedBy: null,
    sourceApp: list.sourceApp,
    battleFormationPoints: list.battleFormationPoints,
    armyOfRenown: list.armyOfRenown,
    spellLore: list.spellLore,
    prayerLore: list.prayerLore,
    manifestationLore: list.manifestationLore,
    manifestationLorePoints: list.manifestationLorePoints,
    factionTerrain: list.factionTerrain,
    factionTerrainPoints: list.factionTerrainPoints,
    drops: list.drops,
    wounds: list.wounds,
    tactics: list.tactics.map((tactic) => ({ tactic, source: null })),
    regiments: regiments.sort((a, b) => a.index - b.index),
  };
}
