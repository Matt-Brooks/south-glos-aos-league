import { fetchBothGames } from "../../test/games";
import { beforeAll, describe, expect, it } from "vitest";
import { seededDb } from "../../test/db";
import type { AppDb } from "../../db";
import {
  fetchAllRounds,
  type GameView,
  type RoundRow,
  type SeatView,
} from "../games";
import { eloHistory, expectedScore, updateElo } from "./elo";
import { leagueRecords, leagueTable, playerStreaks } from "./league";
import { factionMatrix, playerMatrix } from "./matrix";
import { factionProfile, firstTurnRecord, playerProfile } from "./profiles";
import { breakdown, tally } from "./record";
import { playerRoundStats } from "./rounds";
import {
  parseStatsFilters,
  playerGames,
  playersIn,
  scopeGames,
  statsHref,
  statsQuery,
} from "./scope";

const seat = (over: Partial<SeatView>): SeatView => ({
  playerId: 1,
  player: "Matt",
  faction: "Soulblight Gravelords",
  score: 50,
  isWinner: false,
  isFirst: false,
  listId: null,
  listName: null,
  listPoints: null,
  battleFormation: null,
  listMatchConfidence: null,
  listMatchNotes: null,
  rulesSource: null,
  rulesSourceBasis: null,
  release: null,
  ...over,
});

let nextId = 1;
/** A game of a v b. Winner is decided by the scores. */
function game(
  a: [string, number | null, string?],
  b: [string, number | null, string?],
  over: Partial<GameView> = {},
  winner?: string,
): GameView {
  const id = nextId++;
  const isWin = (me: typeof a, other: typeof a) =>
    winner ? winner === me[0] : me[1] !== null && other[1] !== null && me[1] > other[1];
  return {
    id,
    gameNumber: id,
    playedOn: `2026-01-${String(id % 28 + 1).padStart(2, "0")}`,
    recordedOn: null,
    mode: "standard",
    pointsLevel: 2000,
    handbookYear: "2025-26",
    battleplan: "Roiling Roots",
    battleplanMatchConfidence: "High",
    battleplanMatchNotes: null,
    firstPlayer: a[0],
    firstPlayerSource: "BG Stats",
    notes: null,
    roundScoresSource: null,
    roundScoresNotes: null,
    hasRounds: false,
    hasRoundSplit: false,
    seats: [
      seat({ playerId: 1, player: a[0], score: a[1], faction: a[2] ?? "Soulblight Gravelords", isWinner: isWin(a, b), isFirst: true }),
      seat({ playerId: 2, player: b[0], score: b[1], faction: b[2] ?? "Sons of Behemat", isWinner: isWin(b, a) }),
    ],
    ...over,
  };
}

