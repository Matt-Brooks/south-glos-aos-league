import type { GameMode, LeagueGame } from "../game-scope";
import { gameTitle, type GameView, type RoundRow } from "../games";
import type { PointsScope } from "../points-scope";
import { statsGames } from "../stats/scope";

export interface RoundLine {
  round: number;
  a: number;
  b: number;
  aObjectives: number | null;
  aTactics: number | null;
  bObjectives: number | null;
  bTactics: number | null;
}

/** A two-player game with all five rounds recorded for both players. */
export interface RoundGame {
  mode: GameMode;
  pointsLevel: number | null;
  gameId: number;
  label: string;
  playedOn: string;
  a: string;
  b: string;
  /** Null for a tie. */
  winner: string | null;
  lines: RoundLine[];
}

/** Keeps only games with complete round data, in the order given. */
export function buildRoundGames(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
  roundsByGame: Map<number, RoundRow[]>,
): RoundGame[] {
  return statsGames(scope, points, games).flatMap((game) => {
    if (game.seats.length !== 2) return [];
    const [seatA, seatB] = game.seats;
    const rows = roundsByGame.get(game.id) ?? [];
    const lines: RoundLine[] = [];
    for (let round = 1; round <= 5; round++) {
      const a = rows.find((r) => r.player === seatA.player && r.round === round);
      const b = rows.find((r) => r.player === seatB.player && r.round === round);
      if (!a || !b) return [];
      lines.push({
        round,
        a: a.total,
        b: b.total,
        aObjectives: a.objectives,
        aTactics: a.tactics,
        bObjectives: b.objectives,
        bTactics: b.tactics,
      });
    }
    return [
      {
        mode: game.mode,
        pointsLevel: game.pointsLevel,
        gameId: game.id,
        label: gameTitle(game),
        playedOn: game.playedOn,
        a: seatA.player,
        b: seatB.player,
        winner: game.seats.find((seat) => seat.isWinner)?.player ?? null,
        lines,
      },
    ];
  });
}

export interface UnderdogRound {
  round: number;
  /** Cumulative scores before this round. */
  before: { a: number; b: number };
  /** The player behind before this round. Null when level, as in round 1. */
  underdog: string | null;
  deficit: number;
  /** How the underdog did in this round. Null when there is no underdog. */
  result: "won" | "tied" | "lost" | null;
}

/** Finds the underdog before each round. Level scores mean no underdog. */
export function deriveUnderdogs(game: RoundGame): UnderdogRound[] {
  let a = 0;
  let b = 0;
  return game.lines.map((line) => {
    const before = { a, b };
    const underdog = a === b ? null : a < b ? game.a : game.b;
    let result: UnderdogRound["result"] = null;
    if (underdog) {
      const own = underdog === game.a ? line.a : line.b;
      const other = underdog === game.a ? line.b : line.a;
      result = own > other ? "won" : own < other ? "lost" : "tied";
    }
    a += line.a;
    b += line.b;
    return {
      round: line.round,
      before,
      underdog,
      deficit: Math.abs(before.a - before.b),
      result,
    };
  });
}

export interface Comeback {
  gameId: number;
  label: string;
  playedOn: string;
  winner: string;
  loser: string;
  /** The largest deficit the winner overcame. */
  deficit: number;
  /** The round the winner faced that deficit before. */
  beforeRound: number;
}

/** The winner's largest deficit, or null if they never trailed. */
export function findComeback(game: RoundGame): Comeback | null {
  if (!game.winner) return null;
  let worst: UnderdogRound | null = null;
  for (const round of deriveUnderdogs(game)) {
    if (round.underdog === game.winner && round.deficit > (worst?.deficit ?? 0)) {
      worst = round;
    }
  }
  if (!worst) return null;
  return {
    gameId: game.gameId,
    label: game.label,
    playedOn: game.playedOn,
    winner: game.winner,
    loser: game.winner === game.a ? game.b : game.a,
    deficit: worst.deficit,
    beforeRound: worst.round,
  };
}

export interface UnderdogByRound {
  round: number;
  /** Rounds that started with an underdog. */
  n: number;
  won: number;
  tied: number;
  lost: number;
  /** Times the underdog at this point went on to win the game. */
  wonGame: number;
}

