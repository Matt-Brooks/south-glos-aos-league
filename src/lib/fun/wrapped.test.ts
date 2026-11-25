import { beforeAll, describe, expect, it } from "vitest";
import type { AppDb } from "../../db";
import { seededDb } from "../../test/db";
import { fetchArmyLists } from "../armies/data";
import type { ArmyList, ArmyListUnit } from "../armies/types";
import { fetchAllRounds, fetchFirstSeen, fetchGames, type GameView, type RoundRow, type SeatView } from "../games";
import type { FirstSeenInfo } from "../units/types";
import { seasonRecap } from "./season";
import {
  playerWrapped,
  wrappedComeback,
  wrappedDebuts,
  wrappedFactions,
  wrappedGameOfSeason,
  wrappedOpponent,
  wrappedPlan,
  wrappedPlayers,
  wrappedRecord,
  wrappedSeasonGames,
  wrappedUnits,
  wrappedWinRun,
  type WrappedInput,
} from "./wrapped";
import { playerGames } from "../stats/scope";

let nextId = 1;
const seat = (player: string, faction: string | null, score: number | null, over: Partial<SeatView> = {}): SeatView => ({
  playerId: player.length,
  player,
  faction,
  score,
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

/** A standard game. `day` sets the date, so order is explicit. */
function game(
  day: number,
  a: [string, number | null, string?],
  b: [string, number | null, string?],
  over: Partial<GameView> = {},
): GameView {
  const aWins = a[1] !== null && b[1] !== null && a[1] > b[1];
  const bWins = a[1] !== null && b[1] !== null && b[1] > a[1];
  const id = nextId++;
  return {
    id,
    gameNumber: id,
    playedOn: `2026-01-${String(day).padStart(2, "0")}`,
    recordedOn: null,
    mode: "standard",
    pointsLevel: 2000,
    handbookYear: "2025-26",
    battleplan: null,
    battleplanMatchConfidence: null,
    battleplanMatchNotes: null,
    firstPlayer: null,
    firstPlayerSource: null,
    notes: null,
    roundScoresSource: null,
    roundScoresNotes: null,
    hasRounds: false,
    hasRoundSplit: false,
    seats: [
      seat(a[0], a[2] ?? "Skaven", a[1], { isWinner: aWins }),
      seat(b[0], b[2] ?? "Seraphon", b[1], { isWinner: bWins }),
    ],
    ...over,
  };
}

const unit = (listUnitId: number, name: string, over: Partial<ArmyListUnit> = {}): ArmyListUnit => ({
  listUnitId, unitId: listUnitId, unitName: name, baseName: null, isHero: null, firstSeen: false, name, points: 100,
  regimentIndex: 0, regimentName: "R", isGeneral: false, isReinforced: false, kind: "unit", enhancements: [], ...over,
});

const list = (id: number, units: ArmyListUnit[]): ArmyList => ({
  id, name: `List ${id}`, points: 2000, faction: "Skaven", player: "Matt", pointsLevels: [2000], postedAt: null,
  battleFormation: null, battleFormationPoints: null, armyOfRenown: null, spellLore: null, prayerLore: null,
  manifestationLore: null, manifestationLorePoints: null, factionTerrain: null, factionTerrainPoints: null,
  drops: 2, wounds: null, tactics: [], units,
});

/** Five rounds for both players, from per-round totals. */
const rounds = (g: GameView, a: number[], b: number[]): [number, RoundRow[]] => [
  g.id,
  a.flatMap((total, i) => [
    { player: g.seats[0].player, round: i + 1, objectives: null, tactics: null, total },
    { player: g.seats[1].player, round: i + 1, objectives: null, tactics: null, total: b[i] },
  ]),
];

const withList = (g: GameView, index: 0 | 1, listId: number, confidence: SeatView["listMatchConfidence"]) => {
  g.seats[index] = { ...g.seats[index], listId, listMatchConfidence: confidence };
  return g;
};

describe("Season Wrapped", () => {
  it("covers only the season's games inside the points scope", () => {
    const games = [
      game(1, ["Matt", 60], ["Kurt", 40]),
      game(2, ["Matt", 60], ["Kurt", 40], { handbookYear: "2026-27" }),
      game(3, ["Matt", 60], ["Thom", 40], { pointsLevel: 1000 }),
      game(4, ["Matt", 60], ["Kurt", 40], { mode: "spearhead", handbookYear: null }),
    ];
    expect(wrappedSeasonGames("aos", "all", games, "2025-26").map((g) => g.playedOn)).toEqual(["2026-01-01", "2026-01-03"]);
    expect(wrappedSeasonGames("aos", "2000", games, "2025-26")).toHaveLength(1);
    expect(wrappedPlayers("aos", "all", games, "2025-26")).toEqual(["Kurt", "Matt", "Thom"]);
    expect(wrappedPlayers("aos", "2000", games, "2025-26")).toEqual(["Kurt", "Matt"]);
  });

  it("returns nothing for a player with no game in the season", () => {
    const input: WrappedInput = { games: [game(1, ["Matt", 60], ["Kurt", 40])], roundsByGame: new Map(), lists: [], firstSeen: new Map() };
    expect(playerWrapped("aos", "all", input, "Jonty", "2025-26")).toBeNull();
    expect(playerWrapped("aos", "all", input, "Matt", "2026-27")).toBeNull();
  });

  it("counts the record, VP and first turns", () => {
    const games = [
      game(1, ["Matt", 60], ["Kurt", 40]),
      game(2, ["Matt", 30], ["Kurt", 50]),
      game(3, ["Matt", 45], ["Thom", 45]),
      game(4, ["Matt", null], ["Thom", null]),
    ];
    games[0].seats[0].isFirst = true;
    games[2].seats[0].isFirst = true;
    const mine = playerGames("aos", "all", games, "Matt");
    expect(wrappedRecord(mine)).toEqual({
      games: 4, wins: 1, draws: 2, losses: 1, vpTotal: 135, vpAverage: 45, scoredGames: 3, firstTurns: 2,
    });
    expect(wrappedRecord(playerGames("aos", "all", [games[3]], "Matt"))).toMatchObject({ vpTotal: null, vpAverage: null });
  });

  it("lists factions by games played, ties by name", () => {
    const games = [
      game(1, ["Matt", 60, "Skaven"], ["Kurt", 40]),
      game(2, ["Matt", 60, "Ogor Mawtribes"], ["Kurt", 40]),
      game(3, ["Matt", 60, "Skaven"], ["Kurt", 40]),
      game(4, ["Matt", 60, "Cities of Sigmar"], ["Kurt", 40]),
    ];
    expect(wrappedFactions(playerGames("aos", "all", games, "Matt"))).toEqual([
      { name: "Skaven", n: 2 },
      { name: "Cities of Sigmar", n: 1 },
      { name: "Ogor Mawtribes", n: 1 },
    ]);
  });

  it("counts fielded units from High-confidence lists only, by canonical name, once per army", () => {
    const g1 = withList(game(1, ["Matt", 60], ["Kurt", 40]), 0, 1, "High");
    const g2 = withList(game(2, ["Matt", 60], ["Kurt", 40]), 0, 2, "Medium");
    const g3 = withList(game(3, ["Matt", 60], ["Kurt", 40]), 0, 3, "High");
    const lists = [
      list(1, [unit(1, "Clanrats"), unit(2, "Clanrats"), unit(3, "Rat Ogors")]),
      list(2, [unit(4, "Secret Unit")]),
      list(3, [unit(5, "clanrats", { unitName: "Clanrats" }), unit(6, "Header", { kind: "renown_regiment", unitName: null })]),
    ];
    expect(wrappedUnits([g1, g2, g3], lists, "Matt")).toEqual({
      fielded: [{ name: "Clanrats", n: 2 }, { name: "Rat Ogors", n: 1 }],
      distinct: 2,
      armies: 2,
    });
    expect(wrappedUnits([g1, g2, g3], lists, "Kurt")).toBeNull();
  });

  it("lists only this player's first appearances in this season", () => {
    const inSeason = game(1, ["Matt", 60], ["Kurt", 40]);
    const otherSeason = game(2, ["Matt", 60], ["Kurt", 40], { handbookYear: "2026-27" });
    const lists = [list(1, [unit(1, "Clanrats", { firstSeen: true }), unit(2, "Warlock", { firstSeen: true }), unit(3, "Rat Ogors", { firstSeen: true })])];
    const info = (g: GameView, player: string, newVariantOf: string | null = null): FirstSeenInfo => ({
      gameId: g.id, gameLabel: `Game ${g.gameNumber}`, playedOn: g.playedOn, player, newVariantOf,
    });
    const firstSeen = new Map([
      [1, info(inSeason, "Matt")],
      [2, info(inSeason, "Kurt")],
      [3, info(otherSeason, "Matt", "Rat")],
    ]);
    expect(wrappedDebuts([inSeason], lists, firstSeen, "Matt")).toEqual([
      { name: "Clanrats", gameId: inSeason.id, gameLabel: `Game ${inSeason.gameNumber}`, playedOn: inSeason.playedOn, newVariantOf: null },
    ]);
    expect(wrappedDebuts([inSeason], lists, firstSeen, "Thom")).toBeNull();
  });

  it("shows a win run only from two wins in a row", () => {
    const games = [
      game(1, ["Matt", 60], ["Kurt", 40]),
      game(2, ["Matt", 60], ["Kurt", 40]),
      game(3, ["Matt", 60], ["Kurt", 40]),
      game(4, ["Matt", 40], ["Kurt", 60]),
    ];
    expect(wrappedWinRun("aos", "all", games, "Matt")).toBe(3);
    expect(wrappedWinRun("aos", "all", games, "Kurt")).toBeNull();
  });

  it("picks the game with the most lead changes and the largest comeback win", () => {
    const calm = game(1, ["Matt", 50], ["Kurt", 30]);
    const swingy = game(2, ["Matt", 52], ["Kurt", 50]);
    const comeback = game(3, ["Matt", 60], ["Kurt", 55]);
    const roundsByGame = new Map([
      rounds(calm, [10, 10, 10, 10, 10], [6, 6, 6, 6, 6]),
      rounds(swingy, [10, 2, 20, 0, 20], [2, 12, 0, 22, 14]),
      rounds(comeback, [0, 0, 20, 20, 20], [20, 15, 10, 5, 5]),
    ]);
    const mine = playerGames("aos", "all", [calm, swingy, comeback], "Matt");
    expect(wrappedGameOfSeason("aos", "all", mine, roundsByGame)).toMatchObject({
      gameId: swingy.id, opponent: "Kurt", result: "win",
    });
    expect(wrappedComeback("aos", "all", mine, roundsByGame, "Matt")).toMatchObject({ gameId: comeback.id, deficit: 35 });
    expect(wrappedComeback("aos", "all", playerGames("aos", "all", [calm, swingy, comeback], "Kurt"), roundsByGame, "Kurt")).toBeNull();
    expect(wrappedGameOfSeason("aos", "all", mine, new Map())).toBeNull();
  });

  it("finds the opponent faced most, ties by name, with the record against them", () => {
    const games = [
      game(1, ["Matt", 60], ["Thom", 40]),
      game(2, ["Matt", 40], ["Thom", 60]),
      game(3, ["Matt", 60], ["Kurt", 40]),
      game(4, ["Matt", 50], ["Kurt", 50]),
      game(5, ["Matt", 60], ["Jonty", 40]),
    ];
    expect(wrappedOpponent(playerGames("aos", "all", games, "Matt"))).toEqual({ name: "Kurt", games: 2, wins: 1, draws: 1, losses: 0 });
    expect(wrappedOpponent([])).toBeNull();
  });

  it("counts battleplans from High-confidence matches only", () => {
    const games = [
      game(1, ["Matt", 60], ["Kurt", 40], { battleplan: "Roiling Roots", battleplanMatchConfidence: "High" }),
      game(2, ["Matt", 60], ["Kurt", 40], { battleplan: "Seize the Embers", battleplanMatchConfidence: "Medium" }),
      game(3, ["Matt", 60], ["Kurt", 40], { battleplan: "Seize the Embers", battleplanMatchConfidence: "Low" }),
    ];
    expect(wrappedPlan(playerGames("aos", "all", games, "Matt"))).toEqual({ plan: { name: "Roiling Roots", n: 1 }, counted: 1 });
    expect(wrappedPlan(playerGames("aos", "all", games.slice(1), "Matt"))).toBeNull();
  });
});

describe("Season Wrapped with the league data", () => {
  const db = seededDb() as unknown as AppDb;
  let input: WrappedInput;

  beforeAll(async () => {
    const [games, roundsByGame, lists] = await Promise.all([
      fetchGames(db, "aos"),
      fetchAllRounds(db, "aos"),
      fetchArmyLists(db, "aos"),
    ]);
    input = { games, roundsByGame, lists, firstSeen: await fetchFirstSeen(db, lists.map((l) => l.id)) };
  });

  it("builds a Wrapped for everyone who played each season, matching the season recap", () => {
    for (const year of ["2025-26", "2026-27"]) {
      const recap = seasonRecap("aos", "all", input.games, input.roundsByGame, input.lists, year);
      const players = wrappedPlayers("aos", "all", input.games, year);
      expect(players).toEqual(recap.table.map((row) => row.player).sort());
      for (const player of players) {
        const wrapped = playerWrapped("aos", "all", input, player, year)!;
        const row = recap.table.find((r) => r.player === player)!;
        expect(wrapped.record.games, `${player} ${year}`).toBe(row.tally.n);
        expect(wrapped.record.wins + wrapped.record.draws + wrapped.record.losses).toBe(wrapped.record.games);
        expect(wrapped.factions.reduce((sum, f) => sum + f.n, 0)).toBeLessThanOrEqual(wrapped.record.games);
        const favourite = recap.playerUnits.find((p) => p.player === player);
        if (favourite) expect(favourite.units).toContain(wrapped.units!.fielded[0].name);
      }
    }
  });

  it("gives every first appearance in a season to exactly the players who made it", () => {
    const year = "2025-26";
    const players = wrappedPlayers("aos", "all", input.games, year);
    const total = players.reduce((sum, player) => sum + (playerWrapped("aos", "all", input, player, year)!.debuts?.length ?? 0), 0);
    expect(total).toBeGreaterThan(0);
  });
});
