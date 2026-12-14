import { describe, expect, it } from "vitest";
import type { ArmyList } from "../armies/types";
import type { GameView, SeatView } from "../games";
import type { PlannedGameView } from "../planned/view";
import { apiFactions, apiGame, apiList, apiPlayers, apiUpcoming, gamesByList } from "./serialise";

const SECRET = "SECRET-NOTE";
const ORIGIN = "https://league.example";

function seat(over: Partial<SeatView>): SeatView {
  return {
    playerId: 1,
    player: "Matt",
    faction: "Stormcast Eternals",
    score: 70,
    isWinner: false,
    isFirst: false,
    listId: null,
    listName: null,
    listPoints: null,
    battleFormation: null,
    listMatchConfidence: "Low",
    listMatchNotes: SECRET,
    rulesSource: "battletome",
    rulesSourceBasis: "manual",
    release: { date: "2025-01-01", notes: SECRET },
    ...over,
  };
}

function game(over: Partial<GameView> = {}): GameView {
  return {
    id: 7,
    gameNumber: 3,
    playedOn: "2026-03-01",
    recordedOn: "2026-03-02",
    mode: "standard",
    pointsLevel: 2000,
    handbookYear: "2025-26",
    battleplan: "Roiling Roots",
    battleplanMatchConfidence: "Medium",
    battleplanMatchNotes: SECRET,
    firstPlayer: "Thom",
    firstPlayerSource: "Inferred from SECRET-NOTE",
    notes: SECRET,
    roundScoresSource: SECRET,
    roundScoresNotes: SECRET,
    hasRounds: true,
    hasRoundSplit: true,
    seats: [
      seat({ player: "Matt", playerId: 1, score: 70, listId: 11, listName: "Hammers" }),
      seat({ player: "Thom", playerId: 2, faction: "Soulblight Gravelords", score: 80, isWinner: true, isFirst: true, listId: 12, listName: "Vamps", listMatchConfidence: "High", listMatchNotes: SECRET }),
    ],
    ...over,
  };
}

const ADMIN_KEYS = [
  "battleplanMatchConfidence",
  "battleplanMatchNotes",
  "firstPlayerSource",
  "notes",
  "roundScoresSource",
  "roundScoresNotes",
  "listMatchConfidence",
  "listMatchNotes",
  "rulesSourceBasis",
  "release",
  "recordedOn",
  "playerId",
];

function keysDeep(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => keysDeep(v, into));
  else if (value && typeof value === "object")
    for (const [key, v] of Object.entries(value)) {
      into.add(key);
      keysDeep(v, into);
    }
  return into;
}

describe("apiGame", () => {
  const result = apiGame(game(), "aos", [{ player: "Matt", round: 1, objectives: 3, tactics: 5, total: 8 }], [{ player: "Matt", tactic: "Blazing Onslaught", round: 1 }], ORIGIN);

  it("never carries an admin-only field or note", () => {
    const json = JSON.stringify(result);
    expect(json).not.toContain(SECRET);
    for (const key of ADMIN_KEYS) expect(keysDeep(result).has(key), key).toBe(false);
  });

  it("has exactly the agreed fields", () => {
    expect(Object.keys(result).sort()).toEqual(
      ["battleplan", "dataNotes", "firstPlayer", "game", "gameNumber", "handbook", "id", "playedOn", "pointsLevel", "roundScoring", "rounds", "seats", "tacticsScored", "title", "url", "winner"].sort(),
    );
    expect(Object.keys(result.seats[0]).sort()).toEqual(
      ["battleFormation", "faction", "isWinner", "listId", "listName", "listPoints", "player", "rulesSource", "score", "wentFirst"].sort(),
    );
  });

  it("describes the game in public terms", () => {
    expect(result).toMatchObject({ title: "Game 3", winner: "Thom", roundScoring: "split", url: `${ORIGIN}/aos/games/7` });
    expect(result.seats[1].wentFirst).toBe(true);
    // Only the short public note for the Low match, as on the game page.
    expect(result.dataNotes).toEqual([{ subject: "Matt's list", note: "Hammers may not be the list Matt played." }]);
  });

  it("labels ties and missing round scores", () => {
    const tie = apiGame(game({ hasRounds: false, hasRoundSplit: false, seats: game().seats.map((s) => ({ ...s, isWinner: false })) }), "aos", [], [], ORIGIN);
    expect(tie.winner).toBe("Tie");
    expect(tie.roundScoring).toBe("none");
  });
});

