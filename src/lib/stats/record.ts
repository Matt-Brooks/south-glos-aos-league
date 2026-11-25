import type { LeagueGame } from "../game-scope";
import type { PointsScope } from "../points-scope";
import { statsEntries, type PlayerGame } from "./scope";

export interface Tally {
  /** Games played. */
  n: number;
  wins: number;
  losses: number;
  ties: number;
  /** Wins divided by n. Ties do not count as wins. Null when n is 0. */
  winRate: number | null;
  averageFor: number | null;
  averageAgainst: number | null;
  /** Average of score minus opponent's score. */
  averageMargin: number | null;
  /** Games with both scores recorded, the n behind the three averages. */
  scoredN: number;
}

const average = (values: number[]) =>
  values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;

export function tally(scope: LeagueGame, points: PointsScope, input: PlayerGame[]): Tally {
  const entries = statsEntries(scope, points, input);
  const n = entries.length;
  const wins = entries.filter((e) => e.result === "win").length;
  const losses = entries.filter((e) => e.result === "loss").length;
  const scored = entries.flatMap((e) =>
    e.seat.score === null || e.opponent.score === null
      ? []
      : [{ score: e.seat.score, against: e.opponent.score }],
  );
  return {
    n,
    wins,
    losses,
    ties: n - wins - losses,
    winRate: n === 0 ? null : wins / n,
    averageFor: average(scored.map((s) => s.score)),
    averageAgainst: average(scored.map((s) => s.against)),
    averageMargin: average(scored.map((s) => s.score - s.against)),
    scoredN: scored.length,
  };
}

export interface BreakdownRow {
  key: string;
  tally: Tally;
}

/** Groups games by a key, most played first. A null key is left out. */
export function breakdown(
  scope: LeagueGame,
  points: PointsScope,
  entries: PlayerGame[],
  keyOf: (entry: PlayerGame) => string | null,
): BreakdownRow[] {
  const groups = new Map<string, PlayerGame[]>();
  for (const entry of statsEntries(scope, points, entries)) {
    const key = keyOf(entry);
    if (key === null) continue;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups.entries()]
    .map(([key, group]) => ({ key, tally: tally(scope, points, group) }))
    .sort((a, b) => b.tally.n - a.tally.n || a.key.localeCompare(b.key));
}
