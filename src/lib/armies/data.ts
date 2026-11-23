import { modeOf, type LeagueGame } from "../game-scope";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { isPublicGame } from "../games";
import { groupBy } from "../group";
import type { ArmyEnhancement, ArmyList, ArmyListUnit } from "./types";

const {
  factions,
  gamePlayers,
  listTactics,
  listUnits,
  lists,
  players,
  unitEnhancements,
} = schema;

/** Every list with its units, enhancements, tactics and player. */
export async function fetchArmyLists(db: AppDb, game: LeagueGame): Promise<ArmyList[]> {
  const [listRows, unitRows, enhancementRows, tacticRows, seatRows] =
    await Promise.all([
      db
        .select({ list: lists, faction: factions.name })
        .from(lists)
        .innerJoin(factions, eq(lists.factionId, factions.id))
        .orderBy(asc(lists.postedAt), asc(lists.id)),
      db
        .select({
          unit: listUnits,
          unitName: schema.units.name,
          baseName: schema.units.baseName,
          isHero: schema.units.isHero,
        })
        .from(listUnits)
        .leftJoin(schema.units, eq(listUnits.unitId, schema.units.id))
        .orderBy(asc(listUnits.listId), asc(listUnits.position)),
      db.select().from(unitEnhancements).orderBy(asc(unitEnhancements.id)),
      db.select().from(listTactics).orderBy(asc(listTactics.tactic)),
      db
        .select({
          listId: gamePlayers.listId,
          player: players.name,
          pointsLevel: schema.games.pointsLevel,
        })
        .from(gamePlayers)
        .innerJoin(players, eq(gamePlayers.playerId, players.id))
        .innerJoin(schema.games, eq(gamePlayers.gameId, schema.games.id))
        .where(and(isNotNull(gamePlayers.listId), isPublicGame, eq(schema.games.mode, modeOf(game))))
        .orderBy(asc(gamePlayers.gameId)),
    ]);

  const enhancements = new Map<number, ArmyEnhancement[]>();
  for (const row of enhancementRows) {
    const current = enhancements.get(row.listUnitId) ?? [];
    current.push({
      name: row.name,
      points: row.points,
      includedInUnitPoints: row.includedInUnitPoints,
    });
    enhancements.set(row.listUnitId, current);
  }

  const units = new Map<number, ArmyListUnit[]>();
  for (const { unit: row, unitName, baseName, isHero } of unitRows) {
    const current = units.get(row.listId) ?? [];
    current.push({
      listUnitId: row.id,
      unitId: row.unitId,
      unitName,
      baseName,
      isHero,
      firstSeen: row.firstSeen,
      name: row.name,
      points: row.points,
      regimentIndex: row.regimentIndex,
      regimentName: row.regimentName,
      isGeneral: row.isGeneral,
      isReinforced: row.isReinforced,
      kind: row.kind,
      enhancements: enhancements.get(row.id) ?? [],
    });
    units.set(row.listId, current);
  }

  const tactics = groupBy(tacticRows, (row) => row.listId);

  const owners = new Map<number, string>();
  const levels = new Map<number, Set<number>>();
  for (const row of seatRows) {
    if (row.listId === null) continue;
    if (!owners.has(row.listId)) owners.set(row.listId, row.player);
    if (row.pointsLevel !== null) {
      levels.set(row.listId, (levels.get(row.listId) ?? new Set()).add(row.pointsLevel));
    }
  }

  // A list used only in drafts or deleted games stays off the public site.
  const visible = listRows.filter(({ list }) => owners.has(list.id));
  return visible.map(({ list, faction }) => ({
    id: list.id,
    name: list.name,
    points: list.points,
    faction,
    player: owners.get(list.id) ?? null,
    pointsLevels: [...(levels.get(list.id) ?? [])].sort((a, b) => a - b),
    postedAt: list.postedAt,
    battleFormation: list.battleFormation,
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
    tactics: (tactics.get(list.id) ?? []).map((row) => row.tactic),
    units: units.get(list.id) ?? [],
  }));
}
