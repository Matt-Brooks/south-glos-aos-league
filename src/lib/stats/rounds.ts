import type { LeagueGame } from "../game-scope";
import type { RoundRow } from "../games";
import type { PointsScope } from "../points-scope";
import { statsEntries, type PlayerGame } from "./scope";

export interface RoundAverage {
  round: number;
  average: number | null;
  n: number;
}

export interface RoundStats {
  /** All games in scope, including those with no round data. */
  gamesInScope: number;
  /** Games with round totals, the base for the per-round averages. */
  gamesWithRounds: number;
  perRound: RoundAverage[];
  /** Games with an objective and tactic split. Game 16 has totals only. */
  gamesWithSplit: number;
  averageObjectives: number | null;
  averageTactics: number | null;
}

const average = (values: number[]) =>
  values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;

/** Round stats for one player, using only games that have round data. */
export function playerRoundStats(
  scope: LeagueGame,
  points: PointsScope,
  input: PlayerGame[],
  roundsByGame: Map<number, RoundRow[]>,
): RoundStats {
  const entries = statsEntries(scope, points, input);
  const withRounds = entries.flatMap((entry) => {
    const rows = (roundsByGame.get(entry.game.id) ?? []).filter(
      (row) => row.player === entry.seat.player,
    );
    return rows.length > 0 ? [rows] : [];
  });
  const withSplit = withRounds.filter((rows) =>
    rows.every((row) => row.objectives !== null && row.tactics !== null),
  );

  const perRound = [1, 2, 3, 4, 5].map((round) => {
    const totals = withRounds.flatMap((rows) =>
      rows.filter((row) => row.round === round).map((row) => row.total),
    );
    return { round, average: average(totals), n: totals.length };
  });

  const sumOf = (rows: RoundRow[], key: "objectives" | "tactics") =>
    rows.reduce((sum, row) => sum + (row[key] ?? 0), 0);

  return {
    gamesInScope: entries.length,
    gamesWithRounds: withRounds.length,
    perRound,
    gamesWithSplit: withSplit.length,
    averageObjectives: average(withSplit.map((rows) => sumOf(rows, "objectives"))),
    averageTactics: average(withSplit.map((rows) => sumOf(rows, "tactics"))),
  };
}
