import type { LeagueGame } from "../game-scope";
import { gameTitle, type GameView } from "../games";
import type { PointsScope } from "../points-scope";
import { playersIn, seatResult, statsGames, type GameResult } from "./scope";

export const ELO_START = 1000;
export const ELO_K = 32;

const RESULT_POINTS: Record<GameResult, number> = { win: 1, tie: 0.5, loss: 0 };

/** The chance of A beating B, between 0 and 1. */
export function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + 10 ** ((ratingB - ratingA) / 400));
}

/** New ratings for A and B. Points are shared, so the total never changes. */
export function updateElo(
  ratingA: number,
  ratingB: number,
  resultA: GameResult,
  k = ELO_K,
): [number, number] {
  const change = k * (RESULT_POINTS[resultA] - expectedScore(ratingA, ratingB));
  return [ratingA + change, ratingB - change];
}

export interface EloStep {
  /** 0 is the starting point, then one step per game. */
  index: number;
  gameId: number | null;
  label: string;
  playedOn: string | null;
  ratings: Record<string, number>;
}

export interface EloRow {
  player: string;
  rating: number;
  peak: number;
  n: number;
}

export interface EloHistory {
  steps: EloStep[];
  /** Highest rating first. */
  final: EloRow[];
}

/** Replays games in the order given. Pass them oldest first. */
export function eloHistory(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
  players: string[] = playersIn(scope, statsGames(scope, points, games)),
): EloHistory {
  const ratings: Record<string, number> = Object.fromEntries(
    players.map((player) => [player, ELO_START]),
  );
  const peaks = { ...ratings };
  const played: Record<string, number> = Object.fromEntries(
    players.map((player) => [player, 0]),
  );
  const steps: EloStep[] = [
    { index: 0, gameId: null, label: "Start", playedOn: null, ratings: { ...ratings } },
  ];

  for (const game of statsGames(scope, points, games)) {
    if (game.seats.length !== 2) continue;
    const [a, b] = game.seats;
    if (ratings[a.player] === undefined || ratings[b.player] === undefined) {
      continue;
    }
    const [nextA, nextB] = updateElo(
      ratings[a.player],
      ratings[b.player],
      seatResult(a, b),
    );
    ratings[a.player] = nextA;
    ratings[b.player] = nextB;
    for (const seat of [a, b]) {
      played[seat.player] += 1;
      peaks[seat.player] = Math.max(peaks[seat.player], ratings[seat.player]);
    }
    steps.push({
      index: steps.length,
      gameId: game.id,
      label: gameTitle(game),
      playedOn: game.playedOn,
      ratings: { ...ratings },
    });
  }

  return {
    steps,
    final: players
      .map((player) => ({
        player,
        rating: ratings[player],
        peak: peaks[player],
        n: played[player],
      }))
      .sort((x, y) => y.rating - x.rating || x.player.localeCompare(y.player)),
  };
}