describe("apiList", () => {
  const list: ArmyList = {
    id: 11,
    name: "Hammers",
    points: 1990,
    faction: "Stormcast Eternals",
    player: "Matt",
    pointsLevels: [2000],
    postedAt: "2026-02-01",
    battleFormation: "Thunderhead Host",
    battleFormationPoints: null,
    armyOfRenown: null,
    spellLore: "Lore of the Storm",
    prayerLore: null,
    manifestationLore: null,
    manifestationLorePoints: null,
    factionTerrain: null,
    factionTerrainPoints: null,
    drops: 3,
    wounds: 40,
    tactics: ["Blazing Onslaught", "Smokescreen"],
    units: [
      { listUnitId: 1, name: "Lord-Celestant", unitId: 4, unitName: "Lord-Celestant", baseName: null, isHero: true, firstSeen: true, points: 140, regimentIndex: 0, regimentName: "General's Regiment", isGeneral: true, isReinforced: false, kind: "unit", enhancements: [{ name: "Blade", points: 20, includedInUnitPoints: false }] },
      { listUnitId: 2, name: "Liberators", unitId: 5, unitName: "Liberators", baseName: null, isHero: false, firstSeen: false, points: 110, regimentIndex: 0, regimentName: "General's Regiment", isGeneral: false, isReinforced: true, kind: "unit", enhancements: [] },
      { listUnitId: 3, name: "Prosecutors", unitId: 6, unitName: "Prosecutors", baseName: null, isHero: false, firstSeen: false, points: 120, regimentIndex: 1, regimentName: "Regiment 1", isGeneral: false, isReinforced: false, kind: "unit", enhancements: [] },
    ],
  };

  it("groups units into regiments and keeps only public fields", () => {
    const result = apiList(list, [9, 7]);
    expect(result.regiments.map((r) => [r.name, r.units.map((u) => u.name)])).toEqual([
      ["General's Regiment", ["Lord-Celestant", "Liberators"]],
      ["Regiment 1", ["Prosecutors"]],
    ]);
    expect(result.games).toEqual([7, 9]);
    expect(result.regiments[0].units[0]).toEqual({ name: "Lord-Celestant", points: 140, isGeneral: true, isReinforced: false, kind: "unit", enhancements: [{ name: "Blade", points: 20 }], firstAppearance: true });
    expect(keysDeep(result).has("postedAt")).toBe(false);
  });

  it("finds the games each list was played in", () => {
    expect(gamesByList([game(), game({ id: 8 })]).get(11)).toEqual([7, 8]);
  });
});

describe("players and factions", () => {
  const games = [
    game(),
    game({ id: 8, seats: [seat({ player: "Kurt", faction: "Skaven", score: 60, isWinner: true }), seat({ player: "Matt", faction: "Skaven", score: 50 })] }),
    game({ id: 9, mode: "spearhead", gameNumber: null }),
  ];

  it("lists players in name order with counts only, and never another game's games", () => {
    const players = apiPlayers("aos", games, ORIGIN);
    expect(players.map((p) => p.name)).toEqual(["Kurt", "Matt", "Thom"]);
    expect(players[1]).toMatchObject({ games: 2, wins: 0, draws: 0, losses: 2, factions: [{ faction: "Skaven", games: 1 }, { faction: "Stormcast Eternals", games: 1 }] });
    for (const player of players) expect(keysDeep(player).has("winRate")).toBe(false);
  });

  it("lists factions in name order with who played them", () => {
    const factions = apiFactions("aos", games, ORIGIN);
    expect(factions.map((f) => f.name)).toEqual(["Skaven", "Soulblight Gravelords", "Stormcast Eternals"]);
    expect(factions[0]).toMatchObject({ games: 2, wins: 1, losses: 1, players: [{ player: "Kurt", games: 1 }, { player: "Matt", games: 1 }] });
  });
});

describe("apiUpcoming", () => {
  const view = (revealed: boolean): PlannedGameView => ({
    id: 4,
    scheduledOn: "2026-12-20",
    pointsLevel: 2000,
    handbookYear: "2026-27",
    battleplanId: null,
    battleplan: null,
    status: "open",
    gameId: null,
    revealed,
    lockedCount: revealed ? 2 : 1,
    seats: [
      { id: 1, seat: 1, playerId: 1, player: "Matt", locked: true, mine: false, revealed: revealed ? { faction: "Skaven", listText: "My list", cardIds: [3] } : null },
      { id: 2, seat: 2, playerId: 2, player: "Thom", locked: revealed, mine: false, revealed: revealed ? { faction: "Skaven", listText: "His list", cardIds: [] } : null },
    ],
    progress: revealed ? { scoring: "split", firstPlayerId: 2, seats: [{ rounds: [{ objectives: 3, tactics: 0, total: null }], tacticsScored: [], trackers: { command_points: 4 } }, { rounds: [], tacticsScored: [], trackers: {} }] } : null,
  });

  it("shares no list, faction or card before the reveal", () => {
    const result = apiUpcoming(view(false), { 3: "Smokescreen" }, ORIGIN)!;
    expect(result.seats.map((s) => [s.player, s.locked, s.faction, s.listText, s.battleTactics])).toEqual([
      ["Matt", true, null, null, []],
      ["Thom", false, null, null, []],
    ]);
    expect(result.progress).toBeNull();
  });

  it("shares the lists and progress once revealed", () => {
    const result = apiUpcoming(view(true), { 3: "Smokescreen" }, ORIGIN)!;
    expect(result.seats[0]).toMatchObject({ faction: "Skaven", listText: "My list", battleTactics: ["Smokescreen"] });
    expect(result.progress).toMatchObject({ firstPlayer: "Thom", seats: [{ player: "Matt", rounds: [{ round: 1, objectives: 3 }], counters: { command_points: 4 } }, { player: "Thom" }] });
    expect(keysDeep(result).has("mine")).toBe(false);
  });

  it("leaves out a played or cancelled game", () => {
    expect(apiUpcoming({ ...view(true), status: "completed" }, {}, ORIGIN)).toBeNull();
  });
});
