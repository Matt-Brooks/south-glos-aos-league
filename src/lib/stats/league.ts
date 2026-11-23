import type { LeagueGame } from "../game-scope";
import { gameTitle, type GameView } from "../games";
import type { PointsScope } from "../points-scope";
import { tally, type Tally } from "./record";
import { playerGames, playersIn, statsGames, type GameResult } from "./scope";

export interface LeagueRow {
  player: string;
  tally: Tally;
}

/** Best win rate first, then most games, then name. */
export function leagueTable(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
  players: string[] = playersIn(scope, statsGames(scope, points, games)),
): LeagueRow[] {
  return players
    .map((player) => ({
      player,
      tally: tally(scope, points, playerGames(scope, points, games, player)),
    }))
    .sort(
      (a, b) =>
        (b.tally.winRate ?? -1) - (a.tally.winRate ?? -1) ||
        b.tally.n - a.tally.n ||
        a.player.localeCompare(b.player),
    );
}

export interface GameRecord {
  gameId: number;
  label: string;
  playedOn: string;
  summary: string;
  value: number;
}

export interface Records {
  /** Games with both scores, the n behind every record here. */
  scoredGames: number;
  biggestWins: GameRecord[];
  closestGames: GameRecord[];
  highestScores: GameRecord[];
  lowestScores: GameRecord[];
}

/** Every entry sharing the best value, because records can be tied. */
function allBest(records: GameRecord[], pick: "max" | "min"): GameRecord[] {
  if (records.length === 0) return [];
  const values = records.map((record) => record.value);
  const best = pick === "max" ? Math.max(...values) : Math.min(...values);
  return records.filter((record) => record.value === best);
}

export function leagueRecords(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
): Records {
  const scored = statsGames(scope, points, games).filter(
    (game) =>
      game.seats.length === 2 && game.seats.every((seat) => seat.score !== null),
  );

  const margins = scored.map((game) => {
    const [a, b] = [...game.seats].sort((x, y) => y.score! - x.score!);
    return {
      gameId: game.id,
      label: gameTitle(game),
      playedOn: game.playedOn,
      summary: `${a.player} ${a.score} v ${b.player} ${b.score}`,
      value: a.score! - b.score!,
    };
  });

  const scores = scored.flatMap((game) =>
    game.seats.map((seat) => {
      const opponent = game.seats.find((other) => other !== seat)!;
      return {
        gameId: game.id,
        label: gameTitle(game),
        playedOn: game.playedOn,
        summary: `${seat.player} ${seat.score} v ${opponent.player} ${opponent.score}`,
        value: seat.score!,
      };
    }),
  );

  return {
    scoredGames: scored.length,
    biggestWins: allBest(margins, "max"),
    closestGames: allBest(margins, "min"),
    highestScores: allBest(scores, "max"),
    lowestScores: allBest(scores, "min"),
  };
}

export interface Streaks {
  player: string;
  n: number;
  longestWin: number;
  longestLoss: number;
  current: { result: GameResult; length: number } | null;
}

/** Streaks in date order. A tie ends a winning or losing streak. */
export function playerStreaks(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
  player: string,
): Streaks {
  const results = playerGames(scope, points, games, player).map((entry) => entry.result);
  let longestWin = 0;
  let longestLoss = 0;
  let run = 0;
  let previous: GameResult | null = null;

  for (const result of results) {
    run = result === previous ? run + 1 : 1;
    previous = result;
    if (result === "win") longestWin = Math.max(longestWin, run);
    if (result === "loss") longestLoss = Math.max(longestLoss, run);
  }

  return {
    player,
    n: results.length,
    longestWin,
    longestLoss,
    current: previous ? { result: previous, length: run } : null,
  };
}

export function leagueStreaks(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
  players: string[] = playersIn(scope, statsGames(scope, points, games)),
): Streaks[] {
  return players.map((player) => playerStreaks(scope, points, games, player));
}
