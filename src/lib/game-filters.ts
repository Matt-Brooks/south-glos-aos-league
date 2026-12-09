import { MAJOR_VICTORY_MARGIN } from "./config";
import { forGame, gamePath, type LeagueGame } from "./game-scope";
import {
  filterGamesByRules,
  parseRulesFilter,
  winnerLabel,
  type GameView,
  type RulesFilter,
} from "./games";

export const SORT_KEYS = [
  "date",
  "game",
  "points",
  "plan",
  "winner",
  "margin",
] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDirection = "asc" | "desc";
type YesNo = "yes" | "no" | null;
export type VictoryType = "major" | "minor" | "draw";
const VICTORY_TYPES: readonly string[] = ["major", "minor", "draw"];

export interface GameFilters {
  q: string;
  player: string;
  faction: string;
  opponent: string;
  points: number | null;
  handbook: string;
  plan: string;
  winner: string;
  first: string;
  from: string;
  to: string;
  lists: YesNo;
  rounds: YesNo;
  rules: RulesFilter;
  /** Age of Sigmar only. */
  victory: VictoryType | null;
  sort: SortKey;
  dir: SortDirection;
}

export type RawSearchParams = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
const isoDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
const yesNo = (value: string): YesNo =>
  value === "yes" || value === "no" ? value : null;

/** Reads filters from the URL. Anything invalid is ignored. */
export function parseGameFilters(params: RawSearchParams): GameFilters {
  const points = one(params.points);
  const sort = one(params.sort) as SortKey;
  return {
    q: one(params.q),
    player: one(params.player),
    faction: one(params.faction),
    opponent: one(params.opponent),
    points: /^(1000|1250|1500|2000)$/.test(points) ? Number(points) : null,
    handbook: one(params.handbook),
    plan: one(params.plan),
    winner: one(params.winner),
    first: one(params.first),
    from: isoDate(one(params.from)),
    to: isoDate(one(params.to)),
    lists: yesNo(one(params.lists)),
    rounds: yesNo(one(params.rounds)),
    rules: parseRulesFilter(one(params.rules)),
    victory: VICTORY_TYPES.includes(one(params.victory))
      ? (one(params.victory) as VictoryType)
      : null,
    sort: SORT_KEYS.includes(sort) ? sort : "date",
    dir: one(params.dir) === "asc" ? "asc" : "desc",
  };
}

/** A clean, shareable query string that leaves out defaults. */
export function filtersToQuery(filters: GameFilters): string {
  const query = new URLSearchParams();
  const add = (key: string, value: string | number | null) => {
    if (value !== null && value !== "") query.set(key, String(value));
  };
  add("q", filters.q);
  add("player", filters.player);
  add("faction", filters.faction);
  add("opponent", filters.opponent);
  add("points", filters.points);
  add("handbook", filters.handbook);
  add("plan", filters.plan);
  add("winner", filters.winner);
  add("first", filters.first);
  add("from", filters.from);
  add("to", filters.to);
  add("lists", filters.lists);
  add("rounds", filters.rounds);
  add("rules", filters.rules === "all" ? null : filters.rules);
  add("victory", filters.victory);
  add("sort", filters.sort === "date" ? null : filters.sort);
  add("dir", filters.dir === "desc" ? null : filters.dir);
  return query.toString();
}

/** How many filters are on, excluding free-text search and sorting. */
export function activeFilterCount(filters: GameFilters): number {
  return [
    filters.player,
    filters.faction,
    filters.opponent,
    filters.points,
    filters.handbook,
    filters.plan,
    filters.winner,
    filters.first,
    filters.from,
    filters.to,
    filters.lists,
    filters.rounds,
    filters.rules === "all" ? null : filters.rules,
    filters.victory,
  ].filter(Boolean).length;
}

/** The URL for a column heading: flips direction if already sorted by it. */
export function sortHref(game: LeagueGame, filters: GameFilters, key: SortKey): string {
  const naturalDir: SortDirection =
    key === "plan" || key === "winner" ? "asc" : "desc";
  const dir =
    filters.sort === key
      ? filters.dir === "asc"
        ? "desc"
        : "asc"
      : naturalDir;
  const query = filtersToQuery({ ...filters, sort: key, dir });
  const path = gamePath(game, "/games");
  return query ? `${path}?${query}` : path;
}