describe("filters and scope", () => {
  it("takes the game from the path and ignores invalid values", () => {
    expect(parseStatsFilters("aos", {}, "all")).toEqual({ game: "aos", handbook: null, points: "all", pointsInUrl: false });
    expect(parseStatsFilters("aos", { mode: "spearhead", handbook: "soon" }, "all")).toEqual({
      game: "aos",
      handbook: null,
      points: "all",
      pointsInUrl: false,
    });
  });

  it("drops the handbook filter for Spearhead", () => {
    expect(parseStatsFilters("spearhead", { handbook: "2025-26" }, "all")).toEqual({
      game: "spearhead",
      handbook: null,
      points: "all",
      pointsInUrl: false,
    });
  });

  it("builds clean URLs", () => {
    expect(statsQuery({ game: "aos", handbook: null, points: "all", pointsInUrl: false })).toBe("");
    expect(statsHref("/stats", { game: "aos", handbook: "2026-27", points: "all", pointsInUrl: false })).toBe(
      "/aos/stats?handbook=2026-27",
    );
  });

  it("never mixes modes, and includes other players", () => {
    const games = [
      game(["Matt", 60], ["Kurt", 40]),
      game(["Matt", 20], ["Kurt", 10], { mode: "spearhead" }),
      game(["Matt", 20], ["Ben", 10], { mode: "spearhead" }),
      game(["Matt (Thom)", 20], ["Jonty", 10], { mode: "spearhead" }),
    ];
    expect(scopeGames(games, { game: "aos", handbook: null, points: "all", pointsInUrl: false })).toHaveLength(1);
    const spearhead = scopeGames(games, { game: "spearhead", handbook: null, points: "all", pointsInUrl: false });
    expect(spearhead).toHaveLength(3);
    expect(playersIn("spearhead", spearhead)).toEqual(["Ben", "Jonty", "Kurt", "Matt", "Matt (Thom)"]);
  });

  it("filters by handbook and sorts oldest first", () => {
    const later = game(["Matt", 60], ["Kurt", 40], { playedOn: "2026-09-01", handbookYear: "2026-27" });
    const earlier = game(["Matt", 60], ["Kurt", 40], { playedOn: "2025-12-01" });
    expect(scopeGames([later, earlier], { game: "aos", handbook: null, points: "all", pointsInUrl: false }).map((g) => g.id)).toEqual([earlier.id, later.id]);
    expect(scopeGames([later, earlier], { game: "aos", handbook: "2026-27", points: "all", pointsInUrl: false }).map((g) => g.id)).toEqual([later.id]);
  });
});

describe("tally", () => {
  it("counts wins, losses, ties and averages", () => {
    const entries = playerGames("aos", "all", 
      [game(["Matt", 60], ["Kurt", 40]), game(["Matt", 30], ["Kurt", 50]), game(["Matt", 45], ["Kurt", 45])],
      "Matt",
    );
    const result = tally("aos", "all", entries);
    expect(result).toMatchObject({ n: 3, wins: 1, losses: 1, ties: 1, scoredN: 3 });
    expect(result.winRate).toBeCloseTo(1 / 3);
    expect(result.averageFor).toBeCloseTo(45);
    expect(result.averageAgainst).toBeCloseTo(45);
    expect(result.averageMargin).toBeCloseTo(0);
  });

  it("counts a blank-score result but leaves it out of averages", () => {
    const entries = playerGames("aos", "all", 
      [game(["Matt", null], ["Kurt", null], {}, "Matt"), game(["Matt", 20], ["Kurt", 10])],
      "Matt",
    );
    const result = tally("aos", "all", entries);
    expect(result).toMatchObject({ n: 2, wins: 2, scoredN: 1, averageFor: 20, averageMargin: 10 });
  });

  it("returns null rates for no games", () => {
    expect(tally("aos", "all", [])).toMatchObject({ n: 0, winRate: null, averageFor: null, averageMargin: null });
  });

  it("groups by key, most played first, skipping null keys", () => {
    const entries = playerGames("aos", "all", 
      [game(["Matt", 60], ["Kurt", 40]), game(["Matt", 60], ["Kurt", 40]), game(["Matt", 60], ["Thom", 40])],
      "Matt",
    );
    expect(breakdown("aos", "all", entries, (e) => e.opponent.player).map((r) => [r.key, r.tally.n])).toEqual([["Kurt", 2], ["Thom", 1]]);
    expect(breakdown("aos", "all", entries, () => null)).toEqual([]);
  });
});

