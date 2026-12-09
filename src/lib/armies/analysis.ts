import type { GameView } from "../games";
import { tally, type Tally } from "../stats/record";
import { allPerspectives } from "../stats/scope";
import type { LeagueGame } from "../game-scope";
import { inPointsScope, type PointsScope } from "../points-scope";
import { displayNames, nameKey, parseCopies } from "./names";
import type { ArmyList, ArmyListUnit } from "./types";

export { heatLevel } from "./heat-level";
export { dropsOf } from "./drops";
import { dropsOf } from "./drops";

/** Units that can be picked individually. A renown regiment's header is not. */
export const pickableUnits = (list: ArmyList): ArmyListUnit[] =>
  list.units.filter((unit) => unit.kind !== "renown_regiment");

/** Lists played in at least one game inside the points scope. */

export function listsForPoints(points: PointsScope, lists: ArmyList[]): ArmyList[] {
  return points === "all"
    ? lists
    : lists.filter((list) => list.pointsLevels.some((level) => inPointsScope(points, level)));
}

const unitNames = (lists: ArmyList[]) =>
  displayNames(lists.flatMap((list) => pickableUnits(list).map((u) => u.name)));

/* Frequency */

export interface FrequencyRow {
  key: string;
  name: string;
  /** Lists containing the unit. Two copies in one list still count once. */
  listsWith: number;
  /** listsWith divided by the number of lists. */
  frequency: number;
  /** Copies in each list, in the same order as the columns. */
  counts: number[];
}

/** Pass lists already filtered with listsForPoints, so columns line up with `counts`. */
export function unitFrequency(points: PointsScope, input: ArmyList[]): FrequencyRow[] {
  const lists = listsForPoints(points, input);
  const names = unitNames(lists);
  return [...names.entries()]
    .map(([key, name]) => {
      const counts = lists.map(
        (list) =>
          pickableUnits(list).filter((unit) => nameKey(unit.name) === key).length,
      );
      const listsWith = counts.filter((count) => count > 0).length;
      return { key, name, listsWith, frequency: listsWith / lists.length, counts };
    })
    .sort(
      (a, b) =>
        b.frequency - a.frequency || a.name.localeCompare(b.name),
    );
}

/* Co-occurrence */

export interface UnitPair {
  a: string;
  b: string;
  count: number;
  /** count divided by the number of lists. */
  share: number;
}

export interface Cooccurrence {
  labels: string[];
  /** Lists containing both units. The diagonal is lists with that unit. */
  counts: number[][];
  n: number;
  /** Every pair taken together at least once, most common first. */
  pairs: UnitPair[];
}

export function unitCooccurrence(points: PointsScope, input: ArmyList[]): Cooccurrence {
  const lists = listsForPoints(points, input);
  const rows = unitFrequency(points, lists);
  const labels = rows.map((row) => row.name);
  const counts = rows.map((row) =>
    rows.map((other) =>
      row.counts.filter((count, i) => count > 0 && other.counts[i] > 0).length,
    ),
  );
  const pairs: UnitPair[] = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      if (counts[i][j] > 0) {
        const [a, b] = [labels[i], labels[j]].sort((x, y) => x.localeCompare(y));
        pairs.push({ a, b, count: counts[i][j], share: counts[i][j] / lists.length });
      }
    }
  }
  pairs.sort(
    (x, y) =>
      y.count - x.count || x.a.localeCompare(y.a) || x.b.localeCompare(y.b),
  );
  return { labels, counts, n: lists.length, pairs };
}

/* Choices */

export interface ChoiceRow {
  name: string;
  count: number;
  /** count divided by the lists that made this kind of choice. */
  share: number;
}

export interface ChoiceChart {
  rows: ChoiceRow[];
  /** Lists with at least one value. */
  n: number;
  /** Lists with no value. */
  missing: number;
}

