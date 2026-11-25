import type { LeagueGame } from "../game-scope";
import type { PointsScope } from "../points-scope";
import { firstPlayerConfidence } from "../confidence";
import type { GameView, RoundRow } from "../games";
import { breakdown, tally, type BreakdownRow, type Tally } from "./record";
import { playerRoundStats, type RoundStats } from "./rounds";
import { allPerspectives, playerGames, statsEntries, type PlayerGame } from "./scope";

export interface FirstTurnRecord {
  first: Tally;
  second: Tally;
  /** Games with a first player, whether recorded or inferred. */
  n: number;
  /** How many of those games have an inferred first player. */
  inferred: number;
  /** Games left out because no first player is known. */
  excluded: number;
}

export interface PlayerProfile {
  player: string;
  overall: Tally;
  byFaction: BreakdownRow[];
  byPoints: BreakdownRow[];
  /** High-confidence battleplans only. */
  byPlan: BreakdownRow[];
  /** Games left out of byPlan because the plan is uncertain or unknown. */
  planExcluded: number;
  byOpponent: BreakdownRow[];
  rounds: RoundStats;
  firstTurn: FirstTurnRecord;
}

export function firstTurnRecord(
  scope: LeagueGame,
  points: PointsScope,
  input: PlayerGame[],
): FirstTurnRecord {
  const entries = statsEntries(scope, points, input);
  const known = entries.filter(({ game }) => game.firstPlayer !== null);
  return {
    first: tally(scope, points, known.filter((entry) => entry.seat.isFirst)),
    second: tally(scope, points, known.filter((entry) => !entry.seat.isFirst)),
    n: known.length,
    inferred: known.filter(
      ({ game }) =>
        firstPlayerConfidence(game.firstPlayer, game.firstPlayerSource)
          .confidence !== "High",
    ).length,
    excluded: entries.length - known.length,
  };
}

const isConfirmedPlan = ({ game }: PlayerGame) =>
  game.battleplan !== null && game.battleplanMatchConfidence === "High";

export function playerProfile(
  scope: LeagueGame,
  points: PointsScope,
  player: string,
  games: GameView[],
  roundsByGame: Map<number, RoundRow[]>,
): PlayerProfile {
  const entries = playerGames(scope, points, games, player);
  return {
    player,
    overall: tally(scope, points, entries),
    byFaction: breakdown(scope, points, entries, (entry) => entry.seat.faction),
    byPoints: breakdown(scope, points, entries, (entry) =>
      entry.game.pointsLevel === null ? null : String(entry.game.pointsLevel),
    ),
    byPlan: breakdown(scope, points, entries.filter(isConfirmedPlan), (entry) => entry.game.battleplan),
    planExcluded: scope === "aos" ? entries.filter((entry) => !isConfirmedPlan(entry)).length : 0,
    byOpponent: breakdown(scope, points, entries, (entry) => entry.opponent.player),
    rounds: playerRoundStats(scope, points, entries, roundsByGame),
    firstTurn: firstTurnRecord(scope, points, entries),
  };
}

export interface FactionProfile {
  faction: string;
  /** Excludes mirror matches, which always add one win and one loss. */
  overall: Tally;
  mirrorGames: number;
  byPlayer: BreakdownRow[];
  byOpponentFaction: BreakdownRow[];
}

export function factionProfile(
  scope: LeagueGame,
  points: PointsScope,
  faction: string,
  games: GameView[],
): FactionProfile {
  const entries = allPerspectives(scope, points, games).filter(
    (entry) => entry.seat.faction === faction,
  );
  const mirrors = entries.filter((entry) => entry.opponent.faction === faction);
  const others = entries.filter((entry) => entry.opponent.faction !== faction);
  return {
    faction,
    overall: tally(scope, points, others),
    mirrorGames: mirrors.length / 2,
    byPlayer: breakdown(scope, points, others, (entry) => entry.seat.player),
    byOpponentFaction: breakdown(
      scope,
      points,
      others,
      (entry) => entry.opponent.faction ?? "Not recorded",
    ),
  };
}
