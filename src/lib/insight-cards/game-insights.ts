import { forGame, type LeagueGame } from "../game-scope";
import { firstPlayerConfidence } from "../confidence";
import type { GameView } from "../games";
import { breakdown, tally, type BreakdownRow, type Tally } from "../stats/record";
import { allPerspectives, type PlayerGame } from "../stats/scope";
import type { RoundGame } from "./underdog";

export const POINTS_LEVELS = [1000, 1250, 1500, 2000];
/** A game decided by this many VP or fewer counts as close. */
export const CLOSE_MARGIN = 10;

const average = (values: number[]) =>
  values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;

const isConfirmedPlan = (game: GameView) =>
  game.battleplan !== null && game.battleplanMatchConfidence === "High";

const firstSeats = (scope: LeagueGame, games: GameView[]): PlayerGame[] =>
  allPerspectives(
    scope,
    games.filter((game) => game.firstPlayer !== null),
  ).filter((entry) => entry.seat.isFirst);

/* First versus second turn */

export interface FirstTurnInsight {
  /** Games with a known first player. */
  n: number;
  /** Games left out because no first player is recorded. */
  missing: number;
  recorded: number;
  inferred: number;
  /** From the first player's side. */
  overall: Tally;
  byFaction: BreakdownRow[];
  byPlayer: BreakdownRow[];
  /** High-confidence plans only. */
  byPlan: BreakdownRow[];
  /** Known first-player games without a High-confidence plan. */
  planExcluded: number;
}

export function firstTurnInsight(scope: LeagueGame, input: GameView[]): FirstTurnInsight {
  const games = forGame(scope, input);
  const entries = firstSeats(scope, games);
  const inferred = entries.filter(
    ({ game }) =>
      firstPlayerConfidence(game.firstPlayer, game.firstPlayerSource).confidence !==
      "High",
  ).length;
  const confirmed = entries.filter(({ game }) => isConfirmedPlan(game));
  return {
    n: entries.length,
    missing: games.length - entries.length,
    recorded: entries.length - inferred,
    inferred,
    overall: tally(scope, entries),
    byFaction: breakdown(scope, entries, (entry) => entry.seat.faction ?? "Not recorded"),
    byPlayer: breakdown(scope, entries, (entry) => entry.seat.player),
    byPlan: breakdown(scope, confirmed, ({ game }) => game.battleplan),
    planExcluded: entries.length - confirmed.length,
  };
}

/* Battleplans */

export interface BattleplanRow {
  plan: string;
  n: number;
  averageCombined: number | null;
  scoredN: number;
  first: Tally;
  factions: BreakdownRow[];
}

export interface BattleplanInsight {
  /** Games with a High-confidence plan. */
  n: number;
  /** Games with an uncertain or unknown plan. */
  excluded: number;
  rows: BattleplanRow[];
}

export function battleplanInsight(scope: LeagueGame, games: GameView[]): BattleplanInsight {
  const standard = forGame(scope, games);
  const confirmed = standard.filter(isConfirmedPlan);
  const plans = [...new Set(confirmed.map((game) => game.battleplan!))];
  const rows = plans
    .map((plan) => {
      const planGames = confirmed.filter((game) => game.battleplan === plan);
      const combined = planGames.flatMap((game) =>
        game.seats.every((seat) => seat.score !== null)
          ? [game.seats.reduce((sum, seat) => sum + seat.score!, 0)]
          : [],
      );
      return {
        plan,
        n: planGames.length,
        averageCombined: average(combined),
        scoredN: combined.length,
        first: tally(scope, firstSeats(scope, planGames)),
        factions: breakdown(
          scope,
          allPerspectives(scope, planGames),
          (entry) => entry.seat.faction ?? "Not recorded",
        ),
      };
    })
    .sort((a, b) => b.n - a.n || a.plan.localeCompare(b.plan));
  return {
    n: confirmed.length,
    excluded: standard.length - confirmed.length,
    rows,
  };
}

/* Objectives versus tactics */

export interface PlayerScoring {
  player: string;
  n: number;
  averageObjectives: number;
  averageTactics: number;
  /** Tactic VP as a share of all VP. */
  tacticsShare: number | null;
}

export interface TacticsDecided {
  gameId: number;
  label: string;
  winner: string;
  margin: number;
  /** Who led on objectives alone, or null if objectives were level. */
  objectiveLeader: string | null;
}

export interface ObjectivesInsight {
  /** Games with an objective and tactic split. */
  n: number;
  players: PlayerScoring[];
  decisive: number;
  /** Winners who did not lead on objectives, so needed their tactics. */
  decidedByTactics: TacticsDecided[];
  closeGames: number;
  closeDecisive: number;
  closeDecidedByTactics: number;
  closeTied: number;
}

const hasSplit = (game: RoundGame) =>
  game.lines.every(
    (line) =>
      line.aObjectives !== null &&
      line.aTactics !== null &&
      line.bObjectives !== null &&
      line.bTactics !== null,
  );