describe("league table and records", () => {
  const games = [
    game(["Matt", 80], ["Jonty", 33]),
    game(["Thom", 75], ["Jonty", 28]),
    game(["Kurt", 55], ["Thom", 55]),
    game(["Matt", 40], ["Kurt", 41]),
  ];

  it("ranks by win rate and includes players with no games last", () => {
    const table = leagueTable("aos", "all", games.slice(0, 1), ["Matt", "Jonty", "Kurt"]);
    expect(table.map((row) => row.player)).toEqual(["Matt", "Jonty", "Kurt"]);
    expect(table[2].tally.winRate).toBeNull();
  });

  it("returns every game tied for biggest win", () => {
    expect(leagueRecords("aos", "all", games).biggestWins.map((r) => r.value)).toEqual([47, 47]);
  });

  it("treats a tie as the closest game", () => {
    const [closest] = leagueRecords("aos", "all", games).closestGames;
    expect(closest.value).toBe(0);
    expect(closest.summary).toContain("55");
  });

  it("finds highest and lowest individual scores", () => {
    const records = leagueRecords("aos", "all", games);
    expect(records.highestScores[0].summary).toBe("Matt 80 v Jonty 33");
    expect(records.lowestScores[0].value).toBe(28);
  });

  it("ignores games with blank scores", () => {
    const records = leagueRecords("aos", "all", [game(["Matt", null], ["Kurt", null], {}, "Matt")]);
    expect(records.scoredGames).toBe(0);
    expect(records.biggestWins).toEqual([]);
  });
});

describe("streaks", () => {
  const sequence = (scores: [number, number][]) =>
    scores.map(([a, b]) => game(["Matt", a], ["Kurt", b]));

  it("finds longest and current streaks", () => {
    const streak = playerStreaks("aos", "all", 
      sequence([[60, 40], [60, 40], [60, 40], [40, 60], [40, 60], [60, 40]]),
      "Matt",
    );
    expect(streak).toMatchObject({ n: 6, longestWin: 3, longestLoss: 2, current: { result: "win", length: 1 } });
  });

  it("a tie breaks a streak", () => {
    const streak = playerStreaks("aos", "all", sequence([[60, 40], [50, 50], [60, 40]]), "Matt");
    expect(streak.longestWin).toBe(1);
  });

  it("handles no games", () => {
    expect(playerStreaks("aos", "all", [], "Matt")).toMatchObject({ n: 0, longestWin: 0, current: null });
  });
});

describe("Elo", () => {
  it("gives equal players a 50% expectation", () => {
    expect(expectedScore(1000, 1000)).toBe(0.5);
  });

  it("moves 16 points between equal players with K=32", () => {
    expect(updateElo(1000, 1000, "win")).toEqual([1016, 984]);
    expect(updateElo(1000, 1000, "loss")).toEqual([984, 1016]);
  });

  it("counts a tie as half a win", () => {
    expect(updateElo(1000, 1000, "tie")).toEqual([1000, 1000]);
    const [higher, lower] = updateElo(1200, 1000, "tie");
    expect(higher).toBeLessThan(1200);
    expect(lower).toBeGreaterThan(1000);
  });

  it("rewards an upset more than an expected win", () => {
    const [upset] = updateElo(1000, 1200, "win");
    const [expected] = updateElo(1200, 1000, "win");
    expect(upset - 1000).toBeGreaterThan(expected - 1200);
  });

  it("replays games from 1000 in order and conserves total rating", () => {
    const history = eloHistory("aos", "all", 
      [game(["Matt", 60], ["Kurt", 40]), game(["Kurt", 60], ["Thom", 40]), game(["Matt", 50], ["Thom", 50])],
      ["Matt", "Kurt", "Thom"],
    );
    expect(history.steps).toHaveLength(4);
    expect(history.steps[0].ratings).toEqual({ Matt: 1000, Kurt: 1000, Thom: 1000 });
    expect(history.steps[1].ratings.Matt).toBe(1016);
    const total = Object.values(history.steps[3].ratings).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(3000);
    expect(history.final[0].player).toBe("Matt");
    expect(history.final.find((r) => r.player === "Matt")!.n).toBe(2);
  });
});

