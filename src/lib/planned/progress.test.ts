import { describe, expect, it } from "vitest";
import type { RoundInput, ScoringMode } from "../admin/game-input";
import {
  COMMAND_POINTS,
  TRACKER_SAFETY_MAX,
  battleRound,
  clampTracker,
  cleanTrackers,
  describeRound,
  emptySeatProgress,
  mergeProgress,
  roundNumber,
  roundScored,
  sameScores,
  seatScore,
  roundStartTrackers,
  startingCommandPoints,
  type PlannedProgress,
} from "./progress";
import { gameTrackers, seasonTrackers } from "./trackers";

/** Objectives per round for each player, null for unscored. */
function game(a: (number | null)[], b: (number | null)[], scoring: ScoringMode = "split"): PlannedProgress {
  const seat = (values: (number | null)[]) => {
    const progress = emptySeatProgress();
    values.forEach((value, i) => {
      progress.rounds[i] =
        scoring === "totals" ? { objectives: null, tactics: null, total: value } : { objectives: value, tactics: null, total: null };
    });
    return progress;
  };
  return { scoring, firstPlayerId: null, seats: [seat(a), seat(b)] };
}

describe("battleRound", () => {
  it("starts at the top of round 1", () => {
    expect(battleRound(game([], []))).toEqual({ complete: false, round: 1, half: "top" });
  });

  it("is the bottom of a round once one player has scored it", () => {
    expect(battleRound(game([6], []))).toEqual({ complete: false, round: 1, half: "bottom" });
    expect(battleRound(game([], [6]))).toEqual({ complete: false, round: 1, half: "bottom" });
  });

  it("moves on once both have scored, counting 0 as scored and blank as not", () => {
    expect(battleRound(game([6], [0]))).toEqual({ complete: false, round: 2, half: "top" });
    expect(battleRound(game([6, 3], [0]))).toEqual({ complete: false, round: 2, half: "bottom" });
    expect(roundScored({ objectives: 0, tactics: null, total: null }, "split")).toBe(true);
    expect(roundScored({ objectives: null, tactics: 5, total: null }, "split")).toBe(false);
  });

  it("stays on the first round with a gap, even if a later one is scored", () => {
    expect(battleRound(game([6, null, 4], [6, 2, 4]))).toEqual({ complete: false, round: 2, half: "bottom" });
  });

  it("is complete when both have scored all five rounds", () => {
    const round = battleRound(game([1, 2, 3, 4, 0], [5, 5, 5, 5, 5]));
    expect(round).toEqual({ complete: true });
    expect(describeRound(round)).toBe("All five rounds scored");
  });

  it("counts round totals when the game is scored that way", () => {
    expect(battleRound(game([10, 12], [8], "totals"))).toEqual({ complete: false, round: 2, half: "bottom" });
    const split: RoundInput = { objectives: 4, tactics: null, total: null };
    expect(roundScored(split, "totals")).toBe(false);
  });

  it("describes the round for the scoreboard", () => {
    expect(describeRound({ complete: false, round: 2, half: "bottom" })).toBe("Battle round 2 · Bottom");
  });
});

describe("seatScore", () => {
  it("adds objectives and tactics, or round totals, skipping unscored rounds", () => {
    const progress = game([6, null, 0], [4, 4]);
    progress.seats[0].rounds[0].tactics = 5;
    expect(seatScore(progress.seats[0], "split")).toBe(11);
    expect(seatScore(progress.seats[1], "split")).toBe(8);
    expect(seatScore(game([10, 12], [])["seats"][0], "split")).toBe(22);
    expect(seatScore(game([10, 12], [], "totals").seats[0], "totals")).toBe(22);
  });
});

describe("roundNumber", () => {
  it("is the round being played, and 6 once every round is scored", () => {
    expect(roundNumber(battleRound(game([], [])))).toBe(1);
    expect(roundNumber(battleRound(game([6], [])))).toBe(1);
    expect(roundNumber(battleRound(game([6], [4])))).toBe(2);
    expect(roundNumber(battleRound(game([6, 1, 1, 1, 1], [6, 1, 1, 1, 1])))).toBe(6);
  });
});

