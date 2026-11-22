import { describe, expect, it } from "vitest";
import type { GameView, SeatView } from "./games";
import { filterGamesByRules, parseRulesFilter } from "./games";
import { compareRulesSources } from "./insights";

const seat = (over: Partial<SeatView>): SeatView => ({
  playerId: 1,
  player: "Kurt",
  faction: "Sons of Behemat",
  score: 50,
  isWinner: false,
  isFirst: false,
  listId: 1,
  listName: "List",
  listPoints: 2000,
  battleFormation: null,
  listMatchConfidence: "High",
  listMatchNotes: "",
  rulesSource: "index",
  rulesSourceBasis: "date_comparison",
  release: null,
  ...over,
});

const game = (seats: SeatView[], over: Partial<GameView> = {}): GameView => ({
  id: 1,
  gameNumber: 1,
  playedOn: "2026-01-01",
  recordedOn: null,
  mode: "standard",
  pointsLevel: 2000,
  handbookYear: "2025-26",
  battleplan: null,
  battleplanMatchConfidence: "None",
  battleplanMatchNotes: null,
  firstPlayer: null,
  firstPlayerSource: null,
  notes: null,
  roundScoresSource: null,
  roundScoresNotes: null,
  hasRounds: false,
  hasRoundSplit: false,
  seats,
  ...over,
});

const mixed = (indexWon: boolean | "tie") =>
  game([
    seat({ isWinner: indexWon === true, score: indexWon === true ? 60 : 40 }),
    seat({
      player: "Matt",
      faction: "Soulblight Gravelords",
      rulesSource: "battletome",
      isWinner: indexWon === false,
      score: 50,
    }),
  ]);

describe("compareRulesSources", () => {
  it("calculates n, win rate, ties and average score", () => {
    const result = compareRulesSources("aos", [mixed(true), mixed(false), mixed("tie")]);
    expect(result.index).toMatchObject({
      n: 3,
      wins: 1,
      ties: 1,
      losses: 1,
      scoredN: 3,
      isLowSample: true,
    });
    expect(result.index.winRate).toBeCloseTo(1 / 3);
    expect(result.index.averageScore).toBeCloseTo(140 / 3);
    expect(result.battletome).toMatchObject({ n: 3, wins: 1, ties: 1, losses: 1 });
    expect(result.headToHead).toEqual({
      n: 3,
      indexWins: 1,
      ties: 1,
      indexLosses: 1,
    });
  });

  it("ignores Spearhead games and seats with no list", () => {
    const result = compareRulesSources("aos", [
      game([seat({ isWinner: true })], { mode: "spearhead" }),
      game([seat({ listId: null, isWinner: true })]),
    ]);
    expect(result.index.n).toBe(0);
    expect(result.index.winRate).toBeNull();
    expect(result.index.averageScore).toBeNull();
    expect(result.caveats[0]).toContain("not enough games");
  });

  it("leaves blank scores out of the average", () => {
    const result = compareRulesSources("aos", [
      game([seat({ score: null }), seat({ score: 40 })]),
    ]);
    expect(result.index.n).toBe(2);
    expect(result.index.scoredN).toBe(1);
    expect(result.index.averageScore).toBe(40);
  });

  it("says plainly when the sample is low", () => {
    const { caveats } = compareRulesSources("aos", [mixed(true)]);
    expect(caveats[0]).toContain("Low sample");
  });

  it("calls under 30 small and does not claim either side is stronger", () => {
    const { caveats } = compareRulesSources("aos", 
      Array.from({ length: 9 }, () => mixed(false)),
    );
    expect(caveats[0]).toContain("Small sample: only 9 index lists");
    expect(caveats[0]).toContain("not evidence");
  });

  it("names a player and army that dominates the index sample", () => {
    const { caveats } = compareRulesSources("aos", 
      Array.from({ length: 6 }, () => mixed(false)),
    );
    expect(caveats.join(" ")).toContain(
      "6 of the 6 index lists were Kurt's Sons of Behemat",
    );
  });

  it("explains that battletome mirrors pull the win rate to 50%", () => {
    const mirror = game([
      seat({ rulesSource: "battletome", isWinner: true }),
      seat({ rulesSource: "battletome", player: "Matt" }),
    ]);
    const { caveats } = compareRulesSources("aos", [mixed(true), mirror]);
    expect(caveats.join(" ")).toContain("1 games had a battletome list on both");
  });
});

describe("filterGamesByRules", () => {
  const indexGame = game([seat({})], { id: 1 });
  const tomeGame = game([seat({ rulesSource: "battletome" })], { id: 2 });
  const noList = game([seat({ listId: null })], { id: 3 });

  it("keeps everything for all", () => {
    expect(filterGamesByRules([indexGame, tomeGame, noList], "all")).toHaveLength(3);
  });

  it("filters to games with a list of that source", () => {
    expect(
      filterGamesByRules([indexGame, tomeGame, noList], "index").map((g) => g.id),
    ).toEqual([1]);
    expect(
      filterGamesByRules([indexGame, tomeGame, noList], "battletome").map((g) => g.id),
    ).toEqual([2]);
  });

  it("treats unknown filter values as all", () => {
    expect(parseRulesFilter("index")).toBe("index");
    expect(parseRulesFilter("nonsense")).toBe("all");
    expect(parseRulesFilter(undefined)).toBe("all");
  });
});