describe("round stats", () => {
  const rows = (player: string, split: boolean, totals: number[]): RoundRow[] =>
    totals.map((total, i) => ({
      player,
      round: i + 1,
      objectives: split ? total - 5 : null,
      tactics: split ? 5 : null,
      total,
    }));

  it("uses only games with round data and says how many", () => {
    const withData = game(["Matt", 50], ["Kurt", 40]);
    const totalsOnly = game(["Matt", 60], ["Kurt", 40]);
    const noData = game(["Matt", 70], ["Kurt", 40]);
    const stats = playerRoundStats("aos", "all", 
      playerGames("aos", "all", [withData, totalsOnly, noData], "Matt"),
      new Map([
        [withData.id, rows("Matt", true, [10, 10, 10, 10, 10])],
        [totalsOnly.id, rows("Matt", false, [20, 10, 10, 10, 10])],
      ]),
    );
    expect(stats).toMatchObject({ gamesInScope: 3, gamesWithRounds: 2, gamesWithSplit: 1 });
    expect(stats.perRound[0]).toEqual({ round: 1, average: 15, n: 2 });
    expect(stats.perRound[1]).toEqual({ round: 2, average: 10, n: 2 });
  });

  it("averages objectives and tactics per game from split games only", () => {
    const split = game(["Matt", 50], ["Kurt", 40]);
    const totalsOnly = game(["Matt", 60], ["Kurt", 40]);
    const stats = playerRoundStats("aos", "all", 
      playerGames("aos", "all", [split, totalsOnly], "Matt"),
      new Map([
        [split.id, rows("Matt", true, [10, 10, 10, 10, 10])],
        [totalsOnly.id, rows("Matt", false, [12, 12, 12, 12, 12])],
      ]),
    );
    expect(stats.averageObjectives).toBe(25);
    expect(stats.averageTactics).toBe(25);
  });

  it("returns nulls with no round data", () => {
    const stats = playerRoundStats("aos", "all", playerGames("aos", "all", [game(["Matt", 50], ["Kurt", 40])], "Matt"), new Map());
    expect(stats).toMatchObject({ gamesWithRounds: 0, averageObjectives: null });
    expect(stats.perRound[0]).toEqual({ round: 1, average: null, n: 0 });
  });
});

describe("matrices", () => {
  it("shows each player's record from the row's side", () => {
    const matrix = playerMatrix("aos", "all", 
      [game(["Matt", 60], ["Kurt", 40]), game(["Kurt", 50], ["Matt", 50]), game(["Kurt", 60], ["Matt", 40]), game(["Matt", 70], ["Kurt", 40])],
      ["Matt", "Kurt"],
    );
    expect(matrix.cells.Matt.Kurt).toEqual({ n: 4, wins: 2, losses: 1, ties: 1 });
    expect(matrix.cells.Kurt.Matt).toEqual({ n: 4, wins: 1, losses: 2, ties: 1 });
    expect(matrix.cells.Matt.Matt.n).toBe(0);
    expect(matrix.n).toBe(4);
  });

  it("builds a faction matrix from factions in play", () => {
    const matrix = factionMatrix("aos", "all", [game(["Matt", 60, "Seraphon"], ["Kurt", 40, "Skaven"])]);
    expect(matrix.labels).toEqual(["Seraphon", "Skaven"]);
    expect(matrix.cells.Seraphon.Skaven).toEqual({ n: 1, wins: 1, losses: 0, ties: 0 });
  });

  it("counts a mirror match once, with no win or loss", () => {
    const matrix = factionMatrix("aos", "all", [game(["Matt", 60, "Skaven"], ["Kurt", 40, "Skaven"])]);
    expect(matrix.cells.Skaven.Skaven).toEqual({ n: 1, wins: 0, losses: 0, ties: 0 });
  });

  it("skips games with a missing faction", () => {
    const missing = game(["Matt", 60], ["Kurt", 40]);
    missing.seats[0].faction = null;
    expect(factionMatrix("aos", "all", [missing]).n).toBe(0);
  });
});

