import type { ArmyList } from "../armies/types";
import type { LeagueGame } from "../game-scope";
import type { GameView, RoundRow } from "../games";
import { buildRoundGames, findComeback, type Comeback } from "../insight-cards/underdog";
import type { PointsScope } from "../points-scope";
import { playerStreaks } from "../stats/league";
import { byDateAscending, playerGames, playersIn, statsGames, type PlayerGame } from "../stats/scope";
import type { FirstSeenInfo } from "../units/types";
import { fieldedUnitCounts, pickBestGame, ranked, type BestGame, type Favourite } from "./season";

/**
 * Season Wrapped: one player's handbook year in numbers. Age of Sigmar only.
 * Every part is a personal fact, never a ranking, and has no Elo. Each part is
 * null when there's nothing to show, and the story leaves it out.
 */

export interface WrappedInput {
  games: GameView[];
  roundsByGame: Map<number, RoundRow[]>;
  lists: ArmyList[];
  /** First appearances by list unit id, from `fetchFirstSeen`. */
  firstSeen: Map<number, FirstSeenInfo>;
}

export interface WrappedRecord {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  /** Null when no game has a score. */
  vpTotal: number | null;
  vpAverage: number | null;
  scoredGames: number;
  firstTurns: number;
}

export interface WrappedUnits {
  /** Most fielded first, then by name. */
  fielded: Favourite[];
  distinct: number;
  /** Armies with a High-confidence list, the base for the counts. */
  armies: number;
}

export interface WrappedDebut {
  name: string;
  gameId: number;
  gameLabel: string;
  playedOn: string;
  newVariantOf: string | null;
}

export interface WrappedGame extends BestGame {
  opponent: string;
  result: "win" | "loss" | "tie";
}

