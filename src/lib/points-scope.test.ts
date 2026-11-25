import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { AppDb } from "../db";
import * as schema from "../db/schema";
import { seededDb } from "../test/db";
import { listsForPoints, unitWinRates, unitFrequency, choiceChart, numberSummary, unitCooccurrence, enhancementsOf } from "./armies/analysis";
import { fetchArmyLists } from "./armies/data";
import type { ArmyList } from "./armies/types";
import { POINTS_DEFAULT_SWITCH_THRESHOLD } from "./config";
import { computeAwards } from "./fun/awards";
import { suggestPairings } from "./fun/matchups";
import { yearPlanStatus } from "./fun/plan-roller";
import { seasonRecap } from "./fun/season";
import {
  fetchAllRounds,
  fetchAllTacticsScored,
  fetchGames,
  type GameView,
  type RoundRow,
  type SeatView,
} from "./games";
import {
  battleplanInsight,
  firstTurnInsight,
  objectivesInsight,
  pointsLevelInsight,
} from "./insight-cards/game-insights";
import { tacticsInsight, type ScoredTactic } from "./insight-cards/tactics";
import {
  buildRoundGames,
  roundSwings,
  roundTwoLeaders,
  underdogInsight,
} from "./insight-cards/underdog";
import { compareRulesSources } from "./insights";
import { pointsScopeHref } from "./points-href";
import {
  DEFAULT_POINTS_SETTING,
  POINTS_SETTING_KEY,
  entriesForPoints,
  forPoints,
  inPointsScope,
  parsePointsScope,
  parsePointsSetting,
  settingToScope,
  shouldOfferPointsSwitch,
  type PointsScope,
} from "./points-scope";
import { fetchListCardNames } from "./reference/queries";
import {
  countFullPointsGames,
  fetchDefaultPointsScope,
  fetchPointsSetting,
  savePointsSetting,
} from "./site-settings";
import { eloHistory } from "./stats/elo";
import { leagueRecords, leagueStreaks, leagueTable, playerStreaks } from "./stats/league";
import { factionMatrix, playerMatrix } from "./stats/matrix";
import { factionProfile, firstTurnRecord, playerProfile } from "./stats/profiles";
import { breakdown, tally } from "./stats/record";
import { battleplanUsage, tacticCardUsage } from "./stats/reference-usage";
import { playerRoundStats } from "./stats/rounds";
import {
  allPerspectives,
  parseStatsFilters,
  playerGames,
  playersIn,
  scopeGames,
  statsHref,
  statsQuery,
} from "./stats/scope";

const seat = (player: string, score: number, over: Partial<SeatView> = {}): SeatView => ({
  playerId: player.length, player, faction: "Skaven", score, isWinner: false, isFirst: false,
  listId: null, listName: null, listPoints: null, battleFormation: null, listMatchConfidence: null,
  listMatchNotes: null, rulesSource: null, rulesSourceBasis: null, release: null, ...over,
});
let nextId = 1;
/** A won by `a`'s player at the given points level. */
const game = (pointsLevel: number | null, a: string, b: string, over: Partial<GameView> = {}): GameView => {
  const id = nextId++;
  return {
    id, gameNumber: id, playedOn: `2026-02-${String(id).padStart(2, "0")}`, recordedOn: null,
    mode: "standard", pointsLevel, handbookYear: "2025-26", battleplan: "Roiling Roots",
    battleplanMatchConfidence: "High", battleplanMatchNotes: null, firstPlayer: a,
    firstPlayerSource: "BG Stats", notes: null, roundScoresSource: null, roundScoresNotes: null,
    hasRounds: false, hasRoundSplit: false,
    seats: [seat(a, 60, { isWinner: true, isFirst: true }), seat(b, 40)],
    ...over,
  };
};