/** Counts each choice once per list, grouping spelling variants. */
export function choiceChart(
  points: PointsScope,
  input: ArmyList[],
  valuesOf: (list: ArmyList) => (string | null)[],
): ChoiceChart {
  const lists = listsForPoints(points, input);
  const perList = lists.map((list) => [
    ...new Map(
      valuesOf(list)
        .filter((value): value is string => !!value?.trim())
        .map((value) => [nameKey(value), value] as const),
    ).entries(),
  ]);
  const names = displayNames(
    lists.flatMap((list) =>
      valuesOf(list).filter((value): value is string => !!value?.trim()),
    ),
  );
  const n = perList.filter((values) => values.length > 0).length;
  const counts = new Map<string, number>();
  for (const values of perList) {
    for (const [key] of values) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return {
    rows: [...counts.entries()]
      .map(([key, count]) => ({
        name: names.get(key) ?? key,
        count,
        share: n === 0 ? 0 : count / n,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    n,
    missing: lists.length - n,
  };
}

export const enhancementsOf = (list: ArmyList) =>
  list.units.flatMap((unit) =>
    unit.enhancements.map((enhancement) => parseCopies(enhancement.name).name),
  );

export const formationOf = (list: ArmyList) => [
  list.armyOfRenown
    ? `Army of Renown: ${list.armyOfRenown}`
    : list.battleFormation,
];

/** Both tactics as one label, in a fixed order. Needs exactly two cards. */
export const tacticsPairOf = (list: ArmyList) =>
  list.tactics.length === 2
    ? [[...list.tactics].sort((a, b) => a.localeCompare(b)).join(" + ")]
    : [];

export interface NumberSummary {
  n: number;
  missing: number;
  average: number | null;
  min: number | null;
  max: number | null;
}

export function numberSummary(
  points: PointsScope,
  input: ArmyList[],
  valueOf: (list: ArmyList) => number | null,
): NumberSummary {
  const lists = listsForPoints(points, input);
  const values = lists.flatMap((list) => {
    const value = valueOf(list);
    return value === null ? [] : [value];
  });
  return {
    n: values.length,
    missing: lists.length - values.length,
    average:
      values.length === 0
        ? null
        : values.reduce((sum, value) => sum + value, 0) / values.length,
    min: values.length === 0 ? null : Math.min(...values),
    max: values.length === 0 ? null : Math.max(...values),
  };
}

/* Heroes and points */

/**
 * The data has no hero flag. Every regiment is led by a hero, so leaders are
 * found from list order. These heroes never lead a regiment in the data.
 */
export const HEROES_NOT_LEADING = [
  "Fusil-Major on Ogor Warhulk",
  "Gatebreaker Mega-Gargant",
  "Lord of Hysteria",
  "Lord of Plagues",
  "Poxbringer, Herald of Nurgle",
  "Vanari Lord Regent",
  "Wight King",
];

export function heroKeys(lists: ArmyList[]): Set<string> {
  const keys = new Set(HEROES_NOT_LEADING.map(nameKey));
  for (const list of lists) {
    const seen = new Set<number>();
    for (const unit of list.units) {
      if (unit.kind !== "unit") continue;
      if (unit.isGeneral || !seen.has(unit.regimentIndex)) {
        keys.add(nameKey(unit.name));
      }
      seen.add(unit.regimentIndex);
    }
  }
  return keys;
}

export interface PointsBreakdown {
  total: number;
  generalsRegiment: number;
  otherRegiments: number;
  heroes: number;
  units: number;
  /** Terrain, formation, manifestation lore and Regiments of Renown. */
  other: number;
}

export function pointsBreakdown(
  list: ArmyList,
  heroes: Set<string>,
): PointsBreakdown {
  const result = {
    total: list.points,
    generalsRegiment: 0,
    otherRegiments: 0,
    heroes: 0,
    units: 0,
    other:
      (list.factionTerrainPoints ?? 0) +
      (list.battleFormationPoints ?? 0) +
      (list.manifestationLorePoints ?? 0),
  };
  for (const unit of list.units) {
    if (unit.kind !== "unit") {
      result.other += unit.points ?? 0;
      continue;
    }
    const cost =
      (unit.points ?? 0) +
      unit.enhancements.reduce(
        (sum, e) => sum + (e.includedInUnitPoints ? 0 : (e.points ?? 0)),
        0,
      );
    if (unit.regimentIndex === 0) result.generalsRegiment += cost;
    else result.otherRegiments += cost;
    if (heroes.has(nameKey(unit.name))) result.heroes += cost;
    else result.units += cost;
  }
  return result;
}

/* Win rate */

export interface UnitWinRate {
  key: string;
  name: string;
  tally: Tally;
}

export interface UnitWinRates {
  rows: UnitWinRate[];
  /** Games counted for this faction, from High-confidence list matches. */
  gamesUsed: number;
  /** Games left out because the list match is below High. */
  gamesExcluded: number;
}

/** Results of games where the unit was in a High-confidence matched list. */
export function unitWinRates(
  scope: LeagueGame,
  points: PointsScope,
  input: ArmyList[],
  games: GameView[],
): UnitWinRates {
  const lists = listsForPoints(points, input);
  const byId = new Map(lists.map((list) => [list.id, list]));
  const entries = allPerspectives(scope, points, games).filter(
    (entry) => entry.seat.listId !== null && byId.has(entry.seat.listId),
  );
  const confirmed = entries.filter(
    (entry) => entry.seat.listMatchConfidence === "High",
  );
  const names = unitNames(lists);
  const rows = [...names.entries()]
    .map(([key, name]) => ({
      key,
      name,
      tally: tally(
        scope,
        points,
        confirmed.filter((entry) =>
          pickableUnits(byId.get(entry.seat.listId!)!).some(
            (unit) => nameKey(unit.name) === key,
          ),
        ),
      ),
    }))
    .filter((row) => row.tally.n > 0)
    .sort(
      (a, b) =>
        b.tally.n - a.tally.n ||
        (b.tally.winRate ?? 0) - (a.tally.winRate ?? 0) ||
        a.name.localeCompare(b.name),
    );
  return {
    rows,
    gamesUsed: confirmed.length,
    gamesExcluded: entries.length - confirmed.length,
  };
}

/* Drops */

export interface DropRow {
  drops: number;
  tally: Tally;
}

export interface DropRecord {
  /** One row per drop count, fewest drops first. */
  rows: DropRow[];
  gamesUsed: number;
  /** List uses left out for a lower-confidence match or unknown drops. */
  gamesExcluded: number;
}

/** Results by how many drops a list had, from High-confidence list matches. */
export function dropRecord(
  scope: LeagueGame,
  points: PointsScope,
  input: ArmyList[],
  games: GameView[],
): DropRecord {
  const lists = listsForPoints(points, input);
  const byId = new Map(lists.map((list) => [list.id, list]));
  const entries = allPerspectives(scope, points, games).filter(
    (entry) => entry.seat.listId !== null && byId.has(entry.seat.listId),
  );
  const counted = entries.flatMap((entry) => {
    const drops = dropsOf(byId.get(entry.seat.listId!)!);
    return entry.seat.listMatchConfidence === "High" && drops !== null ? [{ entry, drops }] : [];
  });
  const values = [...new Set(counted.map((item) => item.drops))].sort((a, b) => a - b);
  return {
    rows: values.map((drops) => ({
      drops,
      tally: tally(
        scope,
        points,
        counted.filter((item) => item.drops === drops).map((item) => item.entry),
      ),
    })),
    gamesUsed: counted.length,
    gamesExcluded: entries.length - counted.length,
  };
}

/* Versions */


/** Same faction with the same name or player, oldest first, including itself. */
export function relatedLists(list: ArmyList, all: ArmyList[]): ArmyList[] {
  return all
    .filter(
      (other) =>
        other.faction === list.faction &&
        (other.id === list.id ||
          nameKey(other.name) === nameKey(list.name) ||
          (list.player !== null && other.player === list.player)),
    )
    .sort(
      (a, b) =>
        (a.postedAt ?? "").localeCompare(b.postedAt ?? "") || a.id - b.id,
    );
}

export interface UnitChange {
  name: string;
  changes: string[];
}

export interface SettingChange {
  label: string;
  from: string | null;
  to: string | null;
}

export interface ListDiff {
  added: { name: string; count: number }[];
  removed: { name: string; count: number }[];
  changed: UnitChange[];
  settings: SettingChange[];
  isSame: boolean;
}

function unitSummary(list: ArmyList) {
  const groups = new Map<string, ArmyListUnit[]>();
  for (const unit of pickableUnits(list)) {
    const key = nameKey(unit.name);
    groups.set(key, [...(groups.get(key) ?? []), unit]);
  }
  return groups;
}

const enhancementNames = (units: ArmyListUnit[]) =>
  units.flatMap((unit) =>
    unit.enhancements.map((e) => parseCopies(e.name).name),
  );

const sortedPoints = (units: ArmyListUnit[]) =>
  units.map((unit) => unit.points ?? 0).sort((a, b) => a - b);

function describeUnitChange(from: ArmyListUnit[], to: ArmyListUnit[]): string[] {
  const changes: string[] = [];
  if (from.length !== to.length) {
    changes.push(`Copies ${from.length} to ${to.length}`);
  } else if (sortedPoints(from).join() !== sortedPoints(to).join()) {
    changes.push(`Points ${sortedPoints(from).join(", ")} to ${sortedPoints(to).join(", ")}`);
  }
  const before = enhancementNames(from);
  const after = enhancementNames(to);
  const beforeKeys = new Set(before.map(nameKey));
  const afterKeys = new Set(after.map(nameKey));
  for (const name of after) {
    if (!beforeKeys.has(nameKey(name))) changes.push(`Added ${name}`);
  }
  for (const name of before) {
    if (!afterKeys.has(nameKey(name))) changes.push(`Removed ${name}`);
  }
  const wasGeneral = from.some((unit) => unit.isGeneral);
  const isGeneral = to.some((unit) => unit.isGeneral);
  if (wasGeneral !== isGeneral) {
    changes.push(isGeneral ? "Now the general" : "No longer the general");
  }
  const reinforcedBefore = from.filter((unit) => unit.isReinforced).length;
  const reinforcedAfter = to.filter((unit) => unit.isReinforced).length;
  if (reinforcedBefore !== reinforcedAfter) {
    changes.push(`Reinforced ${reinforcedBefore} to ${reinforcedAfter}`);
  }
  return changes;
}

/** What changed from one list to another. */
export function diffLists(from: ArmyList, to: ArmyList): ListDiff {
  const before = unitSummary(from);
  const after = unitSummary(to);
  const added: ListDiff["added"] = [];
  const removed: ListDiff["removed"] = [];
  const changed: UnitChange[] = [];

  for (const [key, units] of after) {
    const previous = before.get(key);
    if (!previous) {
      added.push({ name: units[0].name, count: units.length });
    } else {
      const changes = describeUnitChange(previous, units);
      if (changes.length > 0) changed.push({ name: units[0].name, changes });
    }
  }
  for (const [key, units] of before) {
    if (!after.has(key)) removed.push({ name: units[0].name, count: units.length });
  }

  const tacticsText = (list: ArmyList) =>
    list.tactics.length > 0 ? [...list.tactics].sort().join(", ") : null;
  const settings = (
    [
      ["Points", String(from.points), String(to.points)],
      ["Formation", from.battleFormation, to.battleFormation],
      ["Army of Renown", from.armyOfRenown, to.armyOfRenown],
      ["Spell lore", from.spellLore, to.spellLore],
      ["Prayer lore", from.prayerLore, to.prayerLore],
      ["Manifestation lore", from.manifestationLore, to.manifestationLore],
      ["Terrain", from.factionTerrain, to.factionTerrain],
      ["Tactics", tacticsText(from), tacticsText(to)],
    ] as [string, string | null, string | null][]
  )
    .filter(([, a, b]) => (a ? nameKey(a) : null) !== (b ? nameKey(b) : null))
    .map(([label, a, b]) => ({ label, from: a, to: b }));

  const byName = (a: { name: string }, b: { name: string }) =>
    a.name.localeCompare(b.name);
  return {
    added: added.sort(byName),
    removed: removed.sort(byName),
    changed: changed.sort(byName),
    settings,
    isSame:
      added.length === 0 &&
      removed.length === 0 &&
      changed.length === 0 &&
      settings.length === 0,
  };
}
