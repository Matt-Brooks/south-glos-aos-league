import { describe, expect, it } from "vitest";
import { scoredLevels, tacticRuleProblems, type ScoreSheet } from "./levels";

describe("scoredLevels", () => {
  it("numbers each card's rounds in order: the nth round scored is level n", () => {
    const result = scoredLevels([
      { player: "Matt", tactic: "B", round: 4 },
      { player: "Matt", tactic: "A", round: 3 },
      { player: "Matt", tactic: "A", round: 1 },
      { player: "Matt", tactic: "B", round: 1 },
      { player: "Matt", tactic: "A", round: 5 },
    ]);
    expect(result.map((row) => [row.tactic, row.round, row.level])).toEqual([
      ["B", 4, 2],
      ["A", 3, 2],
      ["A", 1, 1],
      ["B", 1, 1],
      ["A", 5, 3],
    ]);
  });

  it("counts each player's copy of a card separately", () => {
    const result = scoredLevels([
      { player: "Matt", tactic: "A", round: 2 },
      { player: "Kurt", tactic: "A", round: 3 },
    ]);
    expect(result.map((row) => row.level)).toEqual([1, 1]);
  });

  it("flags a fourth scoring rather than clamping it", () => {
    const result = scoredLevels([1, 2, 3, 4].map((round) => ({ tactic: "A", round })));
    expect(result.map((row) => row.level)).toEqual([1, 2, 3, 4]);
  });
});

describe("tacticRuleProblems", () => {
  const sheet = (over: Partial<ScoreSheet> = {}): ScoreSheet => ({
    rounds: [1, 2, 3, 4, 5].map(() => ({ objectives: 10, tactics: 5, total: 15 })),
    tacticsScored: [],
    final: 75,
    ...over,
  });

  it("accepts the most a game can score: 50 objectives, 30 tactics, 80 in all", () => {
    const tactics = [10, 10, 5, 5, 0];
    const full = sheet({
      rounds: tactics.map((vp) => ({ objectives: 10, tactics: vp, total: 10 + vp })),
      tacticsScored: [
        { tactic: "A", round: 1 },
        { tactic: "B", round: 1 },
        { tactic: "A", round: 2 },
        { tactic: "B", round: 2 },
        { tactic: "A", round: 3 },
        { tactic: "B", round: 4 },
      ],
      final: 80,
    });
    expect(tacticRuleProblems(full)).toEqual([]);
  });

  it("warns about more than three levels of one card", () => {
    const problems = tacticRuleProblems(
      sheet({ tacticsScored: [1, 2, 3, 4].map((round) => ({ tactic: "A", round })) }),
    );
    expect(problems).toEqual(["A is ticked in 4 rounds, but a tactic has only 3 levels."]);
  });

  it("warns about two levels of one card in a round", () => {
    const problems = tacticRuleProblems(
      sheet({ tacticsScored: [{ tactic: "A", round: 2 }, { tactic: "A", round: 2 }] }),
    );
    expect(problems).toEqual(["A can score only one level in round 2."]);
  });

  it("warns about more than 10 tactic VP in a round", () => {
    const rounds = sheet().rounds.map((round, index) => ({ ...round, tactics: index === 2 ? 15 : 0 }));
    expect(tacticRuleProblems(sheet({ rounds }))).toEqual([
      "Round 3 has 15 tactic VP. The most a round can score is 10.",
    ]);
  });

  it("warns about more than 30 tactic VP, 50 objective VP or 80 in all", () => {
    const rounds = [1, 2, 3, 4, 5].map(() => ({ objectives: 11, tactics: 10, total: 21 }));
    expect(tacticRuleProblems(sheet({ rounds, final: 105 }))).toEqual([
      "Tactics add up to 50 VP. The most a game can score is 30.",
      "Objectives add up to 55 VP. The most a game can score is 50.",
      "The final score is 105. The most a game can score is 80.",
    ]);
  });

  it("leaves totals it can't add up unchecked", () => {
    const rounds = sheet().rounds.map((round, index) =>
      index === 0 ? { objectives: null, tactics: null, total: 99 } : { ...round, objectives: 20, tactics: 10 },
    );
    expect(tacticRuleProblems(sheet({ rounds, final: null }))).toEqual([]);
  });
});
