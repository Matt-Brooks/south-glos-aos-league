import type { LeagueGame } from "../game-scope";
import type { ArmyList } from "../armies/types";
import type { GameView } from "../games";
import type { PointsScope } from "../points-scope";
import { allPerspectives, statsGames, type PlayerGame } from "../stats/scope";
import { MAX_TACTIC_VP_PER_ROUND, TACTIC_LEVELS, VP_PER_TACTIC, scoredLevels } from "../tactics/levels";
import { hasSplit } from "./game-insights";
import type { RoundGame } from "./underdog";


/** Each scored battle tactic level is worth this many VP. */
export { VP_PER_TACTIC };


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

export interface RoundTacticRow {
  round: number;
  /** Tactic levels scored in this round, across every player in the sample. */
  levels: number;
  /** Levels per player-game in this round. */
  average: number;
  /** Players who scored both tactics in this round (10 VP). */
  both: number;
}

export interface NamedLevelRow {
  level: number;
  /** Cards, one per player per game, that reached at least this level. */
  reached: number;
  /** The average round this level was scored in. */
  averageRound: number;
}

export interface TacticLevelsInsight {
  /** Games with an objective and tactic split for every round. */
  splitGames: number;
  /** One per player per split game. */
  playerGames: number;
  /** Levels scored per player-game, out of TACTIC_LEVELS × 2. */
  averageLevels: number | null;
  /** How many player-games scored 0..6 levels. */
  levelCounts: { levels: number; count: number }[];
  rounds: RoundTacticRow[];
  /** Null when no game in the sample names which tactics scored. */
  named: {
    games: number;
    /** Cards that scored at least once, one per player per game. */
    cards: number;
    levels: NamedLevelRow[];
  } | null;
}

/**
 * How far battle tactics get. Round splits give levels per round (tactic VP
 * divided by 5). Games that name which card scored give how far each card
 * got, because the nth round a card scored in is its level n.
 */
export function tacticLevelsInsight(
  scope: LeagueGame,
  points: PointsScope,
  games: GameView[],
  roundGames: RoundGame[],
  scoredByGame: Map<number, ScoredTactic[]>,
): TacticLevelsInsight | null {
  const split = statsGames(scope, points, roundGames).filter(hasSplit);
  const perPlayerGame: number[] = [];
  const rounds = [1, 2, 3, 4, 5].map((round) => ({ round, levels: 0, average: 0, both: 0 }));
  for (const game of split) {
    for (const side of ["a", "b"] as const) {
      let levels = 0;
      for (const line of game.lines) {
        const vp = (side === "a" ? line.aTactics : line.bTactics) ?? 0;
        const scored = Math.floor(vp / VP_PER_TACTIC);
        levels += scored;
        const row = rounds[line.round - 1];
        if (!row) continue;
        row.levels += scored;
        if (vp >= MAX_TACTIC_VP_PER_ROUND) row.both += 1;
      }
      perPlayerGame.push(levels);
    }
  }
  for (const row of rounds) {
    row.average = perPlayerGame.length === 0 ? 0 : row.levels / perPlayerGame.length;
  }

  const maxLevels = TACTIC_LEVELS * 2;
  const levelCounts = Array.from({ length: maxLevels + 1 }, (_, levels) => ({
    levels,
    count: perPlayerGame.filter((value) => Math.min(value, maxLevels) === levels).length,
  }));

  const namedGames = statsGames(scope, points, games).filter(
    (game) => (scoredByGame.get(game.id) ?? []).length > 0,
  );
  const cardBest: number[] = [];
  const roundsAt = new Map<number, number[]>();
  for (const game of namedGames) {
    const leveled = scoredLevels(scoredByGame.get(game.id)!);
    const best = new Map<string, number>();
    for (const row of leveled) {
      const key = `${row.player}\u0000${row.tactic}`;
      best.set(key, Math.max(best.get(key) ?? 0, row.level));
      if (row.level <= TACTIC_LEVELS) {
        roundsAt.set(row.level, [...(roundsAt.get(row.level) ?? []), row.round]);
      }
    }
    cardBest.push(...best.values());
  }
  const named =
    namedGames.length === 0
      ? null
      : {
          games: namedGames.length,
          cards: cardBest.length,
          levels: Array.from({ length: TACTIC_LEVELS }, (_, index) => index + 1).flatMap((level) => {
            const at = roundsAt.get(level) ?? [];
            if (at.length === 0) return [];
            return [
              {
                level,
                reached: cardBest.filter((best) => best >= level).length,
                averageRound: at.reduce((sum, round) => sum + round, 0) / at.length,
              },
            ];
          }),
        };

  if (split.length === 0 && named === null) return null;
  return {
    splitGames: split.length,
    playerGames: perPlayerGame.length,
    averageLevels:
      perPlayerGame.length === 0
        ? null
        : perPlayerGame.reduce((sum, value) => sum + value, 0) / perPlayerGame.length,
    levelCounts: perPlayerGame.length === 0 ? [] : levelCounts,
    rounds: perPlayerGame.length === 0 ? [] : rounds,
    named,
  };
}