/** Notes are admin-only, so public search must not match on them. */
export function buildSearchText(
  game: GameView,
  listText: Map<number, string>,
  includeNotes = false,
): string {
  return [
    ...(includeNotes ? [game.notes, game.battleplanMatchNotes, game.roundScoresNotes] : []),
    ...game.seats.flatMap((seat) => [
      seat.listName,
      includeNotes ? seat.listMatchNotes : null,
      seat.listId === null ? null : listText.get(seat.listId),
    ]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function matchesSeats(game: GameView, filters: GameFilters): boolean {
  const { player, faction, opponent } = filters;
  if (!player && !faction && !opponent) return true;
  // Player and faction describe one seat, and the opponent is the other seat.
  return game.seats.some(
    (seat) =>
      (!player || seat.player === player) &&
      (!faction || seat.faction === faction) &&
      (!opponent ||
        game.seats.some((other) => other !== seat && other.player === opponent)),
  );
}

export function applyGameFilters(
  scope: LeagueGame,
  games: GameView[],
  filters: GameFilters,
  listText: Map<number, string> = new Map(),
  includeNotes = false,
): GameView[] {
  const terms = filters.q.toLowerCase().split(/\s+/).filter(Boolean);

  return filterGamesByRules(forGame(scope, games), filters.rules).filter((game) => {
    if (!matchesSeats(game, filters)) return false;
    if (filters.points && game.pointsLevel !== filters.points) return false;
    if (filters.handbook && game.handbookYear !== filters.handbook) return false;
    if (filters.plan && game.battleplan !== filters.plan) return false;
    if (filters.winner && winnerLabel(game) !== filters.winner) return false;
    if (filters.first && game.firstPlayer !== filters.first) return false;
    if (filters.from && game.playedOn < filters.from) return false;
    if (filters.to && game.playedOn > filters.to) return false;
    if (filters.lists) {
      const hasList = game.seats.some((seat) => seat.listId !== null);
      if (hasList !== (filters.lists === "yes")) return false;
    }
    if (filters.rounds && game.hasRounds !== (filters.rounds === "yes")) {
      return false;
    }
    if (filters.victory && victoryType(game) !== filters.victory) return false;
    if (terms.length > 0) {
      const text = buildSearchText(game, listText, includeNotes);
      if (!terms.every((term) => text.includes(term))) return false;
    }
    return true;
  });
}

/** The winning margin, or null if either score is missing. */
export function gameMargin(game: GameView): number | null {
  const scores = game.seats.map((seat) => seat.score);
  if (scores.length !== 2 || scores.some((score) => score === null)) return null;
  return Math.abs(scores[0]! - scores[1]!);
}

/**
 * Age of Sigmar only: a win by MAJOR_VICTORY_MARGIN or more VP is a major
 * victory and a smaller win is a minor victory. Null for Spearhead and for
 * games without both scores.
 */
export function victoryType(game: GameView): VictoryType | null {
  if (game.mode !== "standard") return null;
  const margin = gameMargin(game);
  if (margin === null) return null;
  if (margin === 0) return "draw";
  return margin >= MAJOR_VICTORY_MARGIN ? "major" : "minor";
}

export const VICTORY_LABELS: Record<VictoryType, string> = {
  major: "Major victory",
  minor: "Minor victory",
  draw: "Tie",
};

function sortValue(game: GameView, key: SortKey): string | number | null {
  switch (key) {
    case "date":
      return game.playedOn;
    case "game":
      return game.gameNumber;
    case "points":
      return game.pointsLevel;
    case "plan":
      return game.battleplan;
    case "winner":
      return winnerLabel(game);
    case "margin":
      return gameMargin(game);
  }
}

/** Sorts by the chosen column. Missing values always go last. */
export function sortGames(
  games: GameView[],
  sort: SortKey,
  dir: SortDirection,
): GameView[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...games].sort((a, b) => {
    const left = sortValue(a, sort);
    const right = sortValue(b, sort);
    if (left === null || right === null) {
      if (left !== right) return left === null ? 1 : -1;
    } else if (left !== right) {
      const order =
        typeof left === "number" && typeof right === "number"
          ? left - right
          : String(left).localeCompare(String(right));
      if (order !== 0) return order * sign;
    }
    return b.playedOn.localeCompare(a.playedOn) || b.id - a.id;
  });
}

export interface FilterOptions {
  players: string[];
  factions: string[];
  points: number[];
  handbooks: string[];
  plans: string[];
  winners: string[];
  firstPlayers: string[];
}

export function filterOptions(scope: LeagueGame, input: GameView[]): FilterOptions {
  const games = forGame(scope, input);
  const unique = <T>(values: (T | null)[]) =>
    [...new Set(values.filter((value): value is T => value !== null))];
  const text = (values: (string | null)[]) => unique(values).sort();
  const players = text(games.flatMap((g) => g.seats.map((s) => s.player)));
  return {
    players,
    factions: text(games.flatMap((g) => g.seats.map((s) => s.faction))),
    points: unique(games.map((g) => g.pointsLevel)).sort((a, b) => a - b),
    handbooks: text(games.map((g) => g.handbookYear)),
    plans: text(games.map((g) => g.battleplan)),
    winners: [...players, "Tie"],
    firstPlayers: text(games.map((g) => g.firstPlayer)),
  };
}
