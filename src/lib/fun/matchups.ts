import type { LeagueGame } from "../game-scope";
import type { GameView } from "../games";
import type { PointsScope } from "../points-scope";
import { statsGames } from "../stats/scope";

export interface Pairing {
  a: string;
  b: string;
  /** Games these two have played in the games given. */
  n: number;
  lastPlayed: string | null;
}

export interface FactionPairing {
  aFaction: string;
  bFaction: string;
  /** Times these two factions have met, whoever played them. */
  timesMet: number;
}

const samePair = (game: GameView, a: string, b: string) => {
  const names = game.seats.map((seat) => seat.player);
  return game.seats.length === 2 && names.includes(a) && names.includes(b);
};

/** Every pairing of the available players: never played first, then least played, then longest ago. */
export function suggestPairings(
  scope: LeagueGame,
  points: PointsScope,
  input: GameView[],
  available: string[],
): Pairing[] {
  const games = statsGames(scope, points, input);
  const players = [...new Set(available)].sort((x, y) => x.localeCompare(y));
  const pairings: Pairing[] = [];
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const met = games.filter((game) => samePair(game, players[i], players[j]));
      pairings.push({
        a: players[i],
        b: players[j],
        n: met.length,
        lastPlayed: met.reduce<string | null>(
          (latest, game) => (!latest || game.playedOn > latest ? game.playedOn : latest),
          null,
        ),
      });
    }
  }
  return pairings.sort(
    (x, y) =>
      x.n - y.n ||
      (x.lastPlayed ?? "").localeCompare(y.lastPlayed ?? "") ||
      x.a.localeCompare(y.a) ||
      x.b.localeCompare(y.b),
  );
}

const factionsOf = (games: GameView[], player: string) => [
  ...new Set(
    games.flatMap((game) =>
      game.seats.flatMap((seat) => (seat.player === player && seat.faction ? [seat.faction] : [])),
    ),
  ),
];

/**
 * Faction matchups for variety, from armies each player has already fielded.
 * Mirrors are left out and the least-seen matchups come first.
 */
export function suggestFactionPairings(
  scope: LeagueGame,
  points: PointsScope,
  input: GameView[],
  a: string,
  b: string,
  limit = 2,
): FactionPairing[] {
  const games = statsGames(scope, points, input);
  const timesMet = (x: string, y: string) =>
    games.filter((game) => {
      const factions = game.seats.map((seat) => seat.faction);
      return game.seats.length === 2 && factions.includes(x) && factions.includes(y);
    }).length;

  return factionsOf(games, a)
    .flatMap((aFaction) =>
      factionsOf(games, b)
        .filter((bFaction) => bFaction !== aFaction)
        .map((bFaction) => ({ aFaction, bFaction, timesMet: timesMet(aFaction, bFaction) })),
    )
    .sort(
      (x, y) =>
        x.timesMet - y.timesMet ||
        x.aFaction.localeCompare(y.aFaction) ||
        x.bFaction.localeCompare(y.bFaction),
    )
    .slice(0, limit);
}
