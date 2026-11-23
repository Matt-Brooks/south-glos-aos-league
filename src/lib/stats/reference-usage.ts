import type { LeagueGame } from "../game-scope";
import type { PointsScope } from "../points-scope";
import { firstPlayerConfidence } from "../confidence";
import type { GameView } from "../games";
import { tally, type Tally } from "./record";
import { allPerspectives, perspectives, statsGames, type PlayerGame } from "./scope";

export interface UsageRow {
  name: string;
  /** Games a plan was used in, or armies that picked a card. */
  used: number;
  /** Used divided by the sample. */
  share: number;
  /** The record behind the win rate. Its n can be smaller than used. */
  record: Tally;
}

export interface BattleplanUsage {
  /** Standard games with a High-confidence plan. */
  n: number;
  /** Standard games left out for an uncertain or unknown plan. */
  excluded: number;
  /** Counted games whose first player was inferred. */
  inferredFirst: number;
  rows: UsageRow[];
}

export interface CardUsage {
  /** Armies with a High-confidence list and two recorded cards. */
  n: number;
  /** Armies left out for an uncertain list or no recorded cards. */
  excluded: number;
  /** Games where both players picked the same card, left out of its record. */
  mirrorGames: number;
  rows: UsageRow[];
}

const byUse = (a: UsageRow, b: UsageRow) => b.used - a.used || a.name.localeCompare(b.name);

/**
 * Every game has one winner, so a plan's win rate is the first player's: how
 * often whoever went first won on it. High-confidence plans only.
 */
export function battleplanUsage(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
): BattleplanUsage {
  const standard = statsGames(scope, points, games);
  const counted = standard.filter(
    (game) => game.battleplan !== null && game.battleplanMatchConfidence === "High",
  );
  const names = [...new Set(counted.map((game) => game.battleplan!))];
  return {
    n: counted.length,
    excluded: standard.length - counted.length,
    inferredFirst: counted.filter(
      (game) =>
        game.firstPlayer !== null &&
        firstPlayerConfidence(game.firstPlayer, game.firstPlayerSource).confidence !== "High",
    ).length,
    rows: names
      .map((name) => {
        const plays = counted.filter((game) => game.battleplan === name);
        return {
          name,
          used: plays.length,
          share: plays.length / counted.length,
          record: tally(scope, points, allPerspectives(scope, points, plays).filter((entry) => entry.seat.isFirst)),
        };
      })
      .sort(byUse),
  };
}

/** Usage and win rate per card. High-confidence lists only. */
export function tacticCardUsage(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
  cardsByList: Map<number, string[]>,
): CardUsage {
  const listed = allPerspectives(scope, points, games).filter((entry) => entry.seat.listId !== null);
  const cardsOf = (entry: PlayerGame) =>
    entry.seat.listMatchConfidence === "High" && entry.seat.listId !== null
      ? (cardsByList.get(entry.seat.listId) ?? [])
      : [];
  const uses = listed.filter((entry) => cardsOf(entry).length === 2);
  const names = [...new Set(uses.flatMap(cardsOf))];
  const opponentPicked = (entry: PlayerGame, name: string) => {
    const other = perspectives(scope, entry.game).find((e) => e.seat === entry.opponent);
    return !!other && cardsOf(other).includes(name);
  };

  const mirrors = new Set<string>();
  const rows = names
    .map((name) => {
      const picked = uses.filter((entry) => cardsOf(entry).includes(name));
      const decided = picked.filter((entry) => {
        const mirror = opponentPicked(entry, name);
        if (mirror) mirrors.add(`${entry.game.id}:${name}`);
        return !mirror;
      });
      return { name, used: picked.length, share: picked.length / uses.length, record: tally(scope, points, decided) };
    })
    .sort(byUse);

  return { n: uses.length, excluded: listed.length - uses.length, mirrorGames: mirrors.size, rows };
}