export function objectivesInsight(scope: LeagueGame, games: RoundGame[]): ObjectivesInsight {
  const split = forGame(scope, games).filter(hasSplit);
  const totals = new Map<string, { objectives: number[]; tactics: number[] }>();
  const record = (player: string, objectives: number, tactics: number) => {
    const current = totals.get(player) ?? { objectives: [], tactics: [] };
    current.objectives.push(objectives);
    current.tactics.push(tactics);
    totals.set(player, current);
  };

  const decidedByTactics: TacticsDecided[] = [];
  let decisive = 0;
  let closeGames = 0;
  let closeDecisive = 0;
  let closeDecidedByTactics = 0;
  let closeTied = 0;

  for (const game of split) {
    const add = (key: keyof (typeof game.lines)[number]) =>
      game.lines.reduce((sum, line) => sum + Number(line[key] ?? 0), 0);
    const [aObj, aTac, bObj, bTac] = [
      add("aObjectives"),
      add("aTactics"),
      add("bObjectives"),
      add("bTactics"),
    ];
    record(game.a, aObj, aTac);
    record(game.b, bObj, bTac);

    const margin = Math.abs(aObj + aTac - (bObj + bTac));
    const isClose = margin <= CLOSE_MARGIN;
    if (isClose) closeGames++;
    if (!game.winner) {
      if (isClose) closeTied++;
      continue;
    }
    decisive++;
    if (isClose) closeDecisive++;
    const objectiveLeader = aObj === bObj ? null : aObj > bObj ? game.a : game.b;
    if (objectiveLeader !== game.winner) {
      decidedByTactics.push({
        gameId: game.gameId,
        label: game.label,
        winner: game.winner,
        margin,
        objectiveLeader,
      });
      if (isClose) closeDecidedByTactics++;
    }
  }

  const players = [...totals.entries()]
    .map(([player, { objectives, tactics }]) => {
      const averageObjectives = average(objectives)!;
      const averageTactics = average(tactics)!;
      const all = averageObjectives + averageTactics;
      return {
        player,
        n: objectives.length,
        averageObjectives,
        averageTactics,
        tacticsShare: all === 0 ? null : averageTactics / all,
      };
    })
    .sort((a, b) => a.player.localeCompare(b.player));

  return {
    n: split.length,
    players,
    decisive,
    decidedByTactics,
    closeGames,
    closeDecisive,
    closeDecidedByTactics,
    closeTied,
  };
}

/* Points levels */

export interface PointsLevelRow {
  level: number;
  n: number;
  scoredN: number;
  averageScore: number | null;
  averageCombined: number | null;
  averageMargin: number | null;
  first: Tally;
  players: BreakdownRow[];
}

export function pointsLevelInsight(scope: LeagueGame, games: GameView[]): PointsLevelRow[] {
  const standard = forGame(scope, games);
  return POINTS_LEVELS.flatMap((level) => {
    const levelGames = standard.filter((game) => game.pointsLevel === level);
    if (levelGames.length === 0) return [];
    const scored = levelGames.filter(
      (game) =>
        game.seats.length === 2 && game.seats.every((seat) => seat.score !== null),
    );
    return [
      {
        level,
        n: levelGames.length,
        scoredN: scored.length,
        averageScore: average(scored.flatMap((g) => g.seats.map((s) => s.score!))),
        averageCombined: average(scored.map((g) => g.seats[0].score! + g.seats[1].score!)),
        averageMargin: average(scored.map((g) => Math.abs(g.seats[0].score! - g.seats[1].score!))),
        first: tally(scope, firstSeats(scope, levelGames)),
        players: breakdown(scope, allPerspectives(scope, levelGames), (entry) => entry.seat.player),
      },
    ];
  });
}

/* Overall trust */

export type TrustLevel = "very-low" | "low" | "moderate";

export interface TrustSummary {
  level: TrustLevel;
  games: number;
  message: string;
}

/** How far the whole page can be trusted, from the games in view. */
export function trustSummary(games: number): TrustSummary {
  if (games < 5) {
    return {
      level: "very-low",
      games,
      message: `Very little data: only ${games} ${games === 1 ? "game" : "games"}. Treat everything here as anecdote.`,
    };
  }
  if (games < 30) {
    return {
      level: "low",
      games,
      message: `Small sample: ${games} games. These cards describe what has happened in this league. They can't show what causes a win, and one or two results could change a headline.`,
    };
  }
  return {
    level: "moderate",
    games,
    message: `${games} games is enough to spot broad patterns, but splits by faction, player or plan are still small. Check each card's n.`,
  };
}

/** A plain-English caveat for a sample size. */
export function sampleCaveat(n: number, unit = "games"): string {
  if (n === 0) return `No ${unit} to analyse.`;
  if (n < 5) return `Only ${n} ${n === 1 ? unit.replace(/s$/, "") : unit}, so this is an anecdote rather than a pattern.`;
  if (n < 30) return `With ${n} ${unit}, a couple of different results would move this noticeably.`;
  return `Based on ${n} ${unit}. Smaller splits within it are less reliable.`;
}