export interface WrappedOpponent {
  name: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface WrappedPlan {
  plan: Favourite;
  /** Games with a High-confidence plan, the base for the count. */
  counted: number;
}

export interface PlayerWrapped {
  player: string;
  year: string;
  record: WrappedRecord;
  /** Most played first, then by name. */
  factions: Favourite[];
  units: WrappedUnits | null;
  debuts: WrappedDebut[] | null;
  winRun: number | null;
  gameOfSeason: WrappedGame | null;
  comeback: Comeback | null;
  opponent: WrappedOpponent | null;
  plan: WrappedPlan | null;
}

/** The season's games inside the points scope, oldest first. */
export function wrappedSeasonGames(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
  year: string,
): GameView[] {
  return statsGames(scope, points, games)
    .filter((game) => game.handbookYear === year)
    .sort(byDateAscending);
}

/** Everyone with a game in the season, in name order. */
export function wrappedPlayers(scope: LeagueGame, points: PointsScope, games: GameView[], year: string): string[] {
  return playersIn(scope, wrappedSeasonGames(scope, points, games, year));
}

const tally = (entries: PlayerGame[]) => ({
  wins: entries.filter((entry) => entry.result === "win").length,
  draws: entries.filter((entry) => entry.result === "tie").length,
  losses: entries.filter((entry) => entry.result === "loss").length,
});

export function wrappedRecord(mine: PlayerGame[]): WrappedRecord {
  const scores = mine.flatMap((entry) => (entry.seat.score === null ? [] : [entry.seat.score]));
  const total = scores.reduce((sum, score) => sum + score, 0);
  return {
    games: mine.length,
    ...tally(mine),
    vpTotal: scores.length === 0 ? null : total,
    vpAverage: scores.length === 0 ? null : Math.round((total / scores.length) * 10) / 10,
    scoredGames: scores.length,
    firstTurns: mine.filter((entry) => entry.seat.isFirst).length,
  };
}

export function wrappedFactions(mine: PlayerGame[]): Favourite[] {
  const counts = new Map<string, number>();
  for (const { seat } of mine) {
    if (seat.faction) counts.set(seat.faction, (counts.get(seat.faction) ?? 0) + 1);
  }
  return ranked(counts);
}

export function wrappedUnits(season: GameView[], lists: ArmyList[], player: string): WrappedUnits | null {
  const counts = fieldedUnitCounts(season, lists);
  const own = counts.byPlayer.get(player);
  if (!own || own.size === 0) return null;
  return { fielded: ranked(own), distinct: own.size, armies: counts.armiesByPlayer.get(player) ?? 0 };
}

/** Units this player brought to the table first, in a game of this season. */
export function wrappedDebuts(
  season: GameView[],
  lists: ArmyList[],
  firstSeen: Map<number, FirstSeenInfo>,
  player: string,
): WrappedDebut[] | null {
  const seasonIds = new Set(season.map((game) => game.id));
  const seen = new Set<string>();
  const debuts: WrappedDebut[] = [];
  for (const list of lists) {
    for (const unit of list.units) {
      const info = unit.firstSeen ? firstSeen.get(unit.listUnitId) : undefined;
      if (!info || info.player !== player || !seasonIds.has(info.gameId)) continue;
      const name = unit.unitName ?? unit.name;
      if (seen.has(name)) continue;
      seen.add(name);
      debuts.push({ name, gameId: info.gameId, gameLabel: info.gameLabel, playedOn: info.playedOn, newVariantOf: info.newVariantOf });
    }
  }
  if (debuts.length === 0) return null;
  return debuts.sort((a, b) => a.playedOn.localeCompare(b.playedOn) || a.gameId - b.gameId || a.name.localeCompare(b.name));
}

/** The longest run of wins in a row, when it's at least two. */
export function wrappedWinRun(scope: LeagueGame, points: PointsScope, season: GameView[], player: string): number | null {
  const { longestWin } = playerStreaks(scope, points, season, player);
  return longestWin >= 2 ? longestWin : null;
}

/** The player's game with the most lead changes, as the season page picks its game of the season. */
export function wrappedGameOfSeason(
  scope: LeagueGame,
  points: PointsScope,
  mine: PlayerGame[],
  roundsByGame: Map<number, RoundRow[]>,
): WrappedGame | null {
  const roundGames = buildRoundGames(scope, points, mine.map((entry) => entry.game), roundsByGame);
  const best = pickBestGame(scope, points, roundGames);
  if (!best) return null;
  const entry = mine.find((item) => item.game.id === best.gameId)!;
  return { ...best, opponent: entry.opponent.player, result: entry.result };
}

/** The player's largest comeback win, ties to the earlier game. */
export function wrappedComeback(
  scope: LeagueGame,
  points: PointsScope,
  mine: PlayerGame[],
  roundsByGame: Map<number, RoundRow[]>,
  player: string,
): Comeback | null {
  const comebacks = buildRoundGames(scope, points, mine.map((entry) => entry.game), roundsByGame)
    .map(findComeback)
    .filter((comeback): comeback is Comeback => comeback !== null && comeback.winner === player)
    .sort((a, b) => b.deficit - a.deficit || a.playedOn.localeCompare(b.playedOn) || a.gameId - b.gameId);
  return comebacks[0] ?? null;
}

/** The opponent faced most, ties by name, with the record against them. */
export function wrappedOpponent(mine: PlayerGame[]): WrappedOpponent | null {
  const byOpponent = new Map<string, PlayerGame[]>();
  for (const entry of mine) {
    byOpponent.set(entry.opponent.player, [...(byOpponent.get(entry.opponent.player) ?? []), entry]);
  }
  const [first] = [...byOpponent.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  if (!first) return null;
  const [name, games] = first;
  return { name, games: games.length, ...tally(games) };
}

/** The battleplan played most, from High-confidence plans only. */
export function wrappedPlan(mine: PlayerGame[]): WrappedPlan | null {
  const counts = new Map<string, number>();
  for (const { game } of mine) {
    if (game.battleplan && game.battleplanMatchConfidence === "High") {
      counts.set(game.battleplan, (counts.get(game.battleplan) ?? 0) + 1);
    }
  }
  const [plan] = ranked(counts);
  if (!plan) return null;
  return { plan, counted: [...counts.values()].reduce((sum, n) => sum + n, 0) };
}

/** One player's Wrapped, or null when they have no game in the season. */
export function playerWrapped(
  scope: LeagueGame,
  points: PointsScope,
  input: WrappedInput,
  player: string,
  year: string,
): PlayerWrapped | null {
  const season = wrappedSeasonGames(scope, points, input.games, year);
  const mine = playerGames(scope, points, season, player);
  if (mine.length === 0) return null;
  return {
    player,
    year,
    record: wrappedRecord(mine),
    factions: wrappedFactions(mine),
    units: wrappedUnits(season, input.lists, player),
    debuts: wrappedDebuts(season, input.lists, input.firstSeen, player),
    winRun: wrappedWinRun(scope, points, season, player),
    gameOfSeason: wrappedGameOfSeason(scope, points, mine, input.roundsByGame),
    comeback: wrappedComeback(scope, points, mine, input.roundsByGame, player),
    opponent: wrappedOpponent(mine),
    plan: wrappedPlan(mine),
  };
}
