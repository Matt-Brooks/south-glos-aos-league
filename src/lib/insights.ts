import { forGame, type LeagueGame } from "./game-scope";
import type { GameView, SeatView } from "./games";
import type { RulesSource } from "./rules-source";

export const LOW_SAMPLE = 5;
/** Below this, a comparison is described as small even if n is not "low". */
export const SMALL_COMPARISON = 30;

export interface RulesGroup {
  rulesSource: RulesSource;
  n: number;
  wins: number;
  ties: number;
  losses: number;
  /** Wins divided by n. Ties do not count as wins. Null when n is 0. */
  winRate: number | null;
  averageScore: number | null;
  /** How many results had a score, the n behind averageScore. */
  scoredN: number;
  isLowSample: boolean;
}

export interface RulesComparison {
  index: RulesGroup;
  battletome: RulesGroup;
  /** Games with one index list against one battletome list. */
  headToHead: { n: number; indexWins: number; ties: number; indexLosses: number };
  caveats: string[];
}

const tied = (game: GameView) => game.seats.every((seat) => !seat.isWinner);

function buildGroup(
  rulesSource: RulesSource,
  entries: { game: GameView; seat: SeatView }[],
): RulesGroup {
  const n = entries.length;
  const wins = entries.filter((e) => e.seat.isWinner).length;
  const ties = entries.filter((e) => tied(e.game)).length;
  const scores = entries.flatMap((e) =>
    e.seat.score === null ? [] : [e.seat.score],
  );
  return {
    rulesSource,
    n,
    wins,
    ties,
    losses: n - wins - ties,
    winRate: n === 0 ? null : wins / n,
    averageScore:
      scores.length === 0
        ? null
        : scores.reduce((sum, score) => sum + score, 0) / scores.length,
    scoredN: scores.length,
    isLowSample: n < LOW_SAMPLE,
  };
}

/** Compares played lists in standard games by their rules source. */
export function compareRulesSources(scope: LeagueGame, games: GameView[]): RulesComparison {
  const standard = forGame(scope, games);
  const entries = standard.flatMap((game) =>
    game.seats
      .filter((seat) => seat.listId !== null && seat.rulesSource !== null)
      .map((seat) => ({ game, seat })),
  );
  const of = (source: RulesSource) =>
    entries.filter((e) => e.seat.rulesSource === source);
  const index = buildGroup("index", of("index"));
  const battletome = buildGroup("battletome", of("battletome"));

  const headToHead = { n: 0, indexWins: 0, ties: 0, indexLosses: 0 };
  let bothBattletome = 0;
  for (const game of standard) {
    const listed = game.seats.filter((s) => s.listId !== null);
    if (listed.length !== 2) continue;
    if (listed.every((s) => s.rulesSource === "battletome")) bothBattletome++;
    const indexSeat = listed.find((s) => s.rulesSource === "index");
    const otherSeat = listed.find((s) => s.rulesSource === "battletome");
    if (!indexSeat || !otherSeat) continue;
    headToHead.n++;
    if (indexSeat.isWinner) headToHead.indexWins++;
    else if (otherSeat.isWinner) headToHead.indexLosses++;
    else headToHead.ties++;
  }

  const caveats: string[] = [];
  const smaller = Math.min(index.n, battletome.n);
  if (smaller === 0) {
    caveats.push("There are not enough games to compare index and battletome lists.");
  } else if (smaller < LOW_SAMPLE) {
    caveats.push(
      `Low sample: only ${smaller} ${smaller === 1 ? "list" : "lists"} on one side. These numbers can't support a conclusion.`,
    );
  } else if (smaller < SMALL_COMPARISON) {
    const side = index.n <= battletome.n ? "index" : "battletome";
    caveats.push(
      `Small sample: only ${smaller} ${side} lists have been played. This describes league games so far and is not evidence that either rules source is stronger.`,
    );
  }

  const counts = new Map<string, number>();
  for (const { seat } of of("index")) {
    const key = `${seat.player}'s ${seat.faction ?? "unknown faction"}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const [top, topCount] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (top && topCount && index.n > 1 && topCount * 2 > index.n) {
    caveats.push(
      `${topCount} of the ${index.n} index lists were ${top}, so the index figures mostly reflect one player and army.`,
    );
  }
  if (bothBattletome > 0) {
    caveats.push(
      `${bothBattletome} games had a battletome list on both sides. Each one adds a battletome win and a battletome loss, which pulls that win rate towards 50%.`,
    );
  }

  return { index, battletome, headToHead, caveats };
}
