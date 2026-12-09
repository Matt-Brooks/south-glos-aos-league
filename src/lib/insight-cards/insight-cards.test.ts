import { fetchBothGames } from "../../test/games";
import { beforeAll, describe, expect, it } from "vitest";
import { seededDb } from "../../test/db";
import type { AppDb } from "../../db";
import { fetchArmyLists } from "../armies/data";
import type { ArmyList } from "../armies/types";
import {
  fetchAllRounds,
  fetchAllTacticsScored,
  type GameView,
  type RoundRow,
  type SeatView,
} from "../games";
import { scopeGames } from "../stats/scope";
import {
  battleplanInsight,
  firstTurnInsight,
  objectivesInsight,
  pointsLevelInsight,
} from "./game-insights";
import { tacticLevelsInsight, tacticsInsight } from "./tactics";
import {
  buildRoundGames,
  deriveUnderdogs,
  findComeback,
  roundSwings,
  roundTwoLeaders,
  underdogInsight,
  type RoundGame,
} from "./underdog";

/** A round game from each player's five round totals. */
function roundGame(a: number[], b: number[], over: Partial<RoundGame> = {}): RoundGame {
  const totalA = a.reduce((x, y) => x + y, 0);
  const totalB = b.reduce((x, y) => x + y, 0);
  return {
    mode: "standard",
    pointsLevel: 2000,
    gameId: 1,
    label: "Game 1",
    playedOn: "2026-01-01",
    a: "A",
    b: "B",
    winner: totalA === totalB ? null : totalA > totalB ? "A" : "B",
    lines: a.map((value, i) => ({
      round: i + 1,
      a: value,
      b: b[i],
      aObjectives: null,
      aTactics: null,
      bObjectives: null,
      bTactics: null,
    })),
    ...over,
  };
}

const withSplit = (game: RoundGame, aTac: number[], bTac: number[]): RoundGame => ({
  ...game,
  lines: game.lines.map((line, i) => ({
    ...line,
    aTactics: aTac[i],
    aObjectives: line.a - aTac[i],
    bTactics: bTac[i],
    bObjectives: line.b - bTac[i],
  })),
});

describe("underdog derivation (hand-checked)", () => {
  it("has no underdog before round 1", () => {
    const [first] = deriveUnderdogs(roundGame([10, 0, 0, 0, 0], [0, 0, 0, 0, 0]));
    expect(first).toMatchObject({ round: 1, underdog: null, deficit: 0, result: null });
  });

  it("makes the player behind on cumulative score the underdog", () => {
    // After R1: A 10, B 5. B is the underdog before R2, by 5.
    const rounds = deriveUnderdogs(roundGame([10, 5, 5, 5, 5], [5, 10, 5, 5, 5]));
    expect(rounds[1]).toMatchObject({
      round: 2,
      before: { a: 10, b: 5 },
      underdog: "B",
      deficit: 5,
      result: "won",
    });
  });

  it("treats tied cumulative scores as no underdog", () => {
    // After R2: A 10+5 = 15, B 5+10 = 15. Level before R3.
    const rounds = deriveUnderdogs(roundGame([10, 5, 8, 5, 5], [5, 10, 3, 5, 5]));
    expect(rounds[2]).toMatchObject({
      round: 3,
      before: { a: 15, b: 15 },
      underdog: null,
      deficit: 0,
      result: null,
    });
  });

  it("uses cumulative score, not the previous round alone", () => {
    // A won R2 (10 v 5) but is still behind overall: 10+... A 12, B 15.
    const rounds = deriveUnderdogs(roundGame([2, 10, 5, 5, 5], [10, 5, 5, 5, 5]));
    expect(rounds[2]).toMatchObject({ before: { a: 12, b: 15 }, underdog: "A", deficit: 3 });
  });

  it("records the underdog winning, tying and losing a round", () => {
    // Before R2 B trails 10-0 and wins 5-0. Before R3 B trails 10-5 and ties 3-3.
    // Before R4 B trails 13-8 and loses 0-1.
    const rounds = deriveUnderdogs(roundGame([10, 0, 3, 1, 0], [0, 5, 3, 0, 0]));
    expect(rounds.slice(1, 4).map((round) => round.result)).toEqual(["won", "tied", "lost"]);
  });

  it("can change underdog from round to round", () => {
    // Cumulative A-B: 5-0, 5-10, 15-10, 15-15.
    const rounds = deriveUnderdogs(roundGame([5, 0, 10, 0, 0], [0, 10, 0, 5, 0]));
    expect(rounds.map((round) => round.underdog)).toEqual([null, "B", "A", "B", null]);
  });

  it("ignores round 5's result when the game ends level overall", () => {
    const game = roundGame([10, 0, 0, 0, 5], [0, 5, 0, 0, 10]);
    expect(game.winner).toBeNull();
    expect(findComeback(game)).toBeNull();
  });
});

