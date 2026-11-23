import type { ArmyList } from "./types";

/** Everything public about a list that a search can match, in lower case. */
export function listSearchText(list: ArmyList, cards: string[]): string {
  return [
    list.name,
    list.faction,
    list.player,
    list.battleFormation,
    list.armyOfRenown,
    list.spellLore,
    list.prayerLore,
    list.manifestationLore,
    list.factionTerrain,
    ...cards,
    ...list.units.flatMap((unit) => [unit.name, unit.unitName, ...unit.enhancements.map((e) => e.name)]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/** Every word of the query must appear. An empty query matches everything. */
export function listMatchesQuery(text: string, query: string): boolean {
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => text.includes(term));
}