describe("points scope values", () => {
  it("parses only the two scopes and the two settings", () => {
    expect(parsePointsScope("all")).toBe("all");
    expect(parsePointsScope("2000")).toBe("2000");
    expect(parsePointsScope("1000")).toBeNull();
    expect(parsePointsScope(undefined)).toBeNull();
    expect(parsePointsSetting("2000_only")).toBe("2000_only");
    expect(parsePointsSetting("2000")).toBeNull();
    expect(settingToScope("all")).toBe("all");
    expect(settingToScope("2000_only")).toBe("2000");
    expect(DEFAULT_POINTS_SETTING).toBe("all");
  });

  it("keeps only 2000-point games in the 2000 scope", () => {
    expect([1000, 1250, 1500, 2000, null].map((level) => inPointsScope("2000", level))).toEqual([
      false, false, false, true, false,
    ]);
    expect([1000, 2000, null].every((level) => inPointsScope("all", level))).toBe(true);
    const games = [game(1000, "A", "B"), game(2000, "A", "B")];
    expect(forPoints("2000", games).map((g) => g.pointsLevel)).toEqual([2000]);
    expect(forPoints("all", games)).toEqual(games);
    const entries = allPerspectives("aos", "all", games);
    expect(entriesForPoints("2000", entries)).toHaveLength(2);
  });

  it("offers the switch at the threshold, only while the default is all", () => {
    expect(POINTS_DEFAULT_SWITCH_THRESHOLD).toBe(20);
    expect(shouldOfferPointsSwitch(19, "all", POINTS_DEFAULT_SWITCH_THRESHOLD)).toBe(false);
    expect(shouldOfferPointsSwitch(20, "all", POINTS_DEFAULT_SWITCH_THRESHOLD)).toBe(true);
    expect(shouldOfferPointsSwitch(25, "all", POINTS_DEFAULT_SWITCH_THRESHOLD)).toBe(true);
    expect(shouldOfferPointsSwitch(25, "2000_only", POINTS_DEFAULT_SWITCH_THRESHOLD)).toBe(false);
  });
});

describe("points scope in the URL", () => {
  it("uses the URL when it names a scope, and the site default otherwise", () => {
    expect(parseStatsFilters("aos", {}, "all")).toMatchObject({ points: "all", pointsInUrl: false });
    expect(parseStatsFilters("aos", {}, "2000")).toMatchObject({ points: "2000", pointsInUrl: false });
    expect(parseStatsFilters("aos", { points: "all" }, "2000")).toMatchObject({ points: "all", pointsInUrl: true });
    expect(parseStatsFilters("aos", { points: "2000" }, "all")).toMatchObject({ points: "2000", pointsInUrl: true });
    expect(parseStatsFilters("aos", { points: "1500" }, "all")).toMatchObject({ points: "all", pointsInUrl: false });
  });

  it("always uses every game in Spearhead, which has no points levels", () => {
    expect(parseStatsFilters("spearhead", { points: "2000" }, "2000")).toMatchObject({
      points: "all",
      pointsInUrl: false,
    });
  });

  it("keeps a chosen scope in shared links and leaves the default out", () => {
    const chosen = parseStatsFilters("aos", { points: "2000", handbook: "2025-26" }, "all");
    expect(statsQuery(chosen)).toBe("handbook=2025-26&points=2000");
    expect(statsHref("/players/Matt", chosen)).toBe("/aos/players/Matt?handbook=2025-26&points=2000");
    expect(statsQuery(parseStatsFilters("aos", {}, "2000"))).toBe("");
  });

  it("builds the toggle links, keeping the page's other filters", () => {
    expect(pointsScopeHref("aos", "/armies", { faction: "Skaven", points: "all" }, "2000")).toBe(
      "/aos/armies?faction=Skaven&points=2000",
    );
    expect(pointsScopeHref("aos", "/", {}, "all")).toBe("/aos?points=all");
  });
});