describe("underdog insight", () => {
  it("counts only rounds with an underdog, and level rounds separately", () => {
    // Cumulative A-B before R2-R5: 10-0, 10-10, 15-10, 15-20.
    // R2 B wins, R3 no underdog, R4 B wins (10 v 0? 10-10 -> 15-10 means A), R5.
    const game = roundGame([10, 0, 5, 0, 10], [0, 10, 0, 10, 0]);
    const insight = underdogInsight("aos", "all", [game]);
    expect(insight).toMatchObject({ games: 1, n: 3, levelRounds: 1, won: 3, tied: 0, lost: 0 });
    expect(insight.byRound.map((row) => row.n)).toEqual([1, 0, 1, 1]);
  });

  it("counts underdogs who went on to win the game", () => {
    // B is the underdog before R2, R3 and R4, then wins overall.
    const game = roundGame([10, 5, 5, 0, 0], [0, 5, 5, 5, 20]);
    expect(game.winner).toBe("B");
    const insight = underdogInsight("aos", "all", [game]);
    expect(insight.wonGame).toBe(4);
    expect(insight.comebacks[0]).toMatchObject({ winner: "B", loser: "A", deficit: 10, beforeRound: 2 });
  });

  it("finds no comeback when the winner never trailed", () => {
    expect(findComeback(roundGame([10, 10, 10, 10, 10], [5, 5, 5, 5, 5]))).toBeNull();
  });

  it("orders comebacks by size", () => {
    const small = roundGame([3, 0, 0, 0, 0], [0, 5, 0, 0, 0], { gameId: 1 });
    const large = roundGame([20, 0, 0, 0, 0], [0, 0, 0, 0, 25], { gameId: 2 });
    expect(underdogInsight("aos", "all", [small, large]).comebacks.map((c) => c.deficit)).toEqual([20, 3]);
  });
});

describe("round 2 leaders and swings", () => {
  it("counts leaders who won, drew and lost", () => {
    const won = roundGame([10, 10, 5, 5, 5], [5, 5, 5, 5, 5], { gameId: 1 });
    const lost = roundGame([10, 10, 0, 0, 0], [5, 5, 10, 10, 10], { gameId: 2 });
    const drew = roundGame([10, 5, 0, 0, 0], [5, 5, 5, 0, 0], { gameId: 3 });
    const level = roundGame([5, 5, 10, 0, 0], [5, 5, 0, 0, 0], { gameId: 4 });
    const result = roundTwoLeaders("aos", "all", [won, lost, drew, level]);
    expect(result).toMatchObject({ n: 3, won: 1, lost: 1, drew: 1 });
    expect(result.blown).toEqual([{ gameId: 2, label: "Game 1", player: "A", lead: 10, winner: "B" }]);
  });

  it("ranks round margins and flags a lead change", () => {
    const swings = roundSwings("aos", "all", [roundGame([5, 0, 20, 5, 5], [0, 10, 0, 5, 0])]);
    expect(swings[0]).toMatchObject({ round: 3, player: "A", scored: 20, conceded: 0, swing: 20, flippedLead: true });
    expect(swings.find((s) => s.round === 2)).toMatchObject({ player: "B", flippedLead: true });
    expect(swings.find((s) => s.round === 5)).toMatchObject({ flippedLead: false });
    expect(swings.some((s) => s.round === 4)).toBe(false);
  });
});

const seat = (over: Partial<SeatView>): SeatView => ({
  playerId: 1,
  player: "Matt",
  faction: "Skaven",
  score: 50,
  isWinner: false,
  isFirst: false,
  listId: null,
  listName: null,
  listPoints: null,
  battleFormation: null,
  listMatchConfidence: "High",
  listMatchNotes: null,
  rulesSource: null,
  rulesSourceBasis: null,
  release: null,
  ...over,
});

