import type { LeagueGame } from "../game-scope";
import type { GameView } from "../games";
import type { PointsScope } from "../points-scope";
import { perspectives, playersIn, statsGames, type PlayerGame } from "./scope";

export interface MatrixCell {
  n: number;
  wins: number;
  losses: number;
  ties: number;
}

export interface Matrix {
  labels: string[];
  /** Cells by row then column, from the row's point of view. */
  cells: Record<string, Record<string, MatrixCell>>;
  /** Games used in the matrix. */
  n: number;
}

const emptyCell = (): MatrixCell => ({ n: 0, wins: 0, losses: 0, ties: 0 });

function addResult(cell: MatrixCell, entry: PlayerGame) {
  cell.n += 1;
  if (entry.result === "win") cell.wins += 1;
  else if (entry.result === "loss") cell.losses += 1;
  else cell.ties += 1;
}

function buildMatrix(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
  labels: string[],
  keyOf: (seat: PlayerGame["seat"]) => string | null,
): Matrix {
  const cells: Matrix["cells"] = Object.fromEntries(
    labels.map((row) => [
      row,
      Object.fromEntries(labels.map((column) => [column, emptyCell()])),
    ]),
  );
  let n = 0;

  for (const game of statsGames(scope, points, games)) {
    const sides = perspectives(scope, game);
    const keys = sides.map((side) => keyOf(side.seat));
    if (sides.length !== 2 || keys.some((key) => key === null || !cells[key])) {
      continue;
    }
    n += 1;
    if (keys[0] === keys[1]) {
      // A mirror match has one winner and one loser in the same cell, so it
      // is counted once as a game with no win or loss for that row.
      const cell = cells[keys[0]!][keys[0]!];
      cell.n += 1;
      cell.ties += sides[0].result === "tie" ? 1 : 0;
      continue;
    }
    sides.forEach((side, i) => {
      addResult(cells[keys[i]!][keys[1 - i]!], side);
    });
  }
  return { labels, cells, n };
}

export function playerMatrix(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
  players: string[] = playersIn(scope, statsGames(scope, points, games)),
): Matrix {
  return buildMatrix(scope, points, games, [...players].sort(), (seat) => seat.player);
}

/** Only factions that appear in these games, with games lacking one skipped. */
export function factionMatrix(scope: LeagueGame, points: PointsScope, games: GameView[]): Matrix {
  const labels = [
    ...new Set(
      statsGames(scope, points, games).flatMap((game) =>
        game.seats.flatMap((seat) => (seat.faction ? [seat.faction] : [])),
      ),
    ),
  ].sort();
  return buildMatrix(scope, points, games, labels, (seat) => seat.faction);
}
