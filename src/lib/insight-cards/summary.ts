/**
 * Small headline cards: a title, one value, a one-line subtitle and a link to
 * the games or lists behind it. Each returns null when it has no real data,
 * so the page leaves it out. Every card takes the game and the points scope.
 */
import type { ArmyList, ArmyListUnit } from "../armies/types";
import { formatDate, formatPercent } from "../format";
import { gamePath, type LeagueGame } from "../game-scope";
import { gameTitle, type GameView } from "../games";
import { FULL_POINTS_LEVEL, type PointsScope } from "../points-scope";
import { leagueRecords } from "../stats/league";
import { allPerspectives, statsGames, type PlayerGame } from "../stats/scope";
import { compareGames } from "../units/first-seen";
import { dropsOf } from "../armies/analysis";
import { victoryType } from "../game-filters";

export interface SummaryCard {
  id: string;
  title: string;
  headline: string;
  subtitle: string;
  href: string;
  /** True when the figure depends on knowing which units are heroes. */
  needsHeroData?: boolean;
}

export interface SummaryInput {
  /** Public games of this game. Cards filter them by game and points scope. */
  games: GameView[];
  /** Lists played in public games, with their units. */
  lists: ArmyList[];
  /** Chosen battle tactic card names by list id. */
  cardsByList: Map<number, string[]>;
}

/** One army taken to the table: a player's side of a game, with its list. */
export interface ListUse extends PlayerGame {
  list: ArmyList;
}

/** A list matched to its game with High or Medium confidence. Low and None matches are left out. */
export const isUsableMatch = (confidence: string | null) => confidence === "High" || confidence === "Medium";

/** Every army taken to the table in scope whose list match is usable. */
export function listUses(scope: LeagueGame, points: PointsScope, input: SummaryInput): ListUse[] {
  const byId = new Map(input.lists.map((list) => [list.id, list]));
  return allPerspectives(scope, points, input.games).flatMap((entry) => {
    const list = entry.seat.listId === null ? undefined : byId.get(entry.seat.listId);
    return list && isUsableMatch(entry.seat.listMatchConfidence) ? [{ ...entry, list }] : [];
  });
}

/** Units a list can be counted by. A Regiment of Renown's header line is not one. */
const entriesOf = (list: ArmyList) =>
  list.units.filter((unit): unit is ArmyListUnit & { unitId: number; unitName: string } =>
    unit.unitId !== null && unit.unitName !== null,
  );

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Links stay inside the points scope, using the games browser's own filter. */
function browse(scope: LeagueGame, points: PointsScope, path: string, params: Record<string, string> = {}) {
  const query = new URLSearchParams(params);
  if (points === "2000" && path === "/games" && !query.has("points")) {
    query.set("points", String(FULL_POINTS_LEVEL));
  }
  const text = query.toString();
  return `${gamePath(scope, path)}${text ? `?${text}` : ""}`;
}