let nextId = 1;
const game = (firstWins: boolean | "tie", over: Partial<GameView> = {}, seats?: SeatView[]): GameView => ({
  id: nextId++,
  gameNumber: 1,
  playedOn: "2026-01-01",
  recordedOn: null,
  mode: "standard",
  pointsLevel: 2000,
  handbookYear: "2025-26",
  battleplan: "Roiling Roots",
  battleplanMatchConfidence: "High",
  battleplanMatchNotes: null,
  firstPlayer: "Matt",
  firstPlayerSource: "BG Stats",
  notes: null,
  roundScoresSource: null,
  roundScoresNotes: null,
  hasRounds: false,
  hasRoundSplit: false,
  seats: seats ?? [
    seat({ isFirst: true, isWinner: firstWins === true, score: firstWins === true ? 60 : firstWins === "tie" ? 50 : 40 }),
    seat({ playerId: 2, player: "Kurt", faction: "Seraphon", isWinner: firstWins === false, score: 50 }),
  ],
  ...over,
});

describe("first turn", () => {
  it("counts wins from the first player's side and shows sources", () => {
    const result = firstTurnInsight("aos", "all", [
      game(true),
      game(false),
      game("tie", { firstPlayerSource: "Chat (inferred)" }),
      game(true, { firstPlayer: null, firstPlayerSource: null }, [seat({ isWinner: true }), seat({ playerId: 2, player: "Kurt" })]),
    ]);
    expect(result).toMatchObject({ n: 3, missing: 1, recorded: 2, inferred: 1 });
    expect(result.overall).toMatchObject({ wins: 1, losses: 1, ties: 1 });
    expect(result.byPlayer[0]).toMatchObject({ key: "Matt" });
    expect(result.byFaction[0].key).toBe("Skaven");
  });

  it("uses High-confidence plans only for the plan split", () => {
    const result = firstTurnInsight("aos", "all", [game(true), game(true, { battleplanMatchConfidence: "Medium" })]);
    expect(result.byPlan[0].tally.n).toBe(1);
    expect(result.planExcluded).toBe(1);
  });
});

describe("battleplans", () => {
  it("averages combined score and splits first player and factions", () => {
    const result = battleplanInsight("aos", "all", [game(true), game(false), game(true, { battleplan: null, battleplanMatchConfidence: "None" })]);
    expect(result).toMatchObject({ n: 2, excluded: 1 });
    expect(result.rows[0]).toMatchObject({ plan: "Roiling Roots", n: 2, averageCombined: 100, scoredN: 2 });
    expect(result.rows[0].first).toMatchObject({ wins: 1, losses: 1 });
    expect(result.rows[0].factions.map((f) => f.key).sort()).toEqual(["Seraphon", "Skaven"]);
  });

  it("ignores Spearhead", () => {
    expect(battleplanInsight("aos", "all", [game(true, { mode: "spearhead" })]).n).toBe(0);
  });
});

describe("objectives versus tactics", () => {
  it("averages objectives and tactics per player", () => {
    const g = withSplit(roundGame([10, 10, 10, 10, 10], [5, 5, 5, 5, 5]), [5, 0, 0, 0, 0], [0, 0, 0, 0, 5]);
    expect(objectivesInsight("aos", "all", [g]).players[0]).toMatchObject({
      player: "A",
      n: 1,
      averageObjectives: 45,
      averageTactics: 5,
      tacticsShare: 0.1,
    });
  });

  it("flags a winner who trailed on objectives", () => {
    // A: 30 obj + 10 tac = 40. B: 35 obj + 0 tac = 35. Margin 5.
    const g = withSplit(roundGame([8, 8, 8, 8, 8], [7, 7, 7, 7, 7]), [2, 2, 2, 2, 2], [0, 0, 0, 0, 0]);
    const result = objectivesInsight("aos", "all", [g]);
    expect(result).toMatchObject({ decisive: 1, closeGames: 1, closeDecisive: 1, closeDecidedByTactics: 1 });
    expect(result.decidedByTactics[0]).toMatchObject({ winner: "A", objectiveLeader: "B", margin: 5 });
  });

  it("counts level objectives as decided by tactics", () => {
    const g = withSplit(roundGame([10, 5, 5, 5, 5], [5, 5, 5, 5, 5]), [5, 0, 0, 0, 0], [0, 0, 0, 0, 0]);
    expect(objectivesInsight("aos", "all", [g]).decidedByTactics[0].objectiveLeader).toBeNull();
  });

  it("does not flag a winner who also led on objectives", () => {
    const g = withSplit(roundGame([10, 10, 10, 10, 10], [5, 5, 5, 5, 5]), [0, 0, 0, 0, 0], [5, 0, 0, 0, 0]);
    expect(objectivesInsight("aos", "all", [g]).decidedByTactics).toEqual([]);
  });

  it("counts a tie as close but never as decided", () => {
    const g = withSplit(roundGame([10, 0, 0, 0, 0], [5, 5, 0, 0, 0]), [5, 0, 0, 0, 0], [0, 0, 0, 0, 0]);
    expect(objectivesInsight("aos", "all", [g])).toMatchObject({ decisive: 0, closeGames: 1, closeTied: 1, decidedByTactics: [] });
  });

  it("leaves out games with round totals only", () => {
    expect(objectivesInsight("aos", "all", [roundGame([10, 0, 0, 0, 0], [5, 0, 0, 0, 0])]).n).toBe(0);
  });
});

