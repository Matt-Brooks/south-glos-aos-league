import { beforeAll, describe, expect, it } from "vitest";
import type { AppDb } from "../db";
import * as schema from "../db/schema";
import { seededDb } from "../test/db";
import { fetchBothGames } from "../test/games";
import { emptyGameInput } from "./admin/game-input";
import { auditEntityGame } from "./admin/game-column";
import { exportTableCsv } from "./admin/export";
import { saveGame } from "./admin/game-store";
import { unitWinRates } from "./armies/analysis";
import { fetchArmyLists } from "./armies/data";
import type { ArmyList } from "./armies/types";
import { buildAttention } from "./attention";
import { computeAwards } from "./fun/awards";
import { suggestPairings } from "./fun/matchups";
import { yearPlanStatus } from "./fun/plan-roller";
import { seasonRecap } from "./fun/season";
import { applyGameFilters, filterOptions, parseGameFilters } from "./game-filters";
import { forGame, gamePath, modeOf, parseGame, switchTarget, type LeagueGame } from "./game-scope";
import {
  fetchAllRounds,
  fetchAllTacticsScored,
  fetchGameById,
  fetchGames,
  type GameView,
  type RoundRow,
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
import { gameRedirects } from "./legacy-redirects";
import { fetchListCardNames } from "./reference/queries";
import { eloHistory } from "./stats/elo";
import { leagueRecords, leagueStreaks, leagueTable, playerStreaks } from "./stats/league";
import { factionMatrix, playerMatrix } from "./stats/matrix";
import { factionProfile, firstTurnRecord, playerProfile } from "./stats/profiles";
import { breakdown, tally } from "./stats/record";
import { battleplanUsage, tacticCardUsage } from "./stats/reference-usage";
import { playerRoundStats } from "./stats/rounds";
import {
  allPerspectives,
  handbookYears,
  parseStatsFilters,
  perspectives,
  playerGames,
  playersIn,
  scopeGames,
} from "./stats/scope";

interface Sources {
  rounds: Map<number, RoundRow[]>;
  scored: Map<number, ScoredTactic[]>;
  lists: ArmyList[];
  cards: Map<number, string[]>;
}

/** Every number the site shows for one game. */
function everyStat(game: LeagueGame, input: GameView[], { rounds, scored, lists, cards }: Sources) {
  const ordered = scopeGames(input, { game, handbook: null, points: "all", pointsInUrl: false });
  const roundGames = buildRoundGames(game, "all", input, rounds);
  const players = playersIn(game, input);
  const factions = [
    ...new Set(forGame(game, input).flatMap((g) => g.seats.flatMap((s) => s.faction ?? []))),
  ];
  const entries = allPerspectives(game, "all", input);
  return {
    ids: ordered.map((g) => g.id),
    players,
    handbooks: handbookYears(game, input),
    table: leagueTable(game, "all", input),
    records: leagueRecords(game, "all", input),
    streaks: leagueStreaks(game, "all", ordered),
    elo: eloHistory(game, "all", ordered),
    playerMatrix: playerMatrix(game, "all", input),
    factionMatrix: factionMatrix(game, "all", input),
    planUsage: battleplanUsage(game, "all", input),
    cardUsage: tacticCardUsage(game, "all", input, cards),
    profiles: players.map((player) => playerProfile(game, "all", player, ordered, rounds)),
    playerStreaks: players.map((player) => playerStreaks(game, "all", ordered, player)),
    factionProfiles: factions.map((faction) => factionProfile(game, "all", faction, input)),
    tally: tally(game, "all", entries),
    breakdown: breakdown(game, "all", entries, (entry) => entry.seat.player),
    firstTurn: firstTurnRecord(game, "all", entries),
    roundStats: playerRoundStats(game, "all", entries, rounds),
    awards: computeAwards({ scope: game, points: "all", games: ordered, roundsByGame: rounds }),
    pairings: suggestPairings(game, "all", input, players),
    firstInsight: firstTurnInsight(game, "all", input),
    planInsight: battleplanInsight(game, "all", input),
    objectives: objectivesInsight(game, "all", roundGames),
    points: pointsLevelInsight(game, "all", input),
    tactics: tacticsInsight(game, "all", input, lists, roundGames, scored),
    underdog: underdogInsight(game, "all", roundGames),
    leaders: roundTwoLeaders(game, "all", roundGames),
    swings: roundSwings(game, "all", roundGames),
    rules: compareRulesSources(game, "all", input),
    attention: buildAttention(game, input),
    unitWins: unitWinRates(game, "all", lists, input),
    season: seasonRecap(game, "all", input, rounds, lists, "2025-26"),
    plans: yearPlanStatus(game, "all", "2025-26", ["Roiling Roots"], input),
    browser: applyGameFilters(game, input, parseGameFilters({})).map((g) => g.id),
    filterOptions: filterOptions(game, input),
  };
}

const db = seededDb() as unknown as AppDb;

async function sourcesFor(game: LeagueGame): Promise<Sources> {
  const [rounds, scored, lists, cards] = await Promise.all([
    fetchAllRounds(db, game),
    fetchAllTacticsScored(db, game),
    fetchArmyLists(db, game),
    fetchListCardNames(db, game),
  ]);
  return { rounds, scored, lists, cards };
}

const liveStats = async (game: LeagueGame) =>
  everyStat(game, await fetchGames(db, game), await sourcesFor(game));

let matt: number;
let kurt: number;
let skaven: number;
let plan: number;
let counter = 0;

beforeAll(async () => {
  const players = await db.select().from(schema.players);
  matt = players.find((p) => p.name === "Matt")!.id;
  kurt = players.find((p) => p.name === "Kurt")!.id;
  const factions = await db.select().from(schema.factions);
  skaven = factions.find((f) => f.name === "Skaven")!.id;
  const plans = await db.select().from(schema.battleplans);
  plan = plans.find((p) => p.name === "Roiling Roots" && p.handbookYear === "2025-26")!.id;
});

function newGame(game: LeagueGame) {
  const input = emptyGameInput(`isolation-${++counter}`, "2026-11-21", "2025-26");
  input.seats[0] = { ...input.seats[0], playerId: matt, factionId: skaven, manualScore: 30 };
  input.seats[1] = { ...input.seats[1], playerId: kurt, factionId: skaven, manualScore: 10 };
  input.firstPlayerId = matt;
  input.scoring = "manual";
  if (game === "spearhead") return { ...input, mode: modeOf(game), handbookYear: null, battleplanId: null };
  return { ...input, mode: modeOf(game), battleplanId: plan };
}

describe("the two games never affect each other", () => {
  it("has the known totals in each game", async () => {
    expect(await fetchGames(db, "aos")).toHaveLength(20);
    expect(await fetchGames(db, "spearhead")).toHaveLength(79);
    const table = leagueTable("aos", "all", await fetchGames(db, "aos"));
    expect(table.find((row) => row.player === "Matt")?.tally).toMatchObject({ wins: 8, losses: 2, ties: 0 });
  });

  it.each(["aos", "spearhead"] as const)("gives %s the same numbers when given both games", async (game) => {
    const sources = await sourcesFor(game);
    const alone = everyStat(game, await fetchGames(db, game), sources);
    expect(everyStat(game, await fetchBothGames(db), sources)).toEqual(alone);
  });

  it.each([
    ["spearhead", "aos"],
    ["aos", "spearhead"],
  ] as const)("saving a %s game changes no %s number", async (saved, other) => {
    const before = await liveStats(other);
    const savedBefore = await liveStats(saved);
    await saveGame(db, { input: newGame(saved), status: "confirmed", who: "test" });
    expect(await liveStats(other)).toEqual(before);
    expect((await liveStats(saved)).ids).toHaveLength(savedBefore.ids.length + 1);
  });

  it("rates each game separately", async () => {
    const both = await fetchBothGames(db);
    const aos = eloHistory("aos", "all", scopeGames(both, { game: "aos", handbook: null, points: "all", pointsInUrl: false }));
    const spearhead = eloHistory("spearhead", "all", scopeGames(both, { game: "spearhead", handbook: null, points: "all", pointsInUrl: false }));
    expect(aos.final.map((row) => row.player)).not.toContain("Ben");
    expect(spearhead.final.map((row) => row.player)).toContain("Ben");
    expect(aos.final.find((r) => r.player === "Matt")!.n).not.toBe(
      spearhead.final.find((r) => r.player === "Matt")!.n,
    );
  });

  it("treats a game from the other game as having no sides", async () => {
    const [spearheadGame] = await fetchGames(db, "spearhead");
    expect(perspectives("aos", spearheadGame)).toEqual([]);
    expect(playerGames("aos", "all", [spearheadGame], spearheadGame.seats[0].player)).toEqual([]);
  });

  it("makes a missing game a type error", () => {
    const games: GameView[] = [];
    const entries = allPerspectives("aos", "all", games);
    const rounds = new Map<number, RoundRow[]>();
    // These never run. `tsc` fails if any of them stops being an error.
    const typeChecks = () => [
      // @ts-expect-error the game is required
      leagueTable(games),
      // @ts-expect-error the game is required
      leagueRecords(games),
      // @ts-expect-error the game is required
      leagueStreaks(games),
      // @ts-expect-error the game is required
      playerStreaks(games, "all", "Matt"),
      // @ts-expect-error the game is required
      eloHistory(games),
      // @ts-expect-error the game is required
      playerMatrix(games),
      // @ts-expect-error the game is required
      factionMatrix(games),
      // @ts-expect-error the game is required
      playerProfile("Matt", "all", games, rounds),
      // @ts-expect-error the game is required
      factionProfile("Skaven", "all", games),
      // @ts-expect-error the game is required
      firstTurnRecord(entries),
      // @ts-expect-error the game is required
      tally(entries),
      // @ts-expect-error the game is required
      breakdown(entries, "all", () => null),
      // @ts-expect-error the game is required
      playerRoundStats(entries, "all", rounds),
      // @ts-expect-error the game is required
      battleplanUsage(games),
      // @ts-expect-error the game is required
      tacticCardUsage(games, "all", new Map()),
      // @ts-expect-error the game is required
      playersIn(games),
      // @ts-expect-error the game is required
      handbookYears(games),
      // @ts-expect-error the game is required
      playerGames(games, "all", "Matt"),
      // @ts-expect-error the game is required
      perspectives(games[0]),
      // @ts-expect-error the game is required
      allPerspectives(games),
      // @ts-expect-error the game is required
      parseStatsFilters({}),
      // @ts-expect-error the game is required
      scopeGames(games, { handbook: null }),
      // @ts-expect-error the game is required
      fetchGames(db),
      // @ts-expect-error the game is required
      fetchAllRounds(db),
    ];
    expect(typeof typeChecks).toBe("function");
  });
});

describe("URLs", () => {
  it("only accepts the two games", () => {
    expect(parseGame("aos")).toBe("aos");
    expect(parseGame("spearhead")).toBe("spearhead");
    expect(parseGame("standard")).toBeNull();
    expect(gamePath("spearhead", "/stats")).toBe("/spearhead/stats");
    expect(gamePath("aos")).toBe("/aos");
  });

  it.each([
    ["/aos", "spearhead", "/spearhead"],
    ["/aos/stats", "spearhead", "/spearhead/stats"],
    ["/spearhead/head-to-head", "aos", "/aos/head-to-head"],
    ["/aos/games/12", "spearhead", "/spearhead/games"],
    ["/aos/share/12", "spearhead", "/spearhead/games"],
    ["/aos/insights", "spearhead", "/spearhead/insights"],
    ["/aos/players/Matt", "spearhead", "/spearhead/players"],
    ["/aos/factions/Skaven", "spearhead", "/spearhead/factions"],
    ["/aos/units", "spearhead", "/spearhead"],
    ["/aos/armies", "spearhead", "/spearhead"],
    ["/aos/lists/4", "spearhead", "/spearhead"],
    ["/aos/season", "spearhead", "/spearhead"],
    ["/aos/plan-roller", "spearhead", "/spearhead"],
    ["/admin/games", "spearhead", "/spearhead"],
  ] as const)("switches %s to %s", (from, target, expected) => {
    expect(switchTarget(from, target)).toBe(expected);
  });

  it("redirects the root by cookie, temporarily", () => {
    const [cookie, fallback] = gameRedirects();
    expect(cookie).toMatchObject({ source: "/", destination: "/spearhead", permanent: false });
    expect(cookie.has).toEqual([{ type: "cookie", key: "league_game", value: "spearhead" }]);
    expect(fallback).toMatchObject({ source: "/", destination: "/aos", permanent: false });
  });

  it("sends old Spearhead links to Spearhead and the rest to Age of Sigmar", () => {
    const [, , spearhead, aos] = gameRedirects();
    expect(spearhead.has).toEqual([{ type: "query", key: "mode", value: "spearhead" }]);
    expect(spearhead.destination).toBe("/spearhead/:section/:rest*");
    expect(aos.destination).toBe("/aos/:section/:rest*");
    expect(aos.source).toContain("head-to-head");
  });
});

describe("admin keeps both games", () => {
  it("labels audit entries with their game", () => {
    const lookup = {
      byGame: new Map<number, LeagueGame>([[1, "aos"], [2, "spearhead"]]),
      byList: new Map<number, LeagueGame>([[9, "aos"]]),
    };
    expect(auditEntityGame("game:2", lookup)).toBe("spearhead");
    expect(auditEntityGame("game_player:1:4", lookup)).toBe("aos");
    expect(auditEntityGame("list:9", lookup)).toBe("aos");
    expect(auditEntityGame("list:100", lookup)).toBeNull();
    expect(auditEntityGame("unit_data:abc123", lookup)).toBeNull();
  });

  it("exports both games with a game column", async () => {
    const lines = (await exportTableCsv(db, "games")).trim().split("\r\n");
    expect(lines[0].split(",")[0]).toBe("game");
    const games = lines.slice(1).map((line) => line.split(",")[0]);
    expect(games).toContain("aos");
    expect(games).toContain("spearhead");
    const seats = (await exportTableCsv(db, "game_players")).split("\r\n")[0];
    expect(seats.split(",")[0]).toBe("game");
  });

  it("still finds any public game by id", async () => {
    const [spearheadGame] = await fetchGames(db, "spearhead");
    expect((await fetchGameById(db, spearheadGame.id))?.mode).toBe("spearhead");
  });
});