/** The most common value, ties alphabetical. Each use counts a value once. */
function topValue(values: string[][]): { name: string; count: number; tied: number } | null {
  const counts = new Map<string, number>();
  for (const group of values) {
    for (const value of new Set(group.filter((v) => v.trim() !== ""))) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (ranked.length === 0) return null;
  const [name, count] = ranked[0];
  return { name, count, tied: ranked.filter(([, n]) => n === count).length - 1 };
}

const jointNote = (tied: number) => (tied > 0 ? `, level with ${plural(tied, "other")}` : "");

/* Units */

export function mostTakenUnit(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const uses = listUses(scope, points, input);
  const top = topValue(uses.map((use) => entriesOf(use.list).map((unit) => unit.unitName)));
  if (!top) return null;
  return {
    id: "most-taken-unit",
    title: "Most taken unit",
    headline: top.name,
    subtitle: `In ${top.count} of ${plural(uses.length, "list")}${jointNote(top.tied)}`,
    href: browse(scope, points, "/games", { q: top.name }),
  };
}

export function mostTakenHero(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const uses = listUses(scope, points, input);
  const top = topValue(
    uses.map((use) => entriesOf(use.list).filter((unit) => unit.isHero === true).map((unit) => unit.unitName)),
  );
  if (!top) return null;
  return {
    id: "most-taken-hero",
    title: "Most taken hero",
    headline: top.name,
    subtitle: `In ${top.count} of ${plural(uses.length, "list")}${jointNote(top.tied)}`,
    href: browse(scope, points, "/games", { q: top.name }),
    needsHeroData: true,
  };
}

export function mostReinforcedUnit(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const counts = new Map<string, number>();
  for (const use of listUses(scope, points, input)) {
    for (const unit of entriesOf(use.list)) {
      if (unit.isReinforced) counts.set(unit.unitName, (counts.get(unit.unitName) ?? 0) + 1);
    }
  }
  const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (!top) return null;
  return {
    id: "most-reinforced-unit",
    title: "Most reinforced unit",
    headline: top[0],
    subtitle: `Reinforced ${plural(top[1], "time")}`,
    href: browse(scope, points, "/games", { q: top[0] }),
  };
}

export function highestPointsEntry(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  let best: { use: ListUse; unit: ArmyListUnit & { unitName: string }; points: number } | null = null;
  for (const use of listUses(scope, points, input)) {
    for (const unit of entriesOf(use.list)) {
      if (unit.points === null) continue;
      if (!best || unit.points > best.points) best = { use, unit, points: unit.points };
    }
  }
  if (!best) return null;
  return {
    id: "highest-points-entry",
    title: "Priciest single unit",
    headline: `${best.points} points`,
    subtitle: `${best.unit.unitName} in ${best.use.seat.player}'s list, ${gameTitle(best.use.game)}`,
    href: gamePath(scope, `/lists/${best.use.list.id}`),
  };
}

export function oneHitWonders(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const counts = new Map<string, number>();
  for (const use of listUses(scope, points, input)) {
    for (const name of new Set(entriesOf(use.list).map((unit) => unit.unitName))) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  const once = [...counts.entries()].filter(([, n]) => n === 1).map(([name]) => name).sort();
  if (once.length === 0) return null;
  return {
    id: "one-hit-wonders",
    title: "One-hit wonders",
    headline: plural(once.length, "unit"),
    subtitle: `Taken in only one list, of ${plural(counts.size, "unit")} seen`,
    href: browse(scope, points, "/units", { seen: "once" }),
  };
}

export function newestUnit(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const firsts = new Map<string, ListUse>();
  const ordered = listUses(scope, points, input).sort((a, b) =>
    compareGames(
      { gameId: a.game.id, playedOn: a.game.playedOn, gameNumber: a.game.gameNumber },
      { gameId: b.game.id, playedOn: b.game.playedOn, gameNumber: b.game.gameNumber },
    ),
  );
  for (const use of ordered) {
    for (const unit of entriesOf(use.list)) if (!firsts.has(unit.unitName)) firsts.set(unit.unitName, use);
  }
  if (firsts.size === 0) return null;
  // The unit whose first game is the latest, ties alphabetical.
  const [name, use] = [...firsts.entries()].sort(
    ([nameA, a], [nameB, b]) =>
      compareGames(
        { gameId: b.game.id, playedOn: b.game.playedOn, gameNumber: b.game.gameNumber },
        { gameId: a.game.id, playedOn: a.game.playedOn, gameNumber: a.game.gameNumber },
      ) || nameA.localeCompare(nameB),
  )[0];
  return {
    id: "newest-unit",
    title: "Newest unit on the table",
    headline: name,
    subtitle: `First taken by ${use.seat.player} in ${gameTitle(use.game)}, ${formatDate(use.game.playedOn)}`,
    href: gamePath(scope, `/games/${use.game.id}`),
  };
}

/** A player's most taken unit, for their profile. */
export function signatureUnit(
  scope: LeagueGame,
  points: PointsScope,
  input: SummaryInput,
  player: string,
): SummaryCard | null {
  const uses = listUses(scope, points, input).filter((use) => use.seat.player === player);
  const top = topValue(uses.map((use) => entriesOf(use.list).map((unit) => unit.unitName)));
  if (!top) return null;
  return {
    id: "signature-unit",
    title: "Signature unit",
    headline: top.name,
    subtitle: `In ${top.count} of ${player}'s ${plural(uses.length, "list")}${jointNote(top.tied)}`,
    href: browse(scope, points, "/games", { player, q: top.name }),
  };
}

/* Lists */

export function leanestWinningList(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const [best] = listUses(scope, points, input)
    .filter((use) => use.result === "win")
    .sort((a, b) => a.list.points - b.list.points || a.game.playedOn.localeCompare(b.game.playedOn));
  if (!best) return null;
  const level = best.game.pointsLevel === null ? "a game with no points level recorded" : `a ${best.game.pointsLevel}-point game`;
  return {
    id: "leanest-winning-list",
    title: "Leanest winning list",
    headline: `${best.list.points} points`,
    subtitle: `${best.seat.player} won ${gameTitle(best.game)}, ${level}`,
    href: gamePath(scope, `/lists/${best.list.id}`),
  };
}

export interface ShareResult {
  part: number;
  whole: number;
  share: number;
}

/** Hero entries as a share of unit entries whose hero status is known. */
export function heroShare(scope: LeagueGame, points: PointsScope, input: SummaryInput): ShareResult | null {
  const known = listUses(scope, points, input).flatMap((use) =>
    entriesOf(use.list).filter((unit) => unit.isHero !== null),
  );
  if (known.length === 0) return null;
  const heroes = known.filter((unit) => unit.isHero).length;
  return { part: heroes, whole: known.length, share: heroes / known.length };
}

export function heroShareCard(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const result = heroShare(scope, points, input);
  if (!result) return null;
  return {
    id: "hero-share",
    title: "Heroes v other units",
    headline: `${formatPercent(result.share)} heroes`,
    subtitle: `${result.part} of ${plural(result.whole, "unit entry", "unit entries")} with a known type`,
    href: browse(scope, points, "/units"),
    needsHeroData: true,
  };
}

/** Reinforced entries as a share of all unit entries. */
export function reinforcedShare(scope: LeagueGame, points: PointsScope, input: SummaryInput): ShareResult | null {
  const entries = listUses(scope, points, input).flatMap((use) => entriesOf(use.list));
  if (entries.length === 0) return null;
  const reinforced = entries.filter((unit) => unit.isReinforced).length;
  return { part: reinforced, whole: entries.length, share: reinforced / entries.length };
}

export function reinforcedShareCard(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const result = reinforcedShare(scope, points, input);
  if (!result) return null;
  return {
    id: "reinforced-share",
    title: "Units run reinforced",
    headline: formatPercent(result.share),
    subtitle: `${result.part} of ${plural(result.whole, "unit entry", "unit entries")}`,
    href: browse(scope, points, "/units"),
  };
}

const average = (values: number[]) =>
  values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
const oneDecimal = (value: number) => value.toFixed(1);

export function listAverages(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const uses = listUses(scope, points, input);
  if (uses.length === 0) return null;
  const unitCount = average(uses.map((use) => entriesOf(use.list).length))!;
  const regiments = average(
    uses.map((use) => new Set(use.list.units.filter((u) => u.kind === "unit").map((u) => u.regimentIndex)).size),
  )!;
  const drops = average(uses.flatMap((use) => dropsOf(use.list) ?? []));
  return {
    id: "list-averages",
    title: "Average list",
    headline: `${oneDecimal(unitCount)} units`,
    subtitle: `${oneDecimal(regiments)} regiments${drops === null ? "" : ` and ${oneDecimal(drops)} drops`}, from ${plural(uses.length, "list")}`,
    href: browse(scope, points, "/lists"),
  };
}

function commonChoice(
  scope: LeagueGame,
  points: PointsScope,
  input: SummaryInput,
  card: { id: string; title: string; noun: string },
  valuesOf: (use: ListUse) => (string | null)[],
): SummaryCard | null {
  const uses = listUses(scope, points, input);
  const withValue = uses.map((use) => valuesOf(use).filter((v): v is string => !!v?.trim()));
  const top = topValue(withValue);
  if (!top) return null;
  const n = withValue.filter((values) => values.length > 0).length;
  return {
    id: card.id,
    title: card.title,
    headline: top.name,
    subtitle: `In ${top.count} of ${plural(n, `list with ${card.noun}`, `lists with ${card.noun}`)}${jointNote(top.tied)}`,
    href: browse(scope, points, "/lists", { q: top.name }),
  };
}

export const mostCommonTacticCard = (scope: LeagueGame, points: PointsScope, input: SummaryInput) =>
  commonChoice(scope, points, input, { id: "common-tactic-card", title: "Most common battle tactic", noun: "recorded cards" }, (use) =>
    input.cardsByList.get(use.list.id) ?? [],
  );

export const mostCommonEnhancement = (scope: LeagueGame, points: PointsScope, input: SummaryInput) =>
  commonChoice(scope, points, input, { id: "common-enhancement", title: "Most common enhancement", noun: "enhancements" }, (use) =>
    use.list.units.flatMap((unit) => unit.enhancements.map((e) => e.name)),
  );

export const mostCommonTerrain = (scope: LeagueGame, points: PointsScope, input: SummaryInput) =>
  commonChoice(scope, points, input, { id: "common-terrain", title: "Most common faction terrain", noun: "terrain" }, (use) => [
    use.list.factionTerrain,
  ]);

export const mostCommonSpellLore = (scope: LeagueGame, points: PointsScope, input: SummaryInput) =>
  commonChoice(scope, points, input, { id: "common-spell-lore", title: "Most common spell lore", noun: "a spell lore" }, (use) => [
    use.list.spellLore,
  ]);

export const mostCommonManifestationLore = (scope: LeagueGame, points: PointsScope, input: SummaryInput) =>
  commonChoice(
    scope,
    points,
    input,
    { id: "common-manifestation-lore", title: "Most common manifestation lore", noun: "a manifestation lore" },
    (use) => [use.list.manifestationLore],
  );

/* Games */

export function totalGames(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const games = statsGames(scope, points, input.games);
  if (games.length === 0) return null;
  return {
    id: "total-games",
    title: "Games played",
    headline: String(games.length),
    subtitle: points === "2000" ? `At ${FULL_POINTS_LEVEL} points` : "At every points level",
    href: browse(scope, points, "/games"),
  };
}

export function thisMonth(
  scope: LeagueGame,
  points: PointsScope,
  input: SummaryInput,
  now: Date,
): SummaryCard | null {
  const month = now.toISOString().slice(0, 7);
  const games = statsGames(scope, points, input.games).filter((game) => game.playedOn.startsWith(month));
  if (games.length === 0) return null;
  const lists = new Set(
    games.flatMap((game) => game.seats.flatMap((seat) => (seat.listId === null ? [] : [seat.listId]))),
  );
  const label = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return {
    id: "this-month",
    title: "This month",
    headline: plural(games.length, "game"),
    subtitle: `and ${plural(lists.size, "list")} recorded in ${label}`,
    href: browse(scope, points, "/games", { from: `${month}-01`, to: `${month}-31` }),
  };
}

export function mostPlayedBattleplan(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  // A plan only counts as played on a High-confidence match.
  const known = statsGames(scope, points, input.games).filter(
    (game) => game.battleplan !== null && game.battleplanMatchConfidence === "High",
  );
  const top = topValue(known.map((game) => [game.battleplan!]));
  if (!top) return null;
  return {
    id: "most-played-battleplan",
    title: "Most played battleplan",
    headline: top.name,
    subtitle: `${plural(top.count, "game")} of ${known.length} with a known plan${jointNote(top.tied)}`,
    href: browse(scope, points, "/games", { plan: top.name }),
  };
}

export function mostPlayedFaction(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const entries = allPerspectives(scope, points, input.games).filter((entry) => entry.seat.faction !== null);
  const top = topValue(entries.map((entry) => [entry.seat.faction!]));
  if (!top) return null;
  const players = new Set(entries.filter((e) => e.seat.faction === top.name).map((e) => e.seat.player));
  return {
    id: "most-played-faction",
    title: "Most played faction",
    headline: top.name,
    subtitle: `${plural(top.count, "army", "armies")} from ${plural(players.size, "player")}${jointNote(top.tied)}`,
    href: browse(scope, points, "/games", { faction: top.name }),
  };
}

export function factionVariety(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const entries = allPerspectives(scope, points, input.games).filter((entry) => entry.seat.faction !== null);
  const factions = new Set(entries.map((entry) => entry.seat.faction));
  if (factions.size === 0) return null;
  return {
    id: "faction-variety",
    title: "Faction variety",
    headline: plural(factions.size, "faction"),
    subtitle: `Across ${plural(entries.length, "army", "armies")}`,
    href: browse(scope, points, "/head-to-head"),
  };
}

export function rulesSplit(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const listed = allPerspectives(scope, points, input.games).filter(
    (entry) => entry.seat.listId !== null && entry.seat.rulesSource !== null,
  );
  if (listed.length === 0) return null;
  const tome = listed.filter((entry) => entry.seat.rulesSource === "battletome").length;
  return {
    id: "rules-split",
    title: "Index v battletome",
    headline: `${formatPercent(tome / listed.length)} battletome`,
    subtitle: `${tome} battletome and ${listed.length - tome} index ${listed.length === 1 ? "army" : "armies"}`,
    href: browse(scope, points, "/games", { rules: "index" }),
  };
}

export function closestGame(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const [closest] = leagueRecords(scope, points, input.games).closestGames;
  if (!closest) return null;
  return {
    id: "closest-game",
    title: "Closest game",
    headline: `${closest.value} VP`,
    subtitle: `${closest.summary}, ${closest.label}`,
    href: gamePath(scope, `/games/${closest.gameId}`),
  };
}

export function mostPlayedPointsLevel(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const games = statsGames(scope, points, input.games);
  const top = topValue(games.flatMap((game) => (game.pointsLevel === null ? [] : [[String(game.pointsLevel)]])));
  if (!top) return null;
  return {
    id: "most-played-points-level",
    title: "Most played points level",
    headline: `${top.name} points`,
    subtitle: `${top.count} of ${plural(games.length, "game")}`,
    href: browse(scope, points, "/games", { points: top.name }),
  };
}

export interface FewerDrops {
  /** Games where both lists are known and their drops differ. */
  games: number;
  wins: number;
  ties: number;
  losses: number;
  /** Of the games with a known first player, how often the fewer-drop army went first. */
  wentFirst: number;
  firstKnown: number;
}

/**
 * How the army with fewer drops did against the army with more. Uses list
 * matches of High or Medium confidence, like the other list cards.
 */
export function fewerDrops(scope: LeagueGame, points: PointsScope, input: SummaryInput): FewerDrops | null {
  const byGame = new Map<number, ListUse[]>();
  for (const use of listUses(scope, points, input)) {
    byGame.set(use.game.id, [...(byGame.get(use.game.id) ?? []), use]);
  }
  const result: FewerDrops = { games: 0, wins: 0, ties: 0, losses: 0, wentFirst: 0, firstKnown: 0 };
  for (const pair of byGame.values()) {
    if (pair.length !== 2) continue;
    const [a, b] = pair.map((use) => ({ use, drops: dropsOf(use.list) }));
    if (a.drops === null || b.drops === null || a.drops === b.drops) continue;
    const fewer = a.drops < b.drops ? a.use : b.use;
    result.games += 1;
    if (fewer.result === "win") result.wins += 1;
    else if (fewer.result === "loss") result.losses += 1;
    else result.ties += 1;
    if (fewer.game.firstPlayer) {
      result.firstKnown += 1;
      if (fewer.game.firstPlayer === fewer.seat.player) result.wentFirst += 1;
    }
  }
  return result.games === 0 ? null : result;
}

export function fewerDropsCard(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  const result = fewerDrops(scope, points, input);
  if (!result) return null;
  return {
    id: "fewer-drops",
    title: "Fewer drops",
    headline: `Won ${result.wins} of ${result.games}`,
    subtitle: `Games the army with fewer drops (regiments, auxiliaries and Regiments of Renown) won, out of ${plural(result.games, "game")} where the drops differed`,
    href: browse(scope, points, "/armies"),
  };
}

/** Age of Sigmar only: how many wins were by 5 VP or more. */
export function victoryTypes(scope: LeagueGame, points: PointsScope, input: SummaryInput): SummaryCard | null {
  if (scope !== "aos") return null;
  const types = statsGames(scope, points, input.games).map(victoryType);
  const major = types.filter((type) => type === "major").length;
  const minor = types.filter((type) => type === "minor").length;
  if (major + minor === 0) return null;
  return {
    id: "victory-types",
    title: "Major victories",
    headline: `${major} of ${plural(major + minor, "win")}`,
    subtitle: `Won by 5 VP or more. The other ${minor} ${minor === 1 ? "was a minor victory" : "were minor victories"}`,
    href: browse(scope, points, "/games", { victory: "major" }),
  };
}

export interface SummaryGroups {
  units: SummaryCard[];
  lists: SummaryCard[];
  games: SummaryCard[];
}

/** Every card with data, grouped for the page. Empty cards are left out. */
export function summaryCards(
  scope: LeagueGame,
  points: PointsScope,
  input: SummaryInput,
  now: Date,
): SummaryGroups {
  const keep = (cards: (SummaryCard | null)[]) => cards.filter((card): card is SummaryCard => card !== null);
  return {
    units: keep([
      mostTakenUnit(scope, points, input),
      mostTakenHero(scope, points, input),
      mostReinforcedUnit(scope, points, input),
      highestPointsEntry(scope, points, input),
      oneHitWonders(scope, points, input),
      newestUnit(scope, points, input),
    ]),
    lists: keep([
      leanestWinningList(scope, points, input),
      heroShareCard(scope, points, input),
      reinforcedShareCard(scope, points, input),
      listAverages(scope, points, input),
      fewerDropsCard(scope, points, input),
      mostCommonTacticCard(scope, points, input),
      mostCommonEnhancement(scope, points, input),
      mostCommonTerrain(scope, points, input),
      mostCommonSpellLore(scope, points, input),
      mostCommonManifestationLore(scope, points, input),
    ]),
    games: keep([
      totalGames(scope, points, input),
      thisMonth(scope, points, input, now),
      mostPlayedBattleplan(scope, points, input),
      mostPlayedFaction(scope, points, input),
      factionVariety(scope, points, input),
      rulesSplit(scope, points, input),
      closestGame(scope, points, input),
      victoryTypes(scope, points, input),

      mostPlayedPointsLevel(scope, points, input),
    ]),
  };
}

/** True once every unit in these lists has a known hero status. */
export function heroDataComplete(lists: ArmyList[]): boolean {
  return lists.every((list) => entriesOf(list).every((unit) => unit.isHero !== null));
}