describe("points levels", () => {
  it("groups by level in order with scoring and first-player results", () => {
    const rows = pointsLevelInsight("aos", "all", [game(true), game(false, { pointsLevel: 1000 }), game(true, { mode: "spearhead", pointsLevel: null })]);
    expect(rows.map((row) => row.level)).toEqual([1000, 2000]);
    expect(rows[1]).toMatchObject({ n: 1, scoredN: 1, averageScore: 55, averageCombined: 110, averageMargin: 10 });
    expect(rows[1].first).toMatchObject({ wins: 1 });
    expect(rows[1].players.map((p) => p.key).sort()).toEqual(["Kurt", "Matt"]);
  });
});

describe("tactics", () => {
  const list = (id: number, tactics: string[]) => ({ id, tactics }) as ArmyList;
  const lists = [list(1, ["Alpha", "Beta"]), list(2, ["Alpha", "Gamma"]), list(3, [])];
  const seats = (a: number, b: number, confidence: "High" | "Medium" = "High") => [
    seat({ listId: a, isFirst: true, isWinner: true }),
    seat({ playerId: 2, player: "Kurt", listId: b, listMatchConfidence: confidence }),
  ];

  it("calculates pick rates and pairs from High-confidence uses", () => {
    const result = tacticsInsight("aos", "all", [game(true, {}, seats(1, 2)), game(true, {}, seats(1, 2, "Medium")), game(true, {}, seats(1, 3))], lists, [], new Map());
    // Uses: game 1 both seats, game 2 first seat only (Medium), game 3 first
    // seat only (list 3 has no tactics). List 1 is used three times, list 2 once.
    expect(result).toMatchObject({ n: 4, excluded: 2 });
    expect(result.rows.map((row) => [row.tactic, row.picks, row.pickRate])).toEqual([
      ["Alpha", 4, 1],
      ["Beta", 3, 0.75],
      ["Gamma", 1, 0.25],
    ]);
    expect(result.pairs).toEqual([
      { pair: "Alpha + Beta", count: 3, share: 0.75 },
      { pair: "Alpha + Gamma", count: 1, share: 0.25 },
    ]);
  });

  it("calculates scoring rate and VP only where tactics are named", () => {
    const g = game(true, {}, seats(1, 2));
    const round: RoundGame = withSplit(roundGame([10, 10, 0, 0, 0], [5, 0, 0, 0, 0], { gameId: g.id, a: "Matt", b: "Kurt", winner: "Matt" }), [5, 5, 0, 0, 0], [5, 0, 0, 0, 0]);
    const scored = new Map([[g.id, [
      { player: "Matt", tactic: "Alpha", round: 1 },
      { player: "Matt", tactic: "Alpha", round: 2 },
      { player: "Kurt", tactic: "Gamma", round: 1 },
    ]]]);
    const result = tacticsInsight("aos", "all", [g, game(true, {}, seats(1, 2))], lists, [round], scored);
    expect(result.namedGames).toBe(1);
    const alpha = result.rows.find((row) => row.tactic === "Alpha")!;
    expect(alpha).toMatchObject({ picks: 4, namedPicks: 2, namedScored: 1, scoringRate: 0.5, vpPerPick: 5 });
    expect(result.rows.find((row) => row.tactic === "Beta")).toMatchObject({ namedPicks: 1, namedScored: 0, scoringRate: 0 });
    expect(alpha.gameVpN).toBe(2);
    expect(alpha.averageGameTacticVp).toBe(7.5);
  });

  it("has no scoring rate without named data", () => {
    const result = tacticsInsight("aos", "all", [game(true, {}, seats(1, 2))], lists, [], new Map());
    expect(result.rows[0]).toMatchObject({ scoringRate: null, vpPerPick: null, averageGameTacticVp: null });
  });
});

