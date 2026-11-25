import type { LeagueGame } from "../game-scope";
import type { PointsScope } from "../points-scope";
import type { ArmyList } from "../armies/types";
import type { GameView, RoundRow } from "../games";
import { buildRoundGames, type RoundGame } from "../insight-cards/underdog";
import { eloHistory } from "../stats/elo";
import { leagueTable, type LeagueRow } from "../stats/league";
import { byDateAscending, playersIn, statsGames } from "../stats/scope";

export interface RatingChange {
  player: string;
  start: number;
  end: number;
  change: number;
  n: number;
}

export interface BestGame {
  gameId: number;
  label: string;
  playedOn: string;
  summary: string;
  leadChanges: number;
  margin: number;
}

export interface Favourite {
  name: string;
  n: number;
}

export interface PlayerFavourite {
  player: string;
  /** Everyone tied for most games. */
  units: string[];
  n: number;
}

export interface SeasonRecap {
  year: string;
  games: number;
  table: LeagueRow[];
  ratings: RatingChange[];
  bestGame: BestGame | null;
  /** Games with all five rounds, the pool for best game. */
  gamesWithRounds: number;
  units: Favourite[];
  playerUnits: PlayerFavourite[];
  /** Armies played with a High-confidence list, the base for unit counts. */
  armiesCounted: number;
  armiesExcluded: number;
  plans: Favourite[];
  plansCounted: number;
  plansExcluded: number;
}

/** How many times the lead passed from one player to the other. */
export function leadChanges(game: RoundGame): number {
  let a = 0;
  let b = 0;
  let leader = 0;
  let changes = 0;
  for (const line of game.lines) {
    a += line.a;
    b += line.b;
    const now = Math.sign(a - b);
    if (now !== 0) {
      if (leader !== 0 && now !== leader) changes++;
      leader = now;
    }
  }
  return changes;
}

/** Most lead changes, then the closest result, then the highest scoring, then earliest. */
export function pickBestGame(
  scope: LeagueGame,
  points: PointsScope,
  input: RoundGame[],
): BestGame | null {
  const games = statsGames(scope, points, input);
  const ranked = games
    .map((game) => {
      const a = game.lines.reduce((sum, line) => sum + line.a, 0);
      const b = game.lines.reduce((sum, line) => sum + line.b, 0);
      return {
        gameId: game.gameId,
        label: game.label,
        playedOn: game.playedOn,
        summary: `${game.a} ${a} v ${game.b} ${b}`,
        leadChanges: leadChanges(game),
        margin: Math.abs(a - b),
        combined: a + b,
      };
    })
    .sort(
      (x, y) =>
        y.leadChanges - x.leadChanges ||
        x.margin - y.margin ||
        y.combined - x.combined ||
        x.playedOn.localeCompare(y.playedOn) ||
        x.gameId - y.gameId,
    );
  if (ranked.length === 0) return null;
  const { combined: _combined, ...best } = ranked[0];
  return best;
}

/**
 * Ratings carry across seasons, so this replays every standard game and reads
 * each player's rating either side of this season's games.
 */
export function seasonRatings(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
  year: string,
): RatingChange[] {
  const ordered = statsGames(scope, points, games).sort(byDateAscending);
  const season = ordered.filter((game) => game.handbookYear === year);
  if (season.length === 0) return [];
  const { steps } = eloHistory(scope, points, ordered);
  const seasonIds = new Set(season.map((game) => game.id));
  const inSeason = steps.filter((step) => step.gameId !== null && seasonIds.has(step.gameId));
  if (inSeason.length === 0) return [];
  const before = steps[inSeason[0].index - 1].ratings;
  const after = inSeason[inSeason.length - 1].ratings;
  return playersIn(scope, season)
    .map((player) => ({
      player,
      start: before[player],
      end: after[player],
      change: after[player] - before[player],
      n: season.filter((game) => game.seats.some((seat) => seat.player === player)).length,
    }))
    .sort((a, b) => b.change - a.change || a.player.localeCompare(b.player));
}

export const ranked = (counts: Map<string, number>): Favourite[] =>
  [...counts.entries()]
    .map(([name, n]) => ({ name, n }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));

const bump = (counts: Map<string, number>, key: string) =>
  counts.set(key, (counts.get(key) ?? 0) + 1);

export interface FieldedUnits {
  /** Games each unit was fielded in, across everyone. */
  all: Map<string, number>;
  /** The same for each player. */
  byPlayer: Map<string, Map<string, number>>;
  /** Armies with a High-confidence list, for each player. */
  armiesByPlayer: Map<string, number>;
  armiesCounted: number;
  armiesExcluded: number;
}

/**
 * Counts the games each unit was fielded in. Only High-confidence lists count,
 * as for every season favourite. A unit is counted under its canonical name,
 * and once per army even if the list takes it twice.
 */
export function fieldedUnitCounts(season: GameView[], lists: ArmyList[]): FieldedUnits {
  const listById = new Map(lists.map((list) => [list.id, list]));
  const result: FieldedUnits = {
    all: new Map(),
    byPlayer: new Map(),
    armiesByPlayer: new Map(),
    armiesCounted: 0,
    armiesExcluded: 0,
  };
  for (const game of season) {
    for (const seat of game.seats) {
      const list = seat.listId === null ? undefined : listById.get(seat.listId);
      if (!list || seat.listMatchConfidence !== "High") {
        result.armiesExcluded++;
        continue;
      }
      result.armiesCounted++;
      bump(result.armiesByPlayer, seat.player);
      const names = new Set(list.units.filter((u) => u.kind === "unit").map((u) => u.unitName ?? u.name));
      const own = result.byPlayer.get(seat.player) ?? new Map<string, number>();
      for (const name of names) {
        bump(result.all, name);
        bump(own, name);
      }
      result.byPlayer.set(seat.player, own);
    }
  }
  return result;
}

export function seasonRecap(
  scope: LeagueGame,
  points: PointsScope,
  allGames: GameView[],
  roundsByGame: Map<number, RoundRow[]>,
  lists: ArmyList[],
  year: string,
): SeasonRecap {
  const standard = statsGames(scope, points, allGames);
  const season = standard
    .filter((game) => game.handbookYear === year)
    .sort(byDateAscending);
  const roundGames = buildRoundGames(scope, points, season, roundsByGame);
  const { all: unitCounts, byPlayer, armiesCounted, armiesExcluded } = fieldedUnitCounts(season, lists);

  const planCounts = new Map<string, number>();
  let plansCounted = 0;
  for (const game of season) {
    if (game.battleplan && game.battleplanMatchConfidence === "High") {
      bump(planCounts, game.battleplan);
      plansCounted++;
    }
  }

  return {
    year,
    games: season.length,
    table: leagueTable(scope, points, season),
    ratings: seasonRatings(scope, points, standard, year),
    bestGame: pickBestGame(scope, points, roundGames),
    gamesWithRounds: roundGames.length,
    units: ranked(unitCounts).slice(0, 5),
    playerUnits: [...byPlayer.entries()]
      .map(([player, counts]) => {
        const order = ranked(counts);
        const n = order[0]?.n ?? 0;
        return { player, n, units: order.filter((unit) => unit.n === n).map((unit) => unit.name) };
      })
      .sort((a, b) => a.player.localeCompare(b.player)),
    armiesCounted,
    armiesExcluded,
    plans: ranked(planCounts).slice(0, 5),
    plansCounted,
    plansExcluded: season.length - plansCounted,
  };
}