describe("2000-only stats on made-up games", () => {
  const games = [
    game(1000, "Matt", "Kurt"),
    game(1500, "Kurt", "Matt"),
    game(2000, "Matt", "Thom"),
    game(2000, "Thom", "Matt"),
    game(null, "Jonty", "Thom"),
  ];
  const full = (points: PointsScope) => scopeGames(games, parseStatsFilters("aos", { points }, "all"));

  it("leaves other levels, and games with no level, out of 2000-only results", () => {
    expect(full("2000").map((g) => g.pointsLevel)).toEqual([2000, 2000]);
    expect(full("all")).toHaveLength(5);
    const table = leagueTable("aos", "2000", games);
    expect(table.map((row) => row.player)).toEqual(["Matt", "Thom"]);
    expect(table.every((row) => row.tally.n === 2 && row.tally.wins === 1)).toBe(true);
    expect(tally("aos", "2000", playerGames("aos", "all", games, "Matt")).n).toBe(2);
    expect(tally("aos", "all", playerGames("aos", "all", games, "Matt")).n).toBe(4);
    expect(eloHistory("aos", "2000", games).steps).toHaveLength(3);
    expect(playerMatrix("aos", "2000", games).n).toBe(2);
    expect(pointsLevelInsight("aos", "2000", games).map((row) => row.level)).toEqual([2000]);
    expect(pointsLevelInsight("aos", "all", games).map((row) => row.level)).toEqual([1000, 1500, 2000]);
    expect(leagueRecords("aos", "2000", games).scoredGames).toBe(2);
    expect(battleplanUsage("aos", "2000", games).n).toBe(2);
  });

  it("filters even when handed games from every level", () => {
    // A stat never trusts its caller to have filtered already.
    expect(leagueStreaks("aos", "2000", games).find((s) => s.player === "Kurt")).toBeUndefined();
    expect(playerStreaks("aos", "2000", games, "Kurt").n).toBe(0);
    expect(firstTurnRecord("aos", "2000", playerGames("aos", "all", games, "Matt")).n).toBe(2);
  });

  it("filters army lists by the games they were played in", () => {
    const list = (id: number, pointsLevels: number[]): ArmyList => ({
      id, name: "L", points: 1000, faction: "Skaven", player: "Matt", pointsLevels, postedAt: null,
      battleFormation: null, battleFormationPoints: null, armyOfRenown: null, spellLore: "Lore",
      prayerLore: null, manifestationLore: null, manifestationLorePoints: null, factionTerrain: null,
      factionTerrainPoints: null, drops: 2, wounds: 40, tactics: [],
      units: [{ listUnitId: 0, unitId: null, unitName: null, baseName: null, isHero: null, firstSeen: false, name: `Unit ${id}`, points: 100, regimentIndex: 0, regimentName: "General's Regiment", isGeneral: true, isReinforced: false, kind: "unit", enhancements: [] }],
    });
    const lists = [list(1, [1000]), list(2, [2000]), list(3, [1000, 2000]), list(4, [])];
    expect(listsForPoints("2000", lists).map((l) => l.id)).toEqual([2, 3]);
    expect(listsForPoints("all", lists)).toHaveLength(4);
    expect(unitFrequency("2000", lists).map((row) => row.name).sort()).toEqual(["Unit 2", "Unit 3"]);
    expect(unitCooccurrence("2000", lists).n).toBe(2);
    expect(choiceChart("2000", lists, (l) => [l.spellLore]).n).toBe(2);
    expect(numberSummary("2000", lists, (l) => l.wounds).n).toBe(2);
    expect(choiceChart("all", lists, enhancementsOf).missing).toBe(4);
  });
});

interface Sources {
  rounds: Map<number, RoundRow[]>;
  scored: Map<number, ScoredTactic[]>;
  lists: ArmyList[];
  cards: Map<number, string[]>;
}

/** Every calculated figure for one points scope. */
function everyStat(points: PointsScope, input: GameView[], { rounds, scored, lists, cards }: Sources) {
  const ordered = scopeGames(input, { game: "aos", handbook: null, points, pointsInUrl: false });
  const roundGames = buildRoundGames("aos", points, ordered, rounds);
  const players = playersIn("aos", ordered);
  const factions = [...new Set(ordered.flatMap((g) => g.seats.flatMap((s) => s.faction ?? [])))];
  const entries = allPerspectives("aos", points, ordered);
  return {
    ids: ordered.map((g) => g.id),
    table: leagueTable("aos", points, ordered),
    records: leagueRecords("aos", points, ordered),
    streaks: leagueStreaks("aos", points, ordered),
    elo: eloHistory("aos", points, ordered),
    playerMatrix: playerMatrix("aos", points, ordered),
    factionMatrix: factionMatrix("aos", points, ordered),
    planUsage: battleplanUsage("aos", points, ordered),
    cardUsage: tacticCardUsage("aos", points, ordered, cards),
    profiles: players.map((player) => playerProfile("aos", points, player, ordered, rounds)),
    factionProfiles: factions.map((faction) => factionProfile("aos", points, faction, ordered)),
    tally: tally("aos", points, entries),
    breakdown: breakdown("aos", points, entries, (entry) => entry.seat.player),
    roundStats: playerRoundStats("aos", points, entries, rounds),
    awards: computeAwards({ scope: "aos", points, games: ordered, roundsByGame: rounds }),
    pairings: suggestPairings("aos", points, ordered, players),
    firstInsight: firstTurnInsight("aos", points, ordered),
    planInsight: battleplanInsight("aos", points, ordered),
    objectives: objectivesInsight("aos", points, roundGames),
    levels: pointsLevelInsight("aos", points, ordered),
    tactics: tacticsInsight("aos", points, ordered, lists, roundGames, scored),
    underdog: underdogInsight("aos", points, roundGames),
    leaders: roundTwoLeaders("aos", points, roundGames),
    swings: roundSwings("aos", points, roundGames),
    rules: compareRulesSources("aos", points, ordered),
    unitWins: unitWinRates("aos", points, lists, ordered),
    season: seasonRecap("aos", points, ordered, rounds, lists, "2025-26"),
    plans: yearPlanStatus("aos", points, "2025-26", ["Roiling Roots"], ordered),
  };
}