describe("profiles", () => {
  it("counts recorded and inferred first players, and says how many were inferred", () => {
    const recorded = game(["Matt", 60], ["Kurt", 40]);
    const second = game(["Kurt", 60], ["Matt", 40]);
    const inferred = game(["Matt", 60], ["Kurt", 40], { firstPlayerSource: "Chat (inferred)" });
    const missing = game(["Matt", 60], ["Kurt", 40], { firstPlayer: null, firstPlayerSource: null });
    missing.seats[0].isFirst = false;
    const record = firstTurnRecord("aos", "all", playerGames("aos", "all", [recorded, second, inferred, missing], "Matt"));
    expect(record).toMatchObject({ n: 3, inferred: 1, excluded: 1 });
    expect(record.first).toMatchObject({ n: 2, wins: 2 });
    expect(record.second).toMatchObject({ n: 1, losses: 1 });
  });

  it("counts only High confidence plans", () => {
    const profile = playerProfile("aos", "all", 
      "Matt",
      [
        game(["Matt", 60], ["Kurt", 40]),
        game(["Matt", 60], ["Kurt", 40], { battleplanMatchConfidence: "Medium" }),
        game(["Matt", 60], ["Kurt", 40], { battleplan: null, battleplanMatchConfidence: "None" }),
      ],
      new Map(),
    );
    expect(profile.byPlan).toHaveLength(1);
    expect(profile.byPlan[0].tally.n).toBe(1);
    expect(profile.planExcluded).toBe(2);
  });

  it("breaks a player's record down by faction, points and opponent", () => {
    const profile = playerProfile("aos", "all", 
      "Matt",
      [
        game(["Matt", 60, "Seraphon"], ["Kurt", 40]),
        game(["Matt", 40, "Skaven"], ["Thom", 60], { pointsLevel: 1000 }),
      ],
      new Map(),
    );
    expect(profile.overall).toMatchObject({ n: 2, wins: 1, losses: 1 });
    expect(profile.byFaction.map((r) => r.key).sort()).toEqual(["Seraphon", "Skaven"]);
    expect(profile.byPoints.map((r) => r.key).sort()).toEqual(["1000", "2000"]);
    expect(profile.byOpponent.map((r) => r.key).sort()).toEqual(["Kurt", "Thom"]);
  });

  it("builds a faction profile and leaves mirrors out of its record", () => {
    const profile = factionProfile("aos", "all", "Skaven", [
      game(["Matt", 60, "Skaven"], ["Kurt", 40, "Seraphon"]),
      game(["Thom", 30, "Skaven"], ["Jonty", 50, "Ironjawz"]),
      game(["Matt", 60, "Skaven"], ["Kurt", 40, "Skaven"]),
    ]);
    expect(profile.overall).toMatchObject({ n: 2, wins: 1, losses: 1, averageFor: 45 });
    expect(profile.mirrorGames).toBe(1);
    expect(profile.byPlayer.map((r) => r.key).sort()).toEqual(["Matt", "Thom"]);
    expect(profile.byOpponentFaction.map((r) => r.key).sort()).toEqual(["Ironjawz", "Seraphon"]);
  });
});

