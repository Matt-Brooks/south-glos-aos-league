import { firstPlayerConfidence } from "../confidence";
import type { GameView, RoundRow } from "../games";
import { breakdown, tally, type BreakdownRow, type Tally } from "./record";
import { playerRoundStats, type RoundStats } from "./rounds";
import { perspectives, playerGames, type PlayerGame } from "./scope";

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

export function firstTurnRecord(entries: PlayerGame[]): FirstTurnRecord {
  const known = entries.filter(({ game }) => game.firstPlayer !== null);
  return {
    first: tally(known.filter((entry) => entry.seat.isFirst)),
    second: tally(known.filter((entry) => !entry.seat.isFirst)),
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
  player: string,
  games: GameView[],
  roundsByGame: Map<number, RoundRow[]>,
): PlayerProfile {
  const entries = playerGames(games, player);
  const standard = entries.filter((entry) => entry.game.mode === "standard");
  return {
    player,
    overall: tally(entries),
    byFaction: breakdown(entries, (entry) => entry.seat.faction),
    byPoints: breakdown(entries, (entry) =>
      entry.game.pointsLevel === null ? null : String(entry.game.pointsLevel),
    ),
    byPlan: breakdown(entries.filter(isConfirmedPlan), (entry) => entry.game.battleplan),
    planExcluded: standard.filter((entry) => !isConfirmedPlan(entry)).length,
    byOpponent: breakdown(entries, (entry) => entry.opponent.player),
    rounds: playerRoundStats(entries, roundsByGame),
    firstTurn: firstTurnRecord(entries),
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
  faction: string,
  games: GameView[],
): FactionProfile {
  const entries = games
    .flatMap(perspectives)
    .filter((entry) => entry.seat.faction === faction);
  const mirrors = entries.filter((entry) => entry.opponent.faction === faction);
  const others = entries.filter((entry) => entry.opponent.faction !== faction);
  return {
    faction,
    overall: tally(others),
    mirrorGames: mirrors.length / 2,
    byPlayer: breakdown(others, (entry) => entry.seat.player),
    byOpponentFaction: breakdown(
      others,
      (entry) => entry.opponent.faction ?? "Not recorded",
    ),
  };
}