export interface UnderdogInsight {
  games: number;
  /** Rounds 2 to 5 that started with one player behind. */
  n: number;
  /** Rounds 2 to 5 that started level. */
  levelRounds: number;
  won: number;
  tied: number;
  lost: number;
  wonGame: number;
  byRound: UnderdogByRound[];
  /** Games with a winner. */
  decisiveGames: number;
  /** Biggest first. */
  comebacks: Comeback[];
}

export function underdogInsight(
  scope: LeagueGame,
  points: PointsScope,
  input: RoundGame[],
): UnderdogInsight {
  const games = statsGames(scope, points, input);
  const byRound: UnderdogByRound[] = [2, 3, 4, 5].map((round) => ({
    round,
    n: 0,
    won: 0,
    tied: 0,
    lost: 0,
    wonGame: 0,
  }));
  let levelRounds = 0;

  for (const game of games) {
    for (const round of deriveUnderdogs(game)) {
      if (round.round === 1) continue;
      if (!round.underdog) {
        levelRounds++;
        continue;
      }
      const row = byRound[round.round - 2];
      row.n++;
      if (round.result === "won") row.won++;
      else if (round.result === "tied") row.tied++;
      else row.lost++;
      if (game.winner === round.underdog) row.wonGame++;
    }
  }

  const sum = (key: "n" | "won" | "tied" | "lost" | "wonGame") =>
    byRound.reduce((total, row) => total + row[key], 0);

  return {
    games: games.length,
    n: sum("n"),
    levelRounds,
    won: sum("won"),
    tied: sum("tied"),
    lost: sum("lost"),
    wonGame: sum("wonGame"),
    byRound,
    decisiveGames: games.filter((game) => game.winner).length,
    comebacks: games
      .flatMap((game) => findComeback(game) ?? [])
      .sort((x, y) => y.deficit - x.deficit || x.playedOn.localeCompare(y.playedOn)),
  };
}

export interface RoundTwoLeaders {
  /** Games with a leader after round 2. */
  n: number;
  won: number;
  drew: number;
  lost: number;
  blown: { gameId: number; label: string; player: string; lead: number; winner: string }[];
}

/** How often the player ahead after round 2 went on to win. */
export function roundTwoLeaders(
  scope: LeagueGame,
  points: PointsScope,
  input: RoundGame[],
): RoundTwoLeaders {
  const games = statsGames(scope, points, input);
  const result: RoundTwoLeaders = { n: 0, won: 0, drew: 0, lost: 0, blown: [] };
  for (const game of games) {
    const a = game.lines[0].a + game.lines[1].a;
    const b = game.lines[0].b + game.lines[1].b;
    if (a === b) continue;
    const leader = a > b ? game.a : game.b;
    result.n++;
    if (!game.winner) result.drew++;
    else if (game.winner === leader) result.won++;
    else {
      result.lost++;
      result.blown.push({
        gameId: game.gameId,
        label: game.label,
        player: leader,
        lead: Math.abs(a - b),
        winner: game.winner,
      });
    }
  }
  result.blown.sort((x, y) => y.lead - x.lead);
  return result;
}

export interface RoundSwing {
  gameId: number;
  label: string;
  round: number;
  player: string;
  opponent: string;
  scored: number;
  conceded: number;
  swing: number;
  /** True when this round took the lead from the other player. */
  flippedLead: boolean;
}

/** Every round by its margin, biggest first. */
export function roundSwings(
  scope: LeagueGame,
  points: PointsScope,
  input: RoundGame[],
): RoundSwing[] {
  const games = statsGames(scope, points, input);
  const swings: RoundSwing[] = [];
  for (const game of games) {
    let a = 0;
    let b = 0;
    for (const line of game.lines) {
      const beforeLead = Math.sign(a - b);
      a += line.a;
      b += line.b;
      const afterLead = Math.sign(a - b);
      if (line.a === line.b) continue;
      const aWon = line.a > line.b;
      swings.push({
        gameId: game.gameId,
        label: game.label,
        round: line.round,
        player: aWon ? game.a : game.b,
        opponent: aWon ? game.b : game.a,
        scored: aWon ? line.a : line.b,
        conceded: aWon ? line.b : line.a,
        swing: Math.abs(line.a - line.b),
        flippedLead: beforeLead !== 0 && afterLead !== 0 && beforeLead !== afterLead,
      });
    }
  }
  return swings.sort(
    (x, y) => y.swing - x.swing || x.gameId - y.gameId || x.round - y.round,
  );
}