describe("mergeProgress", () => {
  const objectives = (progress: PlannedProgress | null) => progress?.seats.map((seat) => seat.rounds.map((r) => r.objectives));

  it("keeps rounds another device saved, and adds the ones changed here", () => {
    const merged = mergeProgress(game([6], []), game([], []), game([], [4]));
    expect(objectives(merged)).toEqual([[6, null, null, null, null], [4, null, null, null, null]]);
  });

  it("applies a cleared round, and the later save wins when both changed the same one", () => {
    expect(objectives(mergeProgress(game([6, 2], [4]), game([6], [4]), game([], [4])))![0]).toEqual([null, 2, null, null, null]);
    expect(objectives(mergeProgress(game([6], []), game([], []), game([3], [])))![0][0]).toBe(3);
  });

  it("changes nothing when the same save is sent twice", () => {
    const once = mergeProgress(game([], []), game([], []), game([6], []))!;
    expect(mergeProgress(once, game([], []), game([6], []))).toEqual(once);
  });

  it("merges tactics by round", () => {
    const saved = game([1, 1], []);
    saved.seats[0].tacticsScored = [{ tactic: "A", round: 1 }];
    const next = game([], []);
    next.seats[0].tacticsScored = [{ tactic: "B", round: 2 }];
    expect(mergeProgress(saved, game([], []), next)!.seats[0].tacticsScored).toEqual([
      { tactic: "A", round: 1 },
      { tactic: "B", round: 2 },
    ]);
  });

  it("changes the first player and scoring only when this device did", () => {
    const saved = { ...game([], []), firstPlayerId: 7 };
    expect(mergeProgress(saved, game([], []), game([6], []))!.firstPlayerId).toBe(7);
    expect(mergeProgress(saved, game([], []), { ...game([], []), firstPlayerId: 9 })!.firstPlayerId).toBe(9);
    expect(mergeProgress(game([], []), game([], []), game([], [], "totals"))!.scoring).toBe("totals");
    // Another device switched to totals, so split scores can't be added.
    expect(mergeProgress(game([], [], "totals"), game([], []), game([6], []))).toBeNull();
  });
});

describe("sameScores", () => {
  it("compares every round, the tactics and how they're scored", () => {
    expect(sameScores(game([6], [4]), game([6], [4]))).toBe(true);
    expect(sameScores(game([6], [4]), game([6], []))).toBe(false);
    expect(sameScores(game([], []), game([], [], "totals"))).toBe(false);
    const ticked = game([6], [4]);
    ticked.seats[1].tacticsScored = [{ tactic: "A", round: 1 }];
    expect(sameScores(ticked, game([6], [4]))).toBe(false);
  });
});

describe("trackers", () => {
  const fury = { key: "fury_level", name: "Fury Level", min: 0, max: 7 };
  const rage = { key: "rage_dice", name: "Rage Dice", min: 0, max: null, roundStartFrom: "fury_level" };

  it("starts a new round with 4 Command Points, Fury kept and Rage Dice equal to the Fury Level", () => {
    const defs = gameTrackers("2026-27");
    expect(roundStartTrackers(defs, { command_points: 1, fury_level: 6, rage_dice: 11 })).toEqual({
      command_points: 4,
      fury_level: 6,
      rage_dice: 6,
    });
    expect(roundStartTrackers(defs, { command_points: 0 })).toEqual({ command_points: 4, rage_dice: 0 });
    // 2025-26 has no Fury or Rage, so only Command Points change.
    expect(roundStartTrackers(gameTrackers("2025-26"), { command_points: 2 })).toEqual({ command_points: 4 });
  });

  it("starts Command Points at 4, or 5 with at least 50 points spare", () => {
    expect(startingCommandPoints(2000, 2000)).toBe(4);
    expect(startingCommandPoints(1951, 2000)).toBe(4);
    expect(startingCommandPoints(1950, 2000)).toBe(5);
    expect(startingCommandPoints(960, 1000)).toBe(4);
    expect(startingCommandPoints(null, 2000)).toBe(4);
  });

  it("keeps Command Points between 0 and 5", () => {
    expect(clampTracker(COMMAND_POINTS, 6)).toBe(5);
    expect(clampTracker(COMMAND_POINTS, -1)).toBe(0);
    expect(clampTracker(COMMAND_POINTS, 3.7)).toBe(3);
  });

  it("caps a counter with no maximum only at the safety limit", () => {
    expect(clampTracker(rage, 40)).toBe(40);
    expect(clampTracker(rage, 1000)).toBe(TRACKER_SAFETY_MAX);
    expect(clampTracker(fury, 8)).toBe(7);
  });

  it("keeps only the game's counters, starting missing ones at their minimum", () => {
    expect(cleanTrackers([COMMAND_POINTS, fury], { command_points: 9, rage_dice: 3, other: 1 })).toEqual({
      command_points: 5,
      fury_level: 0,
    });
    expect(cleanTrackers([COMMAND_POINTS], { command_points: "4" })).toEqual({ command_points: 0 });
  });

  it("adds Fury and Rage for 2026-27 games only", () => {
    expect(seasonTrackers("2026-27")).toEqual([fury, rage]);
    expect(seasonTrackers("2025-26")).toEqual([]);
    expect(gameTrackers("2025-26")).toEqual([COMMAND_POINTS]);
    expect(gameTrackers("2026-27").map((t) => t.key)).toEqual(["command_points", "fury_level", "rage_dice"]);
  });
});