describe("buildRoundGames", () => {
  const rows = (player: string, count: number): RoundRow[] =>
    Array.from({ length: count }, (_, i) => ({ player, round: i + 1, objectives: null, tactics: null, total: 5 }));

  it("keeps only games with five rounds for both players", () => {
    const full = game(true);
    const partial = game(true);
    const none = game(true);
    const result = buildRoundGames("aos", "all", [full, partial, none], new Map([
      [full.id, [...rows("Matt", 5), ...rows("Kurt", 5)]],
      [partial.id, [...rows("Matt", 5), ...rows("Kurt", 3)]],
    ]));
    expect(result.map((g) => g.gameId)).toEqual([full.id]);
  });
});

describe("insights on the real league data", () => {
  const db = seededDb();
  let standard: GameView[];
  let spearhead: GameView[];
  let roundGames: RoundGame[];
  let lists: ArmyList[];
  let scored: Map<number, { player: string; tactic: string; round: number }[]>;
  const number = (label: string) => roundGames.find((g) => g.label === label)!;

  beforeAll(async () => {
    const appDb = db as unknown as AppDb;
    const games = await fetchBothGames(appDb);
    standard = scopeGames(games, { game: "aos", handbook: null, points: "all", pointsInUrl: false });
    spearhead = scopeGames(games, { game: "spearhead", handbook: null, points: "all", pointsInUrl: false });
    roundGames = buildRoundGames("aos", "all", standard, await fetchAllRounds(appDb, "aos"));
    lists = await fetchArmyLists(appDb, "aos");
    scored = await fetchAllTacticsScored(appDb, "aos");
  });

  it("first player went 9-10-1, with game 5 inferred", () => {
    const result = firstTurnInsight("aos", "all", standard);
    expect(result).toMatchObject({ n: 20, recorded: 19, inferred: 1, missing: 0 });
    expect(result.overall).toMatchObject({ wins: 9, losses: 10, ties: 1 });
  });

  it("Spearhead has 26 known first players, 18-5-3", () => {
    const result = firstTurnInsight("spearhead", "all", spearhead);
    expect(result).toMatchObject({ n: 26, missing: 53, inferred: 0 });
    expect(result.overall).toMatchObject({ wins: 18, losses: 5, ties: 3 });
  });

  it("has 15 round games, with 3 level starts across rounds 2-5", () => {
    expect(roundGames).toHaveLength(15);
    const insight = underdogInsight("aos", "all", roundGames);
    expect(insight.levelRounds).toBe(3);
    expect(insight.n).toBe(57);
    expect(insight.won + insight.tied + insight.lost).toBe(57);
  });

  it("derives game 14's level rounds by hand", () => {
    // Kurt v Jonty: 5-5, 17-15, 32-32, 47-39.
    const game14 = number("Game 14");
    const underdogs = deriveUnderdogs(game14).map((r) => r.underdog);
    expect(underdogs).toEqual([null, null, "Jonty", null, "Jonty"]);
  });

  it("finds the four real comebacks, biggest first", () => {
    const { comebacks, decisiveGames } = underdogInsight("aos", "all", roundGames);
    expect(decisiveGames).toBe(14);
    expect(comebacks.map((c) => [c.label, c.winner, c.deficit])).toEqual([
      ["Game 17", "Jonty", 14],
      ["Game 1", "Matt", 4],
      ["Game 10", "Jonty", 2],
      ["Game 16", "Matt", 1],
    ]);
  });

  it("finds three round-2 leaders who lost", () => {
    const result = roundTwoLeaders("aos", "all", roundGames);
    expect(result).toMatchObject({ n: 15, won: 11, drew: 1, lost: 3 });
    expect(result.blown.map((b) => b.label)).toEqual(["Game 17", "Game 1", "Game 10"]);
  });

  it("finds the 20-point swing rounds", () => {
    const top = roundSwings("aos", "all", roundGames).filter((s) => s.swing === 20);
    expect(top.map((s) => s.label).sort()).toEqual(["Game 10", "Game 11", "Game 6"]);
  });

  it("uses 12 High-confidence plans", () => {
    const result = battleplanInsight("aos", "all", standard);
    expect(result).toMatchObject({ n: 12, excluded: 8 });
    expect(result.rows.reduce((n, row) => n + row.n, 0)).toBe(12);
  });

  it("finds tactics deciding games in the 14 split games", () => {
    const result = objectivesInsight("aos", "all", roundGames);
    expect(result).toMatchObject({ n: 14, decisive: 13, closeGames: 3, closeDecisive: 2, closeTied: 1, closeDecidedByTactics: 1 });
    expect(result.decidedByTactics.map((d) => d.label).sort()).toEqual(["Game 10", "Game 7"]);
  });

  it("covers all four points levels", () => {
    expect(pointsLevelInsight("aos", "all", standard).map((row) => [row.level, row.n])).toEqual([[1000, 3], [1250, 4], [1500, 1], [2000, 12]]);
  });

  it("has named tactic scoring for only game 20", () => {
    const result = tacticsInsight("aos", "all", standard, lists, roundGames, scored);
    expect(result.namedGames).toBe(1);
    expect(result.n + result.excluded).toBe(39);
    expect(result.rows.find((row) => row.tactic === "Siege of Ashes")).toMatchObject({ namedPicks: 1, namedScored: 1, vpPerPick: 10 });
  });
});

