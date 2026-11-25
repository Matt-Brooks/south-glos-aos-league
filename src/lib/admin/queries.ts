import { and, asc, count, desc, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import type { AppDb } from "../../db";
import * as schema from "../../db/schema";
import { fetchReferenceOptions } from "../reference/queries";
import { auditEntityGame, fetchGameLookup } from "./game-column";

const { auditLog, battleplans, factions, gamePlayers, games, lists, players } = schema;

export type AdminGameFilter = "all" | "draft" | "confirmed" | "deleted";

export const parseAdminFilter = (value: unknown): AdminGameFilter =>
  value === "draft" || value === "confirmed" || value === "deleted" ? value : "all";

const filterCondition = (filter: AdminGameFilter): SQL | undefined => {
  if (filter === "deleted") return isNotNull(games.deletedAt);
  if (filter === "all") return isNull(games.deletedAt);
  return and(isNull(games.deletedAt), eq(games.status, filter));
};

export async function fetchAdminGames(db: AppDb, filter: AdminGameFilter) {
  const rows = await db
    .select({
      id: games.id,
      gameNumber: games.gameNumber,
      playedOn: games.playedOn,
      mode: games.mode,
      status: games.status,
      deletedAt: games.deletedAt,
      battleplan: battleplans.name,
      sourceKey: games.sourceKey,
    })
    .from(games)
    .leftJoin(battleplans, eq(games.battleplanId, battleplans.id))
    .where(filterCondition(filter))
    .orderBy(desc(games.playedOn), desc(games.id));

  const seats = await db
    .select({
      gameId: gamePlayers.gameId,
      player: players.name,
      faction: factions.name,
      score: gamePlayers.score,
    })
    .from(gamePlayers)
    .innerJoin(players, eq(gamePlayers.playerId, players.id))
    .leftJoin(factions, eq(gamePlayers.factionId, factions.id))
    .orderBy(asc(players.name));

  const byGame = new Map<number, typeof seats>();
  for (const seat of seats) byGame.set(seat.gameId, [...(byGame.get(seat.gameId) ?? []), seat]);
  return rows.map((row) => ({ ...row, seats: byGame.get(row.id) ?? [] }));
}

export async function fetchGameCounts(db: AppDb) {
  const isDeleted = sql<boolean>`${games.deletedAt} IS NOT NULL`;
  const rows = await db
    .select({ status: games.status, deleted: isDeleted, n: count() })
    .from(games)
    .groupBy(games.status, isDeleted);
  const sum = (test: (row: (typeof rows)[number]) => boolean) =>
    rows.filter(test).reduce((total, row) => total + row.n, 0);
  return {
    all: sum((r) => !r.deleted),
    draft: sum((r) => !r.deleted && r.status === "draft"),
    confirmed: sum((r) => !r.deleted && r.status === "confirmed"),
    deleted: sum((r) => r.deleted),
  };
}

export async function fetchWizardOptions(db: AppDb) {
  const [playerRows, factionRows, reference] = await Promise.all([
    db.select({ id: players.id, name: players.name }).from(players).orderBy(asc(players.name)),
    db.select({ id: factions.id, name: factions.name }).from(factions).orderBy(asc(factions.name)),
    fetchReferenceOptions(db),
  ]);
  return { players: playerRows, factions: factionRows, reference };
}

export async function fetchAdminLists(db: AppDb) {
  const [rows, uses] = await Promise.all([
    db
      .select({ id: lists.id, name: lists.name, points: lists.points, faction: factions.name, postedAt: lists.postedAt })
      .from(lists)
      .innerJoin(factions, eq(lists.factionId, factions.id))
      .orderBy(desc(lists.postedAt), desc(lists.id)),
    db
      .select({ listId: gamePlayers.listId, n: count() })
      .from(gamePlayers)
      .where(isNotNull(gamePlayers.listId))
      .groupBy(gamePlayers.listId),
  ]);
  const counts = new Map(uses.map((use) => [use.listId, use.n]));
  return rows.map((row) => ({ ...row, games: counts.get(row.id) ?? 0 }));
}

export const AUDIT_PAGE_SIZE = 50;

export async function fetchAuditPage(db: AppDb, page: number) {
  const [rows, [{ total }], lookup] = await Promise.all([
    db
      .select()
      .from(auditLog)
      .orderBy(desc(auditLog.at), desc(auditLog.id))
      .limit(AUDIT_PAGE_SIZE)
      .offset((page - 1) * AUDIT_PAGE_SIZE),
    db.select({ total: count() }).from(auditLog),
    fetchGameLookup(db),
  ]);
  return {
    rows: rows.map((row) => ({ ...row, game: auditEntityGame(row.entity, lookup) })),
    total,
  };
}
