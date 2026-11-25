import { and, asc, count, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import type { AppDb } from "../db";
import * as schema from "../db/schema";
import type { Confidence } from "../import/types";
import { groupBy } from "./group";
import { modeOf, type GameMode, type LeagueGame } from "./game-scope";
import { fetchListCards, type TacticCardView } from "./reference/queries";
import type { RulesSource, RulesSourceBasis } from "./rules-source";
import type { FirstSeenInfo } from "./units/types";

const {
  battleplans,
  factionReleases,
  factions,
  gamePlayers,
  games,
  listTactics,
  listUnits,
  lists,
  players,
  rounds,
  screenshots,
  tacticsScored,
  unitEnhancements,
  units,
} = schema;

export interface SeatView {
  playerId: number;
  player: string;
  /** Always the canonical faction name, never the recorded spelling. */
  faction: string | null;
  score: number | null;
  isWinner: boolean;
  isFirst: boolean;
  listId: number | null;
  listName: string | null;
  listPoints: number | null;
  battleFormation: string | null;
  listMatchConfidence: Confidence | null;
  listMatchNotes: string | null;
  rulesSource: RulesSource | null;
  rulesSourceBasis: RulesSourceBasis | null;
  release: { date: string; notes: string | null } | null;
}

export interface GameView {
  id: number;
  gameNumber: number | null;
  playedOn: string;
  recordedOn: string | null;
  mode: GameMode;
  pointsLevel: number | null;
  handbookYear: string | null;
  battleplan: string | null;
  battleplanMatchConfidence: Confidence | null;
  battleplanMatchNotes: string | null;
  firstPlayer: string | null;
  firstPlayerSource: string | null;
  notes: string | null;
  roundScoresSource: string | null;
  roundScoresNotes: string | null;
  hasRounds: boolean;
  /** True when rounds also record the objective and tactic split. */
  hasRoundSplit: boolean;
  seats: SeatView[];
}

export interface ArmyUnit {
  id: number;
  name: string;
  points: number | null;
  isGeneral: boolean;
  isReinforced: boolean;
  kind: "unit" | "renown_regiment" | "renown_unit";
  /** The canonical unit's name. `name` stays exactly as the list wrote it. */
  unitName: string | null;
  /** Null until known. Never guessed. */
  isHero: boolean | null;
  /** Set on the entry where this unit first appeared in a confirmed game. */
  firstSeen: FirstSeenInfo | null;
  /** On a planned game's revealed list: no confirmed game has fielded this unit yet. */
  newToLeague?: boolean;
  enhancements: {
    name: string;
    points: number | null;
    includedInUnitPoints: boolean;
  }[];
}

export interface Army {
  listId: number;
  postedAt: string | null;
  postedBy: string | null;
  sourceApp: string | null;
  battleFormationPoints: number | null;
  armyOfRenown: string | null;
  spellLore: string | null;
  prayerLore: string | null;
  manifestationLore: string | null;
  manifestationLorePoints: number | null;
  factionTerrain: string | null;
  factionTerrainPoints: number | null;
  drops: number | null;
  wounds: number | null;
  tactics: { tactic: string; source: string | null }[];
  regiments: { index: number; name: string; units: ArmyUnit[] }[];
}

export interface RoundRow {
  player: string;
  round: number;
  objectives: number | null;
  tactics: number | null;
  total: number;
}

export interface GameDetail {
  game: GameView;
  armies: Map<number, Army>;
  rounds: RoundRow[];
  tacticsScored: { player: string; tactic: string; round: number }[];
  screenshots: { id: number; kind: "plan" | "score"; path: string }[];
  /** The underdog rule of this game's battleplan, when it has one. */
  underdogRule: string | null;
  /** Each list's chosen cards with their tactics. */
  tacticCards: Map<number, TacticCardView[]>;
}

export type RulesFilter = "all" | RulesSource;

export function parseRulesFilter(value: unknown): RulesFilter {
  return value === "index" || value === "battletome" ? value : "all";
}

/** Keeps games where at least one played list uses that rules source. */
export function filterGamesByRules(
  all: GameView[],
  filter: RulesFilter,
): GameView[] {
  if (filter === "all") return all;
  return all.filter((game) =>
    game.seats.some(
      (seat) => seat.listId !== null && seat.rulesSource === filter,
    ),
  );
}

export function gameTitle(game: Pick<GameView, "gameNumber">): string {
  return game.gameNumber === null ? "Spearhead" : `Game ${game.gameNumber}`;
}

/** The winning player's name, or "Tie" when nobody won. */
export function winnerLabel(game: Pick<GameView, "seats">): string {
  return game.seats.find((seat) => seat.isWinner)?.player ?? "Tie";
}

/** The public site and every statistic see only confirmed, undeleted games. */
export const isPublicGame = and(
  eq(games.status, "confirmed"),
  isNull(games.deletedAt),
);

/** One game's public games, newest first. The game is required so results can't mix. */
export function fetchGames(db: AppDb, game: LeagueGame): Promise<GameView[]> {
  return loadGames(db, eq(games.mode, modeOf(game)));
}

/** A public game by id, whichever game it belongs to. Pages check it matches the URL. */
export async function fetchGameById(db: AppDb, gameId: number): Promise<GameView | null> {
  const [game] = await loadGames(db, eq(games.id, gameId));
  return game ?? null;
}

async function loadGames(db: AppDb, scope: SQL | undefined): Promise<GameView[]> {
  const visible = and(isPublicGame, scope);
  const gameQuery = db
    .select({
      id: games.id,
      gameNumber: games.gameNumber,
      playedOn: games.playedOn,
      recordedOn: games.recordedOn,
      mode: games.mode,
      pointsLevel: games.pointsLevel,
      handbookYear: games.handbookYear,
      battleplan: battleplans.name,
      battleplanMatchConfidence: games.battleplanMatchConfidence,
      battleplanMatchNotes: games.battleplanMatchNotes,
      firstPlayerId: games.firstPlayerId,
      firstPlayerSource: games.firstPlayerSource,
      notes: games.notes,
      roundScoresSource: games.roundScoresSource,
      roundScoresNotes: games.roundScoresNotes,
    })
    .from(games)
    .leftJoin(battleplans, eq(games.battleplanId, battleplans.id));

  const seatQuery = db
    .select({
      gameId: gamePlayers.gameId,
      factionId: gamePlayers.factionId,
      playerId: gamePlayers.playerId,
      player: players.name,
      faction: factions.name,
      score: gamePlayers.score,
      isWinner: gamePlayers.isWinner,
      isFirst: gamePlayers.isFirst,
      listId: gamePlayers.listId,
      listName: lists.name,
      listPoints: lists.points,
      battleFormation: lists.battleFormation,
      listMatchConfidence: gamePlayers.listMatchConfidence,
      listMatchNotes: gamePlayers.listMatchNotes,
      rulesSource: gamePlayers.rulesSource,
      rulesSourceBasis: gamePlayers.rulesSourceBasis,
    })
    .from(gamePlayers)
    .innerJoin(games, eq(gamePlayers.gameId, games.id))
    .innerJoin(players, eq(gamePlayers.playerId, players.id))
    .leftJoin(factions, eq(gamePlayers.factionId, factions.id))
    .leftJoin(lists, eq(gamePlayers.listId, lists.id));

  const roundQuery = db
    .select({
      gameId: rounds.gameId,
      total: count(),
      split: count(rounds.objectives),
    })
    .from(rounds)
    .innerJoin(games, eq(rounds.gameId, games.id));

  const [gameRows, seatRows, roundRows, releaseRows] = await Promise.all([
    gameQuery.where(visible).orderBy(desc(games.playedOn), desc(games.id)),
    seatQuery.where(visible).orderBy(asc(players.name)),
    roundQuery.where(visible).groupBy(rounds.gameId),
    db
      .select()
      .from(factionReleases)
      .orderBy(asc(factionReleases.battletomeRelease)),
  ]);

  const releases = new Map(
    releaseRows.map((r) => [
      r.factionId,
      { date: r.battletomeRelease, notes: r.notes },
    ]),
  );
  const roundCounts = new Map(roundRows.map((r) => [r.gameId, r]));

  const seatsByGame = new Map<number, SeatView[]>();
  for (const { gameId: id, factionId, ...seat } of seatRows) {
    const release =
      factionId === null ? null : (releases.get(factionId) ?? null);
    const view = { ...seat, release };
    const seats = seatsByGame.get(id);
    if (seats) seats.push(view);
    else seatsByGame.set(id, [view]);
  }

  return gameRows.map(({ firstPlayerId, ...game }) => {
    const seats = seatsByGame.get(game.id) ?? [];
    const roundCount = roundCounts.get(game.id);
    return {
      ...game,
      firstPlayer:
        seats.find((seat) => seat.playerId === firstPlayerId)?.player ?? null,
      hasRounds: (roundCount?.total ?? 0) > 0,
      hasRoundSplit:
        !!roundCount && roundCount.total > 0 && roundCount.split === roundCount.total,
      seats,
    };
  });
}

/** Unit and enhancement names per list, loaded only when searching. */
export async function fetchListSearchText(
  db: AppDb,
  game: LeagueGame,
): Promise<Map<number, string>> {
  // Lists belong to Age of Sigmar games only.
  if (game !== "aos") return new Map();
  const rows = await db
    .select({
      listId: listUnits.listId,
      unit: listUnits.name,
      enhancement: unitEnhancements.name,
    })
    .from(listUnits)
    .leftJoin(unitEnhancements, eq(unitEnhancements.listUnitId, listUnits.id));

  const text = new Map<number, string>();
  for (const row of rows) {
    const parts = [text.get(row.listId), row.unit, row.enhancement];
    text.set(row.listId, parts.filter(Boolean).join(" "));
  }
  return text;
}

function rowsByGame<T extends { gameId: number }>(rows: T[]): Map<number, Omit<T, "gameId">[]> {
  const byGame = new Map<number, Omit<T, "gameId">[]>();
  for (const { gameId, ...row } of rows) {
    const group = byGame.get(gameId);
    if (group) group.push(row);
    else byGame.set(gameId, [row]);
  }
  return byGame;
}

/** Every round row, grouped by game, for round-based stats. */
export async function fetchAllRounds(
  db: AppDb,
  game: LeagueGame,
): Promise<Map<number, RoundRow[]>> {
  const rows = await db
    .select({
      gameId: rounds.gameId,
      player: players.name,
      round: rounds.round,
      objectives: rounds.objectives,
      tactics: rounds.tactics,
      total: rounds.total,
    })
    .from(rounds)
    .innerJoin(players, eq(rounds.playerId, players.id))
    .innerJoin(games, eq(rounds.gameId, games.id))
    .where(and(isPublicGame, eq(games.mode, modeOf(game))))
    .orderBy(asc(rounds.gameId), asc(players.name), asc(rounds.round));

  return rowsByGame(rows);
}

/** Every named tactic score, grouped by game. */
export async function fetchAllTacticsScored(
  db: AppDb,
  game: LeagueGame,
): Promise<Map<number, { player: string; tactic: string; round: number }[]>> {
  const rows = await db
    .select({
      gameId: tacticsScored.gameId,
      player: players.name,
      tactic: tacticsScored.tactic,
      round: tacticsScored.round,
    })
    .from(tacticsScored)
    .innerJoin(players, eq(tacticsScored.playerId, players.id))
    .innerJoin(games, eq(tacticsScored.gameId, games.id))
    .where(and(isPublicGame, eq(games.mode, modeOf(game))))
    .orderBy(asc(tacticsScored.gameId), asc(tacticsScored.round));

  return rowsByGame(rows);
}

export async function fetchArmies(
  db: AppDb,
  listIds: number[],
): Promise<Map<number, Army>> {
  if (listIds.length === 0) return new Map();

  const [listRows, unitRows, tacticRows] = await Promise.all([
    db.select().from(lists).where(inArray(lists.id, listIds)),
    db
      .select()
      .from(listUnits)
      .where(inArray(listUnits.listId, listIds))
      .orderBy(asc(listUnits.position)),
    db
      .select()
      .from(listTactics)
      .where(inArray(listTactics.listId, listIds))
      .orderBy(asc(listTactics.tactic)),
  ]);

  const canonicalIds = [...new Set(unitRows.flatMap((u) => (u.unitId === null ? [] : [u.unitId])))];
  const [firstSeen, canonical] = await Promise.all([
    fetchFirstSeen(db, listIds),
    canonicalIds.length === 0
      ? []
      : db
          .select({ id: units.id, name: units.name, isHero: units.isHero })
          .from(units)
          .where(inArray(units.id, canonicalIds)),
  ]);
  const canonicalName = new Map(canonical.map((unit) => [unit.id, unit.name]));
  const heroFlag = new Map(canonical.map((unit) => [unit.id, unit.isHero]));
  const unitIds = unitRows.map((unit) => unit.id);
  const enhancementRows =
    unitIds.length === 0
      ? []
      : await db
          .select()
          .from(unitEnhancements)
          .where(inArray(unitEnhancements.listUnitId, unitIds))
          .orderBy(asc(unitEnhancements.id));

  const unitsByList = groupBy(unitRows, (unit) => unit.listId);
  const tacticsByList = groupBy(tacticRows, (tactic) => tactic.listId);
  const enhancementsByUnit = groupBy(enhancementRows, (e) => e.listUnitId);

  const armies = new Map<number, Army>();
  for (const list of listRows) {
    const regiments: Army["regiments"] = [];
    for (const unit of unitsByList.get(list.id) ?? []) {
      let regiment = regiments.find((r) => r.index === unit.regimentIndex);
      if (!regiment) {
        regiment = {
          index: unit.regimentIndex,
          name: unit.regimentName,
          units: [],
        };
        regiments.push(regiment);
      }
      regiment.units.push({
        id: unit.id,
        name: unit.name,
        points: unit.points,
        isGeneral: unit.isGeneral,
        isReinforced: unit.isReinforced,
        kind: unit.kind,
        unitName: unit.unitId === null ? null : (canonicalName.get(unit.unitId) ?? null),
        isHero: unit.unitId === null ? null : (heroFlag.get(unit.unitId) ?? null),
        firstSeen: firstSeen.get(unit.id) ?? null,
        enhancements: (enhancementsByUnit.get(unit.id) ?? [])
          .map((e) => ({
            name: e.name,
            points: e.points,
            includedInUnitPoints: e.includedInUnitPoints,
          })),
      });
    }
    armies.set(list.id, {
      listId: list.id,
      postedAt: list.postedAt,
      postedBy: list.postedBy,
      sourceApp: list.sourceApp,
      battleFormationPoints: list.battleFormationPoints,
      armyOfRenown: list.armyOfRenown,
      spellLore: list.spellLore,
      prayerLore: list.prayerLore,
      manifestationLore: list.manifestationLore,
      manifestationLorePoints: list.manifestationLorePoints,
      factionTerrain: list.factionTerrain,
      factionTerrainPoints: list.factionTerrainPoints,
      drops: list.drops,
      wounds: list.wounds,
      tactics: (tacticsByList.get(list.id) ?? []).map((t) => ({
        tactic: t.tactic,
        source: t.source,
      })),
      regiments: regiments.sort((a, b) => a.index - b.index),
    });
  }
  return armies;
}

export async function fetchGameDetail(
  db: AppDb,
  gameId: number,
): Promise<GameDetail | null> {
  const game = await fetchGameById(db, gameId);
  if (!game) return null;

  const listIds = [
    ...new Set(game.seats.flatMap((s) => (s.listId === null ? [] : [s.listId]))),
  ];
  const [armies, roundRows, scoredRows, screenshotRows, cards, planRows] = await Promise.all([
    fetchArmies(db, listIds),
    db
      .select({
        player: players.name,
        round: rounds.round,
        objectives: rounds.objectives,
        tactics: rounds.tactics,
        total: rounds.total,
      })
      .from(rounds)
      .innerJoin(players, eq(rounds.playerId, players.id))
      .where(eq(rounds.gameId, gameId))
      .orderBy(asc(players.name), asc(rounds.round)),
    db
      .select({
        player: players.name,
        tactic: tacticsScored.tactic,
        round: tacticsScored.round,
      })
      .from(tacticsScored)
      .innerJoin(players, eq(tacticsScored.playerId, players.id))
      .where(eq(tacticsScored.gameId, gameId))
      .orderBy(asc(players.name), asc(tacticsScored.round), asc(tacticsScored.tactic)),
    db
      .select({
        id: screenshots.id,
        kind: screenshots.kind,
        path: screenshots.path,
      })
      .from(screenshots)
      .where(eq(screenshots.gameId, gameId))
      .orderBy(asc(screenshots.id)),
    fetchListCards(db, listIds),
    db
      .select({ underdogRule: battleplans.underdogRule })
      .from(games)
      .innerJoin(battleplans, eq(games.battleplanId, battleplans.id))
      .where(eq(games.id, gameId)),
  ]);

  return {
    game,
    armies,
    rounds: roundRows,
    tacticsScored: scoredRows,
    screenshots: screenshotRows,
    underdogRule: planRows[0]?.underdogRule ?? null,
    tacticCards: cards,
  };
}

/** First appearances among these lists, by list unit id. Only confirmed public games count. */
export async function fetchFirstSeen(
  db: AppDb,
  listIds: number[],
): Promise<Map<number, FirstSeenInfo>> {
  if (listIds.length === 0) return new Map();
  const rows = await db
    .select({
      listUnitId: listUnits.id,
      gameId: games.id,
      gameNumber: games.gameNumber,
      playedOn: games.playedOn,
      player: players.name,
      newVariant: listUnits.firstSeenNewVariant,
      baseName: units.baseName,
    })
    .from(listUnits)
    .innerJoin(games, eq(listUnits.firstSeenGameId, games.id))
    .innerJoin(
      gamePlayers,
      and(eq(gamePlayers.gameId, games.id), eq(gamePlayers.listId, listUnits.listId)),
    )
    .innerJoin(players, eq(gamePlayers.playerId, players.id))
    .leftJoin(units, eq(listUnits.unitId, units.id))
    .where(and(inArray(listUnits.listId, listIds), eq(listUnits.firstSeen, true), isPublicGame));
  return new Map(
    rows.map((row) => [
      row.listUnitId,
      {
        gameId: row.gameId,
        gameLabel: gameTitle(row),
        playedOn: row.playedOn,
        player: row.player,
        newVariantOf: row.newVariant ? row.baseName : null,
      },
    ]),
  );
}