describe("tactic levels", () => {
  it("counts levels per round and per game from the round split", () => {
    const g = game(true);
    // A scores tactics 10, 5, 5, 0, 0 (4 levels); B scores 0, 5, 0, 5, 0 (2 levels).
    const round = withSplit(
      roundGame([20, 15, 10, 5, 5], [10, 10, 5, 10, 5], { gameId: g.id }),
      [10, 5, 5, 0, 0],
      [0, 5, 0, 5, 0],
    );
    const result = tacticLevelsInsight("aos", "all", [g], [round], new Map())!;
    expect(result).toMatchObject({ splitGames: 1, playerGames: 2, averageLevels: 3, named: null });
    expect(result.rounds.map((row) => [row.round, row.levels, row.both])).toEqual([
      [1, 2, 1],
      [2, 2, 0],
      [3, 1, 0],
      [4, 1, 0],
      [5, 0, 0],
    ]);
    expect(result.rounds[0].average).toBe(1);
    expect(result.levelCounts.filter((row) => row.count > 0)).toEqual([
      { levels: 2, count: 1 },
      { levels: 4, count: 1 },
    ]);
  });

  it("works out how far each named card got from its rounds", () => {
    const g = game(true);
    const scored = new Map([[g.id, [
      { player: "Matt", tactic: "Alpha", round: 1 },
      { player: "Matt", tactic: "Alpha", round: 3 },
      { player: "Matt", tactic: "Alpha", round: 4 },
      { player: "Matt", tactic: "Beta", round: 2 },
      { player: "Kurt", tactic: "Alpha", round: 2 },
    ]]]);
    const result = tacticLevelsInsight("aos", "all", [g], [], scored)!;
    expect(result.splitGames).toBe(0);
    expect(result.rounds).toEqual([]);
    expect(result.named).toEqual({
      games: 1,
      cards: 3,
      levels: [
        { level: 1, reached: 3, averageRound: 5 / 3 },
        { level: 2, reached: 1, averageRound: 3 },
        { level: 3, reached: 1, averageRound: 4 },
      ],
    });
  });

  it("is null with no split or named data, and leaves out other games and points", () => {
    expect(tacticLevelsInsight("aos", "all", [game(true)], [], new Map())).toBeNull();
    const small = game(true, { pointsLevel: 1000 });
    const round = withSplit(roundGame([5, 5, 5, 5, 5], [5, 5, 5, 5, 5], { gameId: small.id, pointsLevel: 1000 }), [5, 0, 0, 0, 0], [0, 0, 0, 0, 0]);
    expect(tacticLevelsInsight("aos", "2000", [small], [round], new Map())).toBeNull();
    expect(tacticLevelsInsight("spearhead", "all", [small], [round], new Map())).toBeNull();
  });
});