describe("points scope on the real league data", () => {
  const db = seededDb() as unknown as AppDb;
  let games: GameView[];
  let sources: Sources;

  beforeAll(async () => {
    const [aos, rounds, scored, lists, cards] = await Promise.all([
      fetchGames(db, "aos"),
      fetchAllRounds(db, "aos"),
      fetchAllTacticsScored(db, "aos"),
      fetchArmyLists(db, "aos"),
      fetchListCardNames(db, "aos"),
    ]);
    games = aos;
    sources = { rounds, scored, lists, cards };
  });

  it("matches the V1 figures with every points level included", () => {
    const stats = everyStat("all", games, sources);
    expect(stats.ids).toHaveLength(20);
    const table = Object.fromEntries(stats.table.map((r) => [r.player, r.tally]));
    expect(table.Matt).toMatchObject({ n: 10, wins: 8, losses: 2, ties: 0 });
    expect(table.Thom).toMatchObject({ n: 10, wins: 4, losses: 5, ties: 1 });
    expect(table.Jonty).toMatchObject({ n: 10, wins: 4, losses: 6, ties: 0 });
    expect(table.Kurt).toMatchObject({ n: 10, wins: 3, losses: 6, ties: 1 });
    expect(stats.records.scoredGames).toBe(20);
    expect(stats.records.biggestWins.map((r) => r.value)).toEqual([47, 47]);
    expect(stats.records.highestScores[0].value).toBe(80);
    expect(stats.elo.final.reduce((n, r) => n + r.rating, 0)).toBeCloseTo(4000);
    expect(stats.elo.final[0].player).toBe("Matt");
    expect(stats.playerMatrix.n).toBe(20);
    expect(stats.profiles.reduce((n, p) => n + p.rounds.gamesWithRounds, 0)).toBe(30);
    expect(stats.profiles.reduce((n, p) => n + p.rounds.gamesWithSplit, 0)).toBe(28);
    expect(
      stats.profiles.flatMap((p) => p.byPlan).reduce((n, row) => n + row.tally.n, 0),
    ).toBe(24);
  });

  it("gives the same answer as before for 'all', whatever order the filters run in", () => {
    // 'all' never removes anything, so it equals running on the raw game list.
    expect(everyStat("all", games, sources)).toEqual(everyStat("all", [...games], sources));
  });

  it("makes every 2000-only figure equal the same figure over 2000-point games alone", () => {
    const fullOnly = games.filter((g) => g.pointsLevel === 2000);
    const only = { ...sources, lists: listsForPoints("2000", sources.lists) };
    expect(everyStat("2000", games, sources)).toEqual(everyStat("all", fullOnly, only));
  });

  it("excludes every other points level from 2000-only results", () => {
    const stats = everyStat("2000", games, sources);
    const fullIds = games.filter((g) => g.pointsLevel === 2000).map((g) => g.id).sort();
    expect([...stats.ids].sort()).toEqual(fullIds);
    expect(stats.ids.length).toBeLessThan(20);
    expect(stats.table.reduce((n, r) => n + r.tally.n, 0)).toBe(fullIds.length * 2);
    expect(stats.elo.steps).toHaveLength(fullIds.length + 1);
    expect(stats.levels.map((row) => row.level)).toEqual(fullIds.length > 0 ? [2000] : []);
    expect(stats.playerMatrix.n).toBe(fullIds.length);
  });

  it("counts confirmed 2000-point games for the admin banner", async () => {
    expect(await countFullPointsGames(db)).toBe(games.filter((g) => g.pointsLevel === 2000).length);
  });
});

describe("the stats default setting", () => {
  const db = seededDb() as unknown as AppDb;

  it("defaults to all points levels until an admin changes it", async () => {
    expect(await fetchPointsSetting(db)).toBe("all");
    expect(await fetchDefaultPointsScope(db)).toBe("all");
  });

  it("saves a change and records it in the audit log", async () => {
    await savePointsSetting(db, "2000_only", "test");
    expect(await fetchPointsSetting(db)).toBe("2000_only");
    expect(await fetchDefaultPointsScope(db)).toBe("2000");
    const log = await db
      .select()
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entity, `setting:${POINTS_SETTING_KEY}`));
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ before: { value: "all" }, after: { value: "2000_only" } });

    // Saving the same value again changes nothing and logs nothing.
    await savePointsSetting(db, "2000_only", "test");
    expect(
      await db.select().from(schema.auditLog).where(eq(schema.auditLog.entity, `setting:${POINTS_SETTING_KEY}`)),
    ).toHaveLength(1);
    await savePointsSetting(db, "all", "test");
    expect(await fetchPointsSetting(db)).toBe("all");
  });

  it("rejects any other value in the database", async () => {
    await expect(
      db.insert(schema.siteSettings).values({ key: POINTS_SETTING_KEY, value: "1000_only" })
        .onConflictDoUpdate({ target: schema.siteSettings.key, set: { value: "1000_only" } }),
    ).rejects.toThrow();
  });
});