describe("stats on the real league data", () => {
  const db = seededDb();
  let games: GameView[];
  let rounds: Map<number, RoundRow[]>;

  beforeAll(async () => {
    games = await fetchBothGames(db as unknown as AppDb);
    rounds = await fetchAllRounds(db as unknown as AppDb, "aos");
  });

  const standard = () => scopeGames(games, { game: "aos", handbook: null, points: "all", pointsInUrl: false });
  const spearhead = () => scopeGames(games, { game: "spearhead", handbook: null, points: "all", pointsInUrl: false });

  it("matches the standard league records", () => {
    const table = Object.fromEntries(leagueTable("aos", "all", standard()).map((r) => [r.player, r.tally]));
    expect(table.Matt).toMatchObject({ n: 10, wins: 8, losses: 2, ties: 0 });
    expect(table.Thom).toMatchObject({ n: 10, wins: 4, losses: 5, ties: 1 });
    expect(table.Jonty).toMatchObject({ n: 10, wins: 4, losses: 6, ties: 0 });
    expect(table.Kurt).toMatchObject({ n: 10, wins: 3, losses: 6, ties: 1 });
  });

  it("balances wins and losses in both modes", () => {
    for (const [league, scoped] of [["aos", standard()], ["spearhead", spearhead()]] as const) {
      const rows = leagueTable(league, "all", scoped);
      expect(rows.reduce((n, r) => n + r.tally.wins, 0)).toBe(
        rows.reduce((n, r) => n + r.tally.losses, 0),
      );
      expect(rows.reduce((n, r) => n + r.tally.n, 0)).toBe(scoped.length * 2);
    }
  });

  it("includes Ben and Matt (Thom) in all 79 Spearhead games", () => {
    expect(spearhead()).toHaveLength(79);
    const table = Object.fromEntries(leagueTable("spearhead", "all", spearhead()).map((r) => [r.player, r.tally]));
    expect(Object.keys(table).sort()).toEqual(["Ben", "Jonty", "Kurt", "Matt", "Matt (Thom)", "Thom"]);
    expect(table.Ben).toMatchObject({ n: 1, losses: 1 });
    expect(table["Matt (Thom)"].n).toBe(3);
    expect(table.Matt.n).toBe(52);
    expect(playerMatrix("spearhead", "all", spearhead()).cells.Matt.Ben).toMatchObject({ n: 1, wins: 1 });
    const elo = eloHistory("spearhead", "all", spearhead()).final;
    expect(elo).toHaveLength(6);
    expect(elo.reduce((n, r) => n + r.rating, 0)).toBeCloseTo(6000);
  });

  it("finds the real records, including ties", () => {
    const records = leagueRecords("aos", "all", standard());
    expect(records.scoredGames).toBe(20);
    expect(records.biggestWins.map((r) => r.value)).toEqual([47, 47]);
    expect(records.closestGames.map((r) => r.label)).toEqual(["Game 8"]);
    expect(records.highestScores[0].value).toBe(80);
    expect(records.lowestScores.map((r) => r.value)).toEqual([28, 28]);
  });

  it("keeps total Elo at 4000", () => {
    const { final } = eloHistory("aos", "all", standard());
    expect(final.reduce((n, r) => n + r.rating, 0)).toBeCloseTo(4000);
    expect(final[0].player).toBe("Matt");
  });

  it("round stats cover 15 games, with 14 having a split", () => {
    const totals = ["Matt", "Thom", "Jonty", "Kurt"].map((player) =>
      playerRoundStats("aos", "all", playerGames("aos", "all", standard(), player), rounds),
    );
    expect(totals.reduce((n, s) => n + s.gamesWithRounds, 0)).toBe(30);
    expect(totals.reduce((n, s) => n + s.gamesWithSplit, 0)).toBe(28);
  });

  it("includes game 5's inferred first player and discloses it", () => {
    for (const player of ["Thom", "Jonty"]) {
      expect(firstTurnRecord("aos", "all", playerGames("aos", "all", standard(), player))).toMatchObject({
        n: 10,
        inferred: 1,
        excluded: 0,
      });
    }
    expect(firstTurnRecord("aos", "all", playerGames("aos", "all", standard(), "Matt")).inferred).toBe(0);
  });

  it("uses 12 high-confidence plans across the league", () => {
    const planGames = ["Matt", "Thom", "Jonty", "Kurt"]
      .flatMap((player) => playerProfile("aos", "all", player, standard(), rounds).byPlan)
      .reduce((n, row) => n + row.tally.n, 0);
    expect(planGames).toBe(24);
  });

  it("groups Hedonites under one spelling", () => {
    const { labels } = factionMatrix("aos", "all", standard());
    expect(labels).toContain("Hedonites of Slaanesh");
    expect(labels.filter((label) => label.startsWith("Hedonites"))).toHaveLength(1);
    expect(playerMatrix("aos", "all", standard()).n).toBe(20);
  });
});
