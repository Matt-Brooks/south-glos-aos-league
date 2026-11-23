import type { LeagueGame } from "../game-scope";
import type { ArmyList } from "../armies/types";
import type { GameView } from "../games";
import type { PointsScope } from "../points-scope";
import { allPerspectives, type PlayerGame } from "../stats/scope";
import type { RoundGame } from "./underdog";

/** Each scored battle tactic is worth this many VP. */
export const VP_PER_TACTIC = 5;

export interface ScoredTactic {
  player: string;
  tactic: string;
  round: number;
}

export interface TacticRow {
  tactic: string;
  picks: number;
  /** Picks divided by the list uses in the sample. */
  pickRate: number;
  /** Picks in games that name which tactics were scored. */
  namedPicks: number;
  /** Named picks scored at least once. */
  namedScored: number;
  /** Null when no game with named scoring includes this tactic. */
  scoringRate: number | null;
  /** Recorded VP per named pick. A card can score in more than one round. */
  vpPerPick: number | null;
  /** The player's total tactic VP in games where this was picked. */
  averageGameTacticVp: number | null;
  gameVpN: number;
}

export interface TacticsInsight {
  /** High-confidence list uses with exactly two tactics. */
  n: number;
  /** List uses left out for a lower-confidence match or missing tactics. */
  excluded: number;
  /** Games that name which tactics were scored. */
  namedGames: number;
  rows: TacticRow[];
  pairs: { pair: string; count: number; share: number }[];
}

export function tacticsInsight(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
  lists: ArmyList[],
  roundGames: RoundGame[],
  scoredByGame: Map<number, ScoredTactic[]>,
): TacticsInsight {
  const listById = new Map(lists.map((list) => [list.id, list]));
  const roundById = new Map(roundGames.map((game) => [game.gameId, game]));
  const listed = allPerspectives(scope, points, games).filter((entry) => entry.seat.listId !== null);
  const uses: { entry: PlayerGame; tactics: string[] }[] = listed.flatMap((entry) => {
    const tactics = listById.get(entry.seat.listId!)?.tactics ?? [];
    return entry.seat.listMatchConfidence === "High" && tactics.length === 2
      ? [{ entry, tactics }]
      : [];
  });

  const tacticVp = ({ game, seat }: PlayerGame): number | null => {
    const roundGame = roundById.get(game.id);
    if (!roundGame) return null;
    const isA = roundGame.a === seat.player;
    let total = 0;
    for (const line of roundGame.lines) {
      const value = isA ? line.aTactics : line.bTactics;
      if (value === null) return null;
      total += value;
    }
    return total;
  };

  const names = [...new Set(uses.flatMap((use) => use.tactics))];
  const rows = names
    .map((tactic) => {
      const picked = uses.filter((use) => use.tactics.includes(tactic));
      const named = picked.filter((use) => (scoredByGame.get(use.entry.game.id) ?? []).length > 0);
      const roundsScored = named.map(
        (use) =>
          (scoredByGame.get(use.entry.game.id) ?? []).filter(
            (row) => row.player === use.entry.seat.player && row.tactic === tactic,
          ).length,
      );
      const gameVp = picked.flatMap((use) => tacticVp(use.entry) ?? []);
      return {
        tactic,
        picks: picked.length,
        pickRate: picked.length / uses.length,
        namedPicks: named.length,
        namedScored: roundsScored.filter((count) => count > 0).length,
        scoringRate:
          named.length === 0
            ? null
            : roundsScored.filter((count) => count > 0).length / named.length,
        vpPerPick:
          named.length === 0
            ? null
            : (roundsScored.reduce((sum, count) => sum + count, 0) * VP_PER_TACTIC) /
              named.length,
        averageGameTacticVp:
          gameVp.length === 0
            ? null
            : gameVp.reduce((sum, value) => sum + value, 0) / gameVp.length,
        gameVpN: gameVp.length,
      };
    })
    .sort((a, b) => b.picks - a.picks || a.tactic.localeCompare(b.tactic));

  const pairCounts = new Map<string, number>();
  for (const { tactics } of uses) {
    const pair = [...tactics].sort((a, b) => a.localeCompare(b)).join(" + ");
    pairCounts.set(pair, (pairCounts.get(pair) ?? 0) + 1);
  }

  return {
    n: uses.length,
    excluded: listed.length - uses.length,
    namedGames: new Set(
      uses
        .filter((use) => (scoredByGame.get(use.entry.game.id) ?? []).length > 0)
        .map((use) => use.entry.game.id),
    ).size,
    rows,
    pairs: [...pairCounts.entries()]
      .map(([pair, count]) => ({ pair, count, share: count / uses.length }))
      .sort((a, b) => b.count - a.count || a.pair.localeCompare(b.pair)),
  };
}
